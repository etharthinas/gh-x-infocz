"use client";
import { ArrowDown, ArrowUp, CaretDown, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSort } from "./Sort";
import { valueLabel } from "@/lib/axes";
import { pct } from "@/lib/scope";
import { LiveNumber } from "./LiveNumber";
import { LineChart, type Point, type Series } from "./LineChart";
import { HeaderActions } from "./SectionHeader";
import { Segments, segments, type SegRow, type SegTopic } from "./Segments";
import { Section, Seg, Stat, StatRow } from "./ui";
import { MARKETS, pick, type BrandData, type Mk } from "@/lib/brands";
import { DomainLink, EntityLink } from "@/components/EntityLink";

export type DailyData = {
  weights: number[]; // 지금 패널의 질문별 가중치
  days: { d: string; n: number; q: number; v: number; own: number; rank: number | null }[];
  base: { v: number; n: number } | undefined;
  queries: { id: number; text: string; market: string; stage: string; hits: Record<string, number>; base: number | null }[];
  brands: BrandData; // 시장별 브랜드 언급 (lib/brands.ts)
  domains: { domain: string; k: number; own: boolean; d: string }[];
  citesByDay: Record<string, number>;
  searchByDay: Record<string, number>; // 하위 검색어가 하나라도 있는 답변 수
  segDays: (SegRow & { d: string })[]; // 구간(시장 × 단계) × 날짜 가중 합
  segOct: SegRow[]; // 같은 질문 10월 Claude
};

const segName = (seg: string) => { const [m, st] = seg.split("."); return `${valueLabel("market", m)} ${valueLabel("stage", st)}`; };

type Q = DailyData["queries"][number];

const dateLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const WEEK = 7;

// 날짜별 언급률(과 브랜드·구간 추세선)을 볼 기간. 고른 날짜에서 거슬러 센다
const RANGES = [["1m", "1개월"], ["3m", "3개월"], ["6m", "6개월"], ["all", "전체"]] as const;
type Range = (typeof RANGES)[number][0];
const RANGE_DAYS: Record<Range, number> = { "1m": 30, "3m": 91, "6m": 182, all: Infinity };
const isRange = (v: string | null): v is Range => !!v && v in RANGE_DAYS;
const daysBefore = (d: string, n: number) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10);
// 고른 날짜·기간은 주소에 남긴다 (새로 고치거나 링크를 보내도 같은 화면)
function setParam(k: string, v: string | null) {
  const u = new URL(window.location.href);
  if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  window.history.replaceState(null, "", u);
}

// 첫 측정일부터 마지막 측정일까지 하루도 빼지 않고 (빠진 날이 차트에 빈칸으로 보이게)
function allDates(first: string, last: string) {
  const out: string[] = [];
  for (let t = Date.parse(first); t <= Date.parse(last); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

// 150개 질문 하루치 언급률이 우연만으로 흔들리는 폭 (95%). 가중 평균이라 유효 표본 수 (Σw)²/Σw²로 잰다
// 유효 표본 수: 가중치가 고르지 않으면 실제 질문 수보다 작다
const nEff = (ws: number[]) => ws.reduce((a, w) => a + w, 0) ** 2 / (ws.reduce((a, w) => a + w * w, 0) || 1);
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
      <path d={d} pathLength={1} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" className="line-draw" />
    </svg>
  );
}

// 언급된 질문 표: 머리글로 정렬. 접혀 있으면 정렬한 뒤 위 10개
function QueryTable({ queries, shown, allOpen }: { queries: Q[]; shown: string[]; allOpen: boolean }) {
  const qs = useSort(queries, {
    text: (q) => q.text, market: (q) => valueLabel("market", q.market), stage: (q) => valueLabel("stage", q.stage),
    hits: (q) => shown.filter((d) => (q.hits[d] ?? 0) > 0).length, base: (q) => q.base,
  });
  return (
    <div className="overflow-x-auto">
      <table className="tbl text-[14px]">
        <thead>
          <tr>
            {qs.th("text", "질문")}
            {qs.th("market", "시장", "hidden md:table-cell")}
            {qs.th("stage", "단계", "hidden md:table-cell")}
            {qs.th("hits", <span className="tabular-nums">{dateLabel(shown[0])}–{dateLabel(shown[shown.length - 1])}</span>, "", "언급된 날 수 순")}
            {qs.th("base", "베이스라인", "num hidden sm:table-cell")}
          </tr>
        </thead>
        <tbody>
          {(allOpen ? qs.rows : qs.rows.slice(0, 10)).map((q) => (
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

export function Daily({ data, topics }: { data: DailyData; topics: SegTopic[] }) {
  const PANEL = data.weights.length, N_EFF = nEff(data.weights);
  const { days, base, queries, brands, domains, citesByDay, searchByDay, segDays, segOct } = data;
  const [allOpen, setAllOpen] = useState(false);
  // 구간별에서 칸을 누르면 언급된 질문도 그 구간만 ("시장.단계")
  const params = useSearchParams();
  const [seg, setSegRaw] = useState<string | null>(() => params.get("seg"));
  // 브랜드별 언급률의 시장. 구간 칸을 고르면 그 칸의 시장으로 같이 바뀐다
  const [market, setMarket] = useState<Mk>(() => {
    const m = params.get("seg")?.split(".")[0];
    return MARKETS.find((x) => x === m) ?? "all";
  });
  // 지난 날을 골라 그날 기준으로 본다 (null = 가장 최근에 다 모은 날)
  const [asOf, setAsOfRaw] = useState<string | null>(() => params.get("d"));
  const [range, setRangeRaw] = useState<Range>(() => { const r = params.get("range"); return isRange(r) ? r : "1m"; });
  const setAsOf = (d: string | null) => { setAsOfRaw(d); setParam("d", d); };
  const setRange = (r: Range) => { setRangeRaw(r); setParam("range", r === "1m" ? null : r); };
  const setSeg = (f: (o: string | null) => string | null) => {
    const next = f(seg);
    setSegRaw(next);
    const m = MARKETS.find((x) => x === next?.split(".")[0]);
    if (m) setMarket(m);
  };
  if (!days.length) return <p className="text-ink-2">아직 측정 데이터가 없어요.</p>;

  // 지표는 다 모은 날(질문 90% 이상) 기준. 오늘처럼 모으는 중인 날은 따로 알린다
  const done = days.filter((x) => x.q >= PANEL * 0.9);
  const latest = done[done.length - 1] ?? days[days.length - 1];
  const last = done.find((x) => x.d === asOf) ?? latest;
  const isLatest = last === latest;
  const prev = done.filter((x) => x.d < last.d).at(-1);
  const partial = days[days.length - 1] !== latest ? days[days.length - 1] : null;
  const dates = allDates(days[0].d, days[days.length - 1].d);
  const measured = new Set(days.map((x) => x.d));
  // 화면에 보이는 기간: 고른 날짜(최근이면 모으는 중인 날까지)에서 기간만큼 거슬러
  const end = isLatest ? dates[dates.length - 1] : last.d;
  const from = range === "all" ? dates[0] : daysBefore(last.d, RANGE_DAYS[range] - 1);
  const view = dates.filter((d) => d >= from && d <= end);
  const viewMeasured = view.filter((d) => measured.has(d));
  const missing = dates.filter((d) => !measured.has(d));
  // 수집 점검: 평소 하루 인용은 수백 건이다. 답변 수의 절반도 안 되면 크롤러가 인용을 못 읽고 있다는 뜻
  const noCites = done.filter((x) => (citesByDay[x.d] ?? 0) < x.q * 0.5).map((x) => x.d);
  // 평소 150개 중 110개 넘게 검색한다. 절반 아래로 떨어지면 검색어를 못 읽고 있다는 뜻
  const noSearch = done.filter((x) => (searchByDay[x.d] ?? 0) < x.q * 0.5).map((x) => x.d);
  const band = base ? noise(base.v, N_EFF) : 0;

  // 측정 없는 날은 앞뒤로 가장 가까운 측정일(다 모은 날)을 날짜 거리로 이어 채운다 (12/3 → 12/2·12/4 평균)
  const points = new Map<string, Point>(days.map((x) => [x.d, { v: x.v, n: x.n }]));
  for (const d of missing) {
    const t = Date.parse(d);
    const a = [...done].reverse().find((x) => x.d < d), b = done.find((x) => x.d > d);
    if (!a || !b) continue;
    const ta = Date.parse(a.d), tb = Date.parse(b.d);
    points.set(d, { v: a.v + ((b.v - a.v) * (t - ta)) / (tb - ta), n: 0, est: true });
  }
  const series: Series[] = [{ key: "v", label: "인포시즈 언급률", color: "var(--accent)", points }];

  // 브랜드: 줄 9개를 겹치는 대신 순위표 + 작은 추세선. 고른 시장의 답변 안에서 가중 언급률, 추적하는 경쟁사는 늘 보인다
  const bi = new Map(brands.days.map((d, i) => [d, i]));
  const brandRows = pick(brands.rows, market)
    .map((r) => {
      const at = (d: string) => { const i = bi.get(d), n = i == null ? 0 : brands.n[market][i]; return n ? r.k[market][i!] / n : undefined; };
      return { name: r.name, self: r.self, tracked: r.tracked, now: at(last.d) ?? 0, line: viewMeasured.map(at) };
    })
    .sort((a, b) => b.now - a.now);
  const brandMax = Math.max(0, ...brandRows.flatMap((b) => b.line.map((v) => v ?? 0)));

  const segQs = seg ? queries.filter((q) => `${q.market}.${q.stage}` === seg) : queries;
  const shown = dates.filter((d) => measured.has(d) && d <= last.d).slice(-WEEK);

  // 구간별 비교 창: 고른 날까지 다 모은 날 중 최근 7일
  const recent = done.filter((x) => x.d <= last.d).slice(-WEEK).map((x) => x.d);
  // 인용 도메인: 고른 날(인용을 못 읽은 날이면 그 전에 제대로 모은 날)
  const domDay = [...new Set(domains.map((x) => x.d))].filter((d) => d <= last.d).at(-1);
  const domList = domains.filter((x) => x.d === domDay);

  return (
    <div className="space-y-12">
      <HeaderActions>
        <span className="flex items-center gap-4 text-[13px] tabular-nums text-ink-2">
          {partial && isLatest && <span>{dateLabel(partial.d)} 수집 중 {partial.q}/{PANEL}</span>}
          <Link href="/metrics" className="btn-text">지표 설명</Link>
          {!isLatest && <button type="button" onClick={() => setAsOf(null)} className="btn-text">최근으로</button>}
          <select value={last.d} onChange={(e) => setAsOf(e.target.value === latest.d ? null : e.target.value)} aria-label="기준 날짜"
            className="cursor-pointer bg-transparent pr-6 font-medium text-ink outline-none hover:text-accent">
            {[...done].reverse().map((x) => <option key={x.d} value={x.d}>{dateLabel(x.d)} 측정</option>)}
          </select>
        </span>
      </HeaderActions>

      {(noCites.length > 0 || noSearch.length > 0) && (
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
          </div>
        </div>
      )}

      <StatRow cols={3}>
        <Stat label="언급률" value={pct(last.v)} accent>
          <Delta now={last.v} before={prev?.v} label="전날" />
          {base && <Delta now={last.v} before={base.v} label="베이스라인" />}
        </Stat>
        <Stat label="언급될 때 순위" value={last.rank == null ? "-" : `${last.rank.toFixed(1)}번째`} />
        <Stat label="자사 페이지 인용률" value={noCites.includes(last.d) ? "-" : pct(last.own)} />
      </StatRow>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section title="날짜별 언급률" aside={<Seg label="기간" value={range} onChange={setRange} options={RANGES} />}>
          <LineChart
            dates={view}
            series={series}
            fmt={(v) => pct(v)}
            dateLabel={dateLabel}
            band={base ? { lo: Math.max(0, base.v - band), hi: base.v + band, mid: base.v } : undefined}
          />
          {base && <p className="mt-2 text-[12px] tabular-nums text-ink-3">회색 띠 베이스라인 {pct(base.v)} ±{(band * 100).toFixed(1)}%p</p>}
        </Section>

        <Section title="브랜드별 언급률" aside={dateLabel(last.d)}>
          <Seg label="시장" value={market} onChange={setMarket}
            options={[["all", "전체"], ...MARKETS.map((m) => [m, valueLabel("market", m)] as const)]} />
          <ol className="mt-3 divide-y divide-line">
            {brandRows.map((b) => (
              <li key={b.name} className="flex items-center gap-4 py-2.5 text-[14px]">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <EntityLink name={b.name} self={b.self} />
                  {b.tracked && <span className="chip shrink-0">추적</span>}
                </span>
                <Spark values={b.line} color={b.self ? "var(--accent)" : "var(--ink-3)"} max={brandMax} />
                <span className="w-12 text-right font-medium tabular-nums"><LiveNumber>{pct(b.now, 0)}</LiveNumber></span>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      <Section title="구간별" aside={`최근 7일 ${dateLabel(recent[0])}–${dateLabel(recent[recent.length - 1])}, 베이스라인 대비`}>
        <Segments segs={segments(segDays, segOct, recent, viewMeasured)} topics={topics} open={seg} setOpen={setSeg} />
      </Section>

      <Section
        title={seg ? `${segName(seg)} 언급된 질문 ${segQs.length}개` : `언급된 질문 ${queries.length}개`}
        aside={
          <>
          {seg && <button onClick={() => setSeg(() => null)} className="btn-text">전체 보기</button>}
          {segQs.length > 10 && <button
            onClick={() => setAllOpen((o) => !o)}
            className="btn-text inline-flex items-center gap-1"
          >
            {allOpen ? "접기" : "모두 보기"}
            <CaretDown size={12} weight="bold" className={`transition-transform duration-300 ease-[cubic-bezier(.32,.72,0,1)] ${allOpen ? "rotate-180" : ""}`} />
          </button>}
          </>
        }
      >
        {segQs.length ? <QueryTable queries={segQs} shown={shown} allOpen={allOpen} />
          : <p className="text-[14px] text-ink-2">이 구간에서 언급된 질문이 아직 없어요.</p>}
      </Section>

      <Section title="인용 도메인" aside={domDay && `${dateLabel(domDay)} 답변`}>
        {domList.length ? (
          <ol className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {domList.map((x, i) => (
              <li key={x.domain} className="flex justify-between gap-3 border-b border-line py-2.5 text-[14px]">
                <span className="flex min-w-0 items-center">
                  <span className="mr-3 tabular-nums text-ink-3">{i + 1}</span>
                  <DomainLink domain={x.domain} className={x.own ? "font-semibold" : ""} />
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
