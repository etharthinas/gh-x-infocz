"use client";
import { ArrowDown, ArrowUp, CaretDown, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { valueLabel } from "@/lib/axes";
import { PANEL } from "@/lib/panel";
import { pct } from "@/lib/scope";
import { LineChart, type Point, type Series } from "./LineChart";
import { HeaderActions } from "./SectionHeader";
import { Section, Stat, StatRow } from "./ui";

export type DailyData = {
  days: { d: string; n: number; q: number; v: number; own: number; rank: number | null }[];
  base: { v: number; n: number } | undefined;
  queries: { id: number; text: string; market: string; stage: string; hits: Record<string, number>; base: number | null }[];
  brands: { d: string; name: string; role: string; v: number }[];
  domains: { domain: string; k: number; own: boolean; d: string }[];
  weighted: Record<string, number>;
  baseW: number | undefined;
  citesByDay: Record<string, number>;
  searchByDay: Record<string, number>; // 하위 검색어가 하나라도 있는 답변 수
};

type Q = DailyData["queries"][number];

const dateLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const WEEK = 7;

// 첫 측정일부터 마지막 측정일까지 하루도 빼지 않고 (빠진 날이 차트에 빈칸으로 보이게)
function allDates(first: string, last: string) {
  const out: string[] = [];
  for (let t = Date.parse(first); t <= Date.parse(last); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

// 150개 질문 하루치 언급률이 우연만으로 흔들리는 폭 (95%)
const noise = (p: number, n: number) => 1.96 * Math.sqrt((p * (1 - p)) / Math.max(1, n));

function Delta({ now, before, label }: { now: number; before: number | undefined; label: string }) {
  if (before == null) return null;
  const d = now - before;
  const flat = Math.abs(d) < 0.0005;
  const Icon = d >= 0 ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-1 text-[13px] tabular-nums text-ink-3">
      <span className={`inline-flex items-center gap-0.5 font-medium ${flat ? "" : d > 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
        {!flat && <Icon size={11} weight="bold" />}
        {(Math.abs(d) * 100).toFixed(1)}%p
      </span>
      {label}
    </span>
  );
}

function Spark({ values, color, max }: { values: (number | undefined)[]; color: string; max: number }) {
  const w = 96, h = 24;
  const x = (i: number) => (values.length < 2 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => h - 2 - (v / (max || 1)) * (h - 4);
  let d = "", pen = false;
  values.forEach((v, i) => {
    if (v == null) return; // 빠진 날은 건너뛰고 잇는다 (작은 추세선이라 끊으면 읽기 어렵다)
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return (
    <svg width={w} height={h} className="shrink-0 overflow-visible" aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Dots({ q, shown }: { q: Q; shown: string[] }) {
  return (
    <div className="flex gap-1.5">
      {shown.map((d) => {
        const v = q.hits[d];
        return (
          <span
            key={d}
            title={`${dateLabel(d)} ${v == null ? "미측정" : v > 0 ? "언급" : "없음"}`}
            className={`size-2.5 shrink-0 rounded-full ${v == null ? "ring-1 ring-inset ring-line" : v > 0 ? "bg-accent" : "bg-line"}`}
          />
        );
      })}
    </div>
  );
}

function Tags({ q }: { q: Q }) {
  return (
    <span className="inline-flex gap-2.5 text-[12px] text-ink-3">
      <span>{valueLabel("market", q.market)}</span>
      <span>{valueLabel("stage", q.stage)}</span>
    </span>
  );
}

function QueryList({ items, shown, empty }: { items: Q[]; shown: string[]; empty: string }) {
  if (!items.length) return <p className="py-4 text-[14px] text-ink-3">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((q) => (
        <li key={q.id} className="flex items-center gap-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]">{q.text}</p>
            <Tags q={q} />
          </div>
          <Dots q={q} shown={shown} />
          <span className="w-10 text-right text-[13px] tabular-nums text-ink-3">{pct(q.base, 0)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Daily({ data }: { data: DailyData }) {
  const { days, base, queries, brands, domains, weighted, baseW, citesByDay, searchByDay } = data;
  const [allOpen, setAllOpen] = useState(false);
  if (!days.length) return <p className="text-ink-2">아직 측정 데이터가 없어요.</p>;

  // 지표는 다 모은 날(질문 90% 이상) 기준. 오늘처럼 모으는 중인 날은 따로 알린다
  const done = days.filter((x) => x.q >= PANEL * 0.9);
  const last = done[done.length - 1] ?? days[days.length - 1], prev = done[done.length - 2];
  const partial = days[days.length - 1] !== last ? days[days.length - 1] : null;
  const dates = allDates(days[0].d, days[days.length - 1].d);
  const measured = new Set(days.map((x) => x.d));
  const missing = dates.filter((d) => !measured.has(d));
  // 수집 점검: 평소 하루 인용은 수백 건이다. 답변 수의 절반도 안 되면 크롤러가 인용을 못 읽고 있다는 뜻
  const noCites = done.filter((x) => (citesByDay[x.d] ?? 0) < x.q * 0.5).map((x) => x.d);
  // 평소 150개 중 110개 넘게 검색한다. 절반 아래로 떨어지면 검색어를 못 읽고 있다는 뜻
  const noSearch = done.filter((x) => (searchByDay[x.d] ?? 0) < x.q * 0.5).map((x) => x.d);
  const band = base ? noise(base.v, PANEL) : 0;

  // 측정 없는 날은 앞뒤로 가장 가까운 측정일(다 모은 날)을 날짜 거리로 이어 추정한다 (12/3 → 12/2·12/4 평균)
  const points = new Map<string, Point>(days.map((x) => [x.d, { v: x.v, n: x.n }]));
  for (const d of missing) {
    const t = Date.parse(d);
    const a = [...done].reverse().find((x) => x.d < d), b = done.find((x) => x.d > d);
    if (!a || !b) continue;
    const ta = Date.parse(a.d), tb = Date.parse(b.d);
    points.set(d, { v: a.v + ((b.v - a.v) * (t - ta)) / (tb - ta), n: 0, est: true });
  }
  const series: Series[] = [{ key: "v", label: "인포시즈 언급률", color: "var(--accent)", points }];

  // 브랜드: 줄 9개를 겹치는 대신 순위표 + 작은 추세선
  const names = [...new Set(brands.map((b) => b.name))];
  const brandRows = names
    .map((name) => {
      const pts = brands.filter((b) => b.name === name);
      const at = (d: string) => pts.find((b) => b.d === d)?.v;
      return { name, self: pts[0]?.role === "self", now: at(last.d) ?? 0, line: dates.filter((d) => measured.has(d)).map(at) };
    })
    .sort((a, b) => b.now - a.now);
  const brandMax = Math.max(0, ...brands.map((b) => b.v));

  const shown = dates.filter((d) => measured.has(d)).slice(-WEEK);
  const hitNow = (q: Q) => (q.hits[last.d] ?? 0) > 0;
  const recent = (q: Q) => shown.filter((d) => (q.hits[d] ?? 0) > 0).length;
  const gained = queries.filter((q) => hitNow(q) && (q.base ?? 0) < 0.2).sort((a, b) => recent(b) - recent(a)).slice(0, 5);
  const lost = queries.filter((q) => !hitNow(q) && (q.base ?? 0) >= 0.5).sort((a, b) => (b.base ?? 0) - (a.base ?? 0)).slice(0, 5);

  return (
    <div className="space-y-12">
      <HeaderActions><span className="text-[13px] tabular-nums text-ink-2">
            {partial ? `${dateLabel(partial.d)} 수집 중 ${partial.q}/${PANEL}` : `${dateLabel(last.d)} 측정`}
          </span></HeaderActions>

      {(noCites.length > 0 || noSearch.length > 0 || missing.length > 0) && (
        <div className="flex items-start gap-2.5 text-[13px] leading-relaxed">
          <WarningCircle size={18} weight="fill" className="mt-0.5 shrink-0 text-ink-3" />
          <div className="space-y-0.5">
            {noCites.length > 0 && (
              <p>
                <span className="font-semibold">인용이 거의 안 잡힌 날 <span className="text-[var(--bad)]">{noCites.map(dateLabel).join(", ")}</span></span>
                <span className="text-ink-2">  이 날은 자사 인용률을 비워 둬요.</span>
              </p>
            )}
            {noSearch.length > 0 && (
              <p>
                <span className="font-semibold">검색한 답변이 절반 아래인 날 <span className="text-[var(--bad)]">{noSearch.map(dateLabel).join(", ")}</span></span>
              </p>
            )}
            {missing.length > 0 && <p className="text-ink-2">측정 없는 날 {missing.map(dateLabel).join(", ")}  앞뒤 날로 추정해 차트에 점선으로 그렸어요.</p>}
          </div>
        </div>
      )}

      <StatRow>
        <Stat label="언급률" value={pct(last.v)}>
          <Delta now={last.v} before={prev?.v} label="전날" />
          {base && <Delta now={last.v} before={base.v} label="10월" />}
        </Stat>
        <Stat label="전체 질문 환산" value={pct(weighted[last.d])}>
          {baseW != null && <Delta now={weighted[last.d] ?? 0} before={baseW} label="10월" />}
        </Stat>
        <Stat label="언급될 때 순위" value={last.rank == null ? "-" : `${last.rank.toFixed(1)}번째`} />
        <Stat label="자사 페이지 인용률" value={noCites.includes(last.d) ? "-" : pct(last.own)} />
      </StatRow>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section title="날짜별 언급률" aside={base && <span className="tabular-nums">회색 띠 10월 {pct(base.v)} ±{(band * 100).toFixed(1)}%p</span>}>
          <LineChart
            dates={dates}
            series={series}
            fmt={(v) => pct(v)}
            dateLabel={dateLabel}
            band={base ? { lo: Math.max(0, base.v - band), hi: base.v + band, mid: base.v } : undefined}
          />
        </Section>

        <Section title="브랜드별 언급률" aside={dateLabel(last.d)}>
          <ol className="divide-y divide-line">
            {brandRows.map((b) => (
              <li key={b.name} className="flex items-center gap-4 py-2.5 text-[14px]">
                <span className={`min-w-0 flex-1 truncate ${b.self ? "font-semibold text-accent" : ""}`}>{b.name}</span>
                <Spark values={b.line} color={b.self ? "var(--accent)" : "var(--ink-3)"} max={brandMax} />
                <span className="w-12 text-right font-medium tabular-nums">{pct(b.now, 0)}</span>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <Section title="새로 잡힌 질문" aside="10월 20% 미만">
          <QueryList items={gained} shown={shown} empty="10월보다 새로 잡힌 질문이 없어요." />
        </Section>
        <Section title="빠진 질문" aside="10월 50% 이상">
          <QueryList items={lost} shown={shown} empty="10월에 자주 잡히던 질문은 모두 그대로예요." />
        </Section>
      </div>

      <Section
        title={`언급된 질문 ${queries.length}개`}
        aside={
          <button
            onClick={() => setAllOpen((o) => !o)}
            className="btn-text inline-flex items-center gap-1"
          >
            {allOpen ? "접기" : "모두 보기"}
            <CaretDown size={12} weight="bold" className={`transition-transform duration-300 ease-[cubic-bezier(.32,.72,0,1)] ${allOpen ? "rotate-180" : ""}`} />
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="tbl text-[14px]">
            <thead>
              <tr>
                <th>질문</th>
                <th className="hidden md:table-cell">시장</th>
                <th className="hidden md:table-cell">단계</th>
                <th className="tabular-nums">{dateLabel(shown[0])}–{dateLabel(shown[shown.length - 1])}</th>
                <th className="num hidden sm:table-cell">10월</th>
              </tr>
            </thead>
            <tbody>
              {(allOpen ? queries : queries.slice(0, 10)).map((q) => (
                <tr key={q.id}>
                  <td className="max-w-[520px] leading-snug">{q.text}</td>
                  <td className="hidden whitespace-nowrap text-[13px] text-ink-2 md:table-cell">{valueLabel("market", q.market)}</td>
                  <td className="hidden whitespace-nowrap text-[13px] text-ink-2 md:table-cell">{valueLabel("stage", q.stage)}</td>
                  <td><Dots q={q} shown={shown} /></td>
                  <td className="num hidden text-ink-2 sm:table-cell">{pct(q.base, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="인용 도메인" aside={domains[0] && `${dateLabel(domains[0].d)} 답변`}>
        {domains.length ? (
          <ol className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {domains.map((x, i) => (
              <li key={x.domain} className="flex justify-between gap-3 border-b border-line py-2.5 text-[14px]">
                <span className={`truncate ${x.own ? "font-semibold text-accent" : ""}`}>
                  <span className="mr-3 tabular-nums text-ink-3">{i + 1}</span>
                  {x.domain}
                </span>
                <span className="tabular-nums text-ink-2">{x.k}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-6 text-[14px] text-ink-3">인용이 수집된 날이 없어요.</p>
        )}
      </Section>
    </div>
  );
}
