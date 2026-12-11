"use client";
import { ArrowDown, ArrowUp } from "@phosphor-icons/react";
import { valueLabel } from "@/lib/axes";
import { num, pct } from "@/lib/scope";
import { LineChart, type Series } from "./LineChart";

export type DailyData = {
  days: { d: string; n: number; q: number; v: number; own: number; rank: number | null }[];
  base: { v: number; n: number } | undefined;
  queries: { id: number; text: string; market: string; stage: string; hits: Record<string, number>; base: number | null }[];
  brands: { d: string; name: string; role: string; v: number }[];
  domains: { domain: string; k: number; own: boolean }[];
};

const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)", "var(--s8, var(--ink-3))", "var(--ink-3)"];
const PANEL = 150;
const dateLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

// 첫 측정일부터 마지막 측정일까지 하루도 빼지 않고 (빠진 날이 차트에 빈칸으로 보이게)
function allDates(first: string, last: string) {
  const out: string[] = [];
  for (let t = Date.parse(first); t <= Date.parse(last); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

function Card({ title, hint, children, className = "" }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-line bg-surface p-5 ${className}`}>
      <header className="mb-4">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
      </header>
      {children}
    </section>
  );
}

function Delta({ now, before, label }: { now: number; before: number | undefined; label: string }) {
  if (before == null) return null;
  const d = now - before;
  const Icon = d >= 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs tabular-nums ${Math.abs(d) < 0.005 ? "text-ink-3" : d > 0 ? "text-[var(--good,#1a7f37)]" : "text-[var(--bad,#c4321c)]"}`}>
      <Icon size={11} weight="bold" />
      {(Math.abs(d) * 100).toFixed(1)}%p <span className="text-ink-3">{label}</span>
    </span>
  );
}

function Kpi({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{value}</p>
      <div className="mt-2 flex min-h-4 flex-wrap gap-x-3 gap-y-1">{children}</div>
    </div>
  );
}

export function Daily({ data }: { data: DailyData }) {
  const { days, base, queries, brands, domains } = data;
  if (!days.length) return <p className="text-ink-2">아직 매일 측정 데이터가 없습니다.</p>;

  // 지표는 다 모은 날(질문 90% 이상) 기준. 오늘처럼 모으는 중인 날은 따로 알린다
  const done = days.filter((x) => x.q >= PANEL * 0.9);
  const last = done[done.length - 1] ?? days[days.length - 1], prev = done[done.length - 2];
  const partial = days[days.length - 1] !== last ? days[days.length - 1] : null;
  const dates = allDates(days[0].d, days[days.length - 1].d);
  const measured = new Set(days.map((x) => x.d));
  const missing = dates.filter((d) => !measured.has(d));

  const series: Series[] = [
    { key: "v", label: "인포시즈 언급률", color: "var(--accent)", points: new Map(days.map((x) => [x.d, { v: x.v, n: x.n }])) },
    ...(base ? [{ key: "base", label: "10월 기준 측정", color: "var(--ink-3)", points: new Map(dates.map((d) => [d, { v: base.v, n: base.n }])) }] : []),
  ];

  const names = [...new Set(brands.map((b) => b.name))];
  const brandSeries: Series[] = names.map((name, i) => ({
    key: name,
    label: name,
    color: brands.find((b) => b.name === name)?.role === "self" ? "var(--accent)" : COLORS[i % COLORS.length],
    points: new Map(brands.filter((b) => b.name === name).map((b) => [b.d, { v: b.v, n: days.find((x) => x.d === b.d)?.n ?? 0 }])),
  }));

  const shown = dates.filter((d) => measured.has(d)).slice(-10);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">매일 측정</h1>
        <p className="mt-1 max-w-[80ch] text-[14px] leading-relaxed text-ink-2">
          대표 질문 {PANEL}개를 매일 한 번 Claude에 묻고, 답변에 인포시즈가 나오는지 봅니다. 기준선은 같은 질문을 10월에 10번씩 물었을 때의 언급률입니다.
          마지막 측정 {dateLabel(last.d)} · 질문 {last.q}개 · 답변 {num(last.n)}건.
        </p>
        {partial && <p className="mt-2 text-[13px] text-ink-3">{dateLabel(partial.d)} 측정 진행 중: 질문 {partial.q}/{PANEL}개. 다 모이면 위 지표가 이 날짜로 바뀝니다.</p>}
        {missing.length > 0 && (
          <p className="mt-2 text-[13px] text-ink-3">측정하지 못한 날: {missing.map(dateLabel).join(", ")} (크롤러 오류·로그인 만료)</p>
        )}
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="인포시즈 언급률" value={pct(last.v)}>
          <Delta now={last.v} before={prev?.v} label="전날 측정" />
          {base && <Delta now={last.v} before={base.v} label="10월 기준" />}
        </Kpi>
        <Kpi label="자사 페이지 인용률" value={pct(last.own)}>
          <Delta now={last.own} before={prev?.own} label="전날 측정" />
        </Kpi>
        <Kpi label="언급될 때 평균 순위" value={last.rank == null ? "-" : `${last.rank.toFixed(1)}위`} />
        <Kpi label="언급된 질문" value={`${queries.filter((q) => (q.hits[last.d] ?? 0) > 0).length}개`}>
          <span className="text-xs text-ink-3">{PANEL}개 중</span>
        </Kpi>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="날짜별 언급률" hint="회색 선은 10월 기준 측정. 하루 한 번 묻기 때문에 날마다 2~3%p는 흔들립니다">
          <LineChart dates={dates} series={series} fmt={(v) => pct(v)} dateLabel={dateLabel} />
        </Card>
        <Card title="경쟁사와 함께 보기" hint="각 회사가 나온 답변의 비율">
          <LineChart dates={dates} series={brandSeries} fmt={(v) => pct(v)} dateLabel={dateLabel} />
        </Card>
      </div>

      <Card title="인포시즈가 나온 질문" hint={`최근 측정일별로 언급(●)됐는지. 10월 기준은 같은 질문을 10번 물었을 때 언급된 비율. 한 번이라도 언급된 질문만 보입니다 (${queries.length}개)`}>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-3">
                <th className="py-2 pr-3 font-normal">질문</th>
                <th className="py-2 pr-3 font-normal">시장·단계</th>
                {shown.map((d) => <th key={d} className="w-10 py-2 text-center font-normal tabular-nums">{dateLabel(d)}</th>)}
                <th className="w-16 py-2 text-right font-normal">10월 기준</th>
              </tr>
            </thead>
            <tbody>
              {queries.map((q) => (
                <tr key={q.id} className="border-b border-line/60 last:border-0">
                  <td className="max-w-[520px] py-2 pr-3 leading-snug">{q.text}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-xs text-ink-3">{valueLabel("market", q.market)} · {valueLabel("stage", q.stage)}</td>
                  {shown.map((d) => {
                    const v = q.hits[d];
                    return (
                      <td key={d} className="py-2 text-center">
                        {v == null ? <span className="text-ink-3">-</span> : v > 0 ? <span className="text-accent" title={pct(v)}>●</span> : <span className="text-line">○</span>}
                      </td>
                    );
                  })}
                  <td className="py-2 text-right tabular-nums text-ink-2">{pct(q.base, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={`${dateLabel(last.d)} 많이 인용된 도메인`} hint="강조된 줄은 인포시즈 자사 도메인">
        <ol className="grid gap-x-8 gap-y-1.5 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          {domains.map((x, i) => (
            <li key={x.domain} className={`flex justify-between gap-3 ${x.own ? "font-semibold text-accent" : ""}`}>
              <span className="truncate"><span className="mr-2 tabular-nums text-ink-3">{i + 1}</span>{x.domain}</span>
              <span className="tabular-nums text-ink-2">{x.k}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
