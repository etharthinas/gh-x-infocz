"use client";
import { ArrowDown, ArrowUp, Info } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { valueLabel } from "@/lib/axes";
import { ENGINE_COLOR, num, pct, scopeQuery } from "@/lib/scope";
import { LineChart, type Series } from "./LineChart";
import { ScopeBar, useScope } from "./ScopeBar";

type Kpi = { responses: number; visibility: number | null; own: number | null; rank: number | null; sov: number | null };
type Data = {
  kpi: Kpi; prev: Kpi | null; g: "week" | "day";
  series: { d: string; engine: string; v: number; n: number }[];
  brands: { d: string; name: string; v: number; n: number }[];
  competitors: { name: string; role: string; pos: number; k: number; visibility: number; sov: number; rank: number | null; positive: number | null }[];
  domains: { domain: string; k: number; own: boolean; share: number }[];
  range: { first: string; last: string };
};

const BRAND_COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)"];

function Card({ title, hint, right, children, className = "" }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-5 ${className}`}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border border-line p-0.5 text-xs">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`rounded-md px-2.5 py-1 ${value === v ? "bg-surface-2 font-medium text-ink" : "text-ink-3 hover:text-ink"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

// 비율은 %p 차이, 순위는 낮을수록 좋다
function Delta({ now, prev, kind }: { now: number | null; prev: number | null | undefined; kind: "rate" | "rank" }) {
  if (now == null || prev == null) return <span className="text-xs text-ink-3">이전 기간 없음</span>;
  const d = now - prev;
  if (Math.abs(d) < (kind === "rate" ? 0.0005 : 0.05)) return <span className="text-xs text-ink-3">변화 없음</span>;
  const good = kind === "rate" ? d > 0 : d < 0;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${good ? "text-[var(--s6)]" : "text-[var(--s8)]"}`}>
      <Icon size={12} weight="bold" />
      {kind === "rate" ? `${Math.abs(d * 100).toFixed(1)}%p` : Math.abs(d).toFixed(1)}
      <span className="ml-1 font-normal text-ink-3">이전 기간 대비</span>
    </span>
  );
}

export function Overview() {
  const { scope, set } = useScope();
  const [data, setData] = useState<{ key: string; d: Data } | null>(null);
  const [mode, setMode] = useState<"engine" | "brand">("engine");
  const qs = scopeQuery(scope);

  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/overview?${qs}`, { signal: ac.signal }).then((r) => r.json()).then((d) => setData({ key: qs, d })).catch(() => {});
    return () => ac.abort();
  }, [qs]);

  const d = data?.d;
  const loading = data?.key !== qs;
  const k = d?.kpi;
  const dateLabel = (s: string) => {
    const [, m, dd] = s.split("-");
    return d?.g === "day" ? `${+m}/${+dd}` : `${+m}/${+dd}주`;
  };

  let dates: string[] = [], series: Series[] = [];
  if (d) {
    if (mode === "engine") {
      dates = [...new Set(d.series.map((r) => r.d))].sort();
      const engines = [...new Set(d.series.map((r) => r.engine))];
      series = engines.map((e) => ({
        key: e, label: valueLabel("engine", e), color: ENGINE_COLOR[e] ?? "var(--s-other)",
        points: new Map(d.series.filter((r) => r.engine === e).map((r) => [r.d, { v: r.v, n: r.n }])),
      }));
    } else {
      dates = [...new Set(d.brands.map((r) => r.d))].sort();
      // 인포시즈를 항상 첫 줄(파랑)에
      const names = [...d.competitors].sort((a, b) => Number(b.role === "self") - Number(a.role === "self") || a.pos - b.pos)
        .map((c) => c.name).filter((n) => d.brands.some((b) => b.name === n));
      series = names.slice(0, 7).map((n, i) => ({
        key: n, label: n, color: BRAND_COLORS[i],
        points: new Map(d.brands.filter((r) => r.name === n).map((r) => [r.d, { v: r.v, n: r.n }])),
      }));
    }
  }

  const kpis = [
    { label: "가시성", hint: "인포시즈가 나온 답변 비율", value: pct(k?.visibility), delta: <Delta now={k?.visibility ?? null} prev={d?.prev?.visibility} kind="rate" /> },
    { label: "평균 순위", hint: "답변에서 인포시즈가 몇 번째로 나왔나", value: k?.rank != null ? `${k.rank.toFixed(1)}위` : "-", delta: <Delta now={k?.rank ?? null} prev={d?.prev?.rank} kind="rank" /> },
    { label: "점유율", hint: "인포시즈·경쟁사 언급 중 인포시즈 몫", value: pct(k?.sov), delta: <Delta now={k?.sov ?? null} prev={d?.prev?.sov} kind="rate" /> },
    { label: "자사 링크율", hint: "출처에 인포시즈 사이트가 걸린 답변 비율", value: pct(k?.own), delta: <Delta now={k?.own ?? null} prev={d?.prev?.own} kind="rate" /> },
  ];
  const maxVis = Math.max(1e-9, ...(d?.competitors.map((c) => c.visibility) ?? [0]));
  const maxShare = Math.max(1e-9, ...(d?.domains.map((x) => x.share) ?? [0]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">개요</h1>
        <p className="mt-1 text-sm text-ink-3">
          AI 답변 속 인포시즈 노출 · 답변 {k ? num(k.responses) : "-"}건
          {d?.range ? ` · 수집 ${d.range.first} ~ ${d.range.last}` : ""}
        </p>
      </div>
      <ScopeBar scope={scope} set={set} />

      <div className={`grid grid-cols-2 gap-3 transition-opacity lg:grid-cols-4 ${loading && d ? "opacity-60" : ""}`}>
        {kpis.map((x) => (
          <div key={x.label} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-[13px] font-medium text-ink-2">{x.label}</p>
            {d ? <p className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{x.value}</p> : <div className="skeleton mt-2 h-7 w-24 rounded" />}
            <div className="mt-2 min-h-4">{d && x.delta}</div>
            <p className="mt-2 text-xs text-ink-3">{x.hint}</p>
          </div>
        ))}
      </div>

      <Card
        title="가시성 추이"
        hint={mode === "engine" ? "엔진별, 인포시즈가 나온 답변 비율" : "브랜드별, 그 브랜드가 나온 답변 비율"}
        right={
          <div className="flex gap-2">
            <Seg value={mode} options={[["engine", "엔진별"], ["brand", "경쟁사 비교"]]} onChange={setMode} />
            <Seg value={scope.g} options={[["week", "주"], ["day", "일"]]} onChange={(g) => set({ g })} />
          </div>
        }
      >
        <div className={`transition-opacity ${loading && d ? "opacity-50" : ""}`}>
          {d ? <LineChart dates={dates} series={series} fmt={(v) => pct(v, v < 0.1 ? 1 : 0)} dateLabel={dateLabel} /> : <div className="skeleton h-[280px] rounded-lg" />}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-ink-3">
          <Info size={14} className="mt-px shrink-0" />
          지금 데이터는 질문마다 수집한 날이 달라서, 선의 오르내림에는 그날 어떤 질문을 돌렸는지의 차이도 섞여 있습니다. 같은 질문 묶음을 매일 돌리는 추적 수집이 쌓이면 실제 추이가 됩니다. 답변 10건 미만인 구간은 그리지 않습니다.
        </p>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title="경쟁 구도" hint="답변에 함께 나온 인포시즈와 경쟁사">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-3">
                <th className="w-8 pb-2 font-normal">#</th>
                <th className="pb-2 font-normal">브랜드</th>
                <th className="pb-2 font-normal">가시성</th>
                <th className="pb-2 text-right font-normal">점유율</th>
                <th className="pb-2 text-right font-normal">평균 순위</th>
                <th className="hidden pb-2 text-right font-normal sm:table-cell">긍정</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(d?.competitors ?? []).map((c) => (
                <tr key={c.name} className={c.role === "self" ? "bg-accent-soft/60" : ""}>
                  <td className="py-2 text-ink-3 tabular-nums">{c.pos}</td>
                  <td className="py-2 pr-3">
                    <span className={c.role === "self" ? "font-semibold text-accent" : "text-ink"}>{c.name}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full" style={{ width: `${(c.visibility / maxVis) * 100}%`, background: c.role === "self" ? "var(--accent)" : "var(--ink-3)" }} />
                      </div>
                      <span className="tabular-nums">{pct(c.visibility)}</span>
                    </div>
                  </td>
                  <td className="py-2 text-right tabular-nums">{pct(c.sov)}</td>
                  <td className="py-2 text-right tabular-nums">{c.rank != null ? c.rank.toFixed(1) : "-"}</td>
                  <td className="hidden py-2 text-right tabular-nums sm:table-cell">{pct(c.positive, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d && <div className="skeleton h-64 rounded-lg" />}
        </Card>

        <Card title="많이 인용된 출처" hint="답변 출처 링크의 도메인">
          <ul className="space-y-2.5">
            {(d?.domains ?? []).map((x) => (
              <li key={x.domain} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[13px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-ink">{x.domain}</span>
                  {x.own && <span className="rounded-full bg-accent-soft px-1.5 py-px text-[11px] text-accent">자사</span>}
                </span>
                <span className="text-xs text-ink-3 tabular-nums">{num(x.k)} · {pct(x.share)}</span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full" style={{ width: `${(x.share / maxShare) * 100}%`, background: x.own ? "var(--accent)" : "var(--ink-3)" }} />
                </div>
              </li>
            ))}
          </ul>
          {!d && <div className="skeleton h-64 rounded-lg" />}
        </Card>
      </div>
    </div>
  );
}
