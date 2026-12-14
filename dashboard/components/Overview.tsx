"use client";
import { PageHeader } from "./PageHeader";
import { ArrowDown, ArrowUp } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { num, pct, scopeQuery } from "@/lib/scope";
import { LineChart, type Series } from "./LineChart";
import { ScopeBar, useScope } from "./ScopeBar";
import { Section, Seg, Stat, StatRow } from "./ui";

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

// 비율은 %p 차이, 순위는 낮을수록 좋다
function Delta({ now, prev, kind }: { now: number | null; prev: number | null | undefined; kind: "rate" | "rank" }) {
  if (now == null || prev == null) return null;
  const d = now - prev;
  if (Math.abs(d) < (kind === "rate" ? 0.0005 : 0.05)) return <span>이전 기간과 같음</span>;
  const good = kind === "rate" ? d > 0 : d < 0;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${good ? "text-[var(--s6)]" : "text-[var(--s8)]"}`}>
      <Icon size={12} weight="bold" />
      {kind === "rate" ? `${Math.abs(d * 100).toFixed(1)}%p` : Math.abs(d).toFixed(1)}
      <span className="ml-1 font-normal text-ink-3">이전 기간 대비</span>
    </span>
  );
}

export function Overview() {
  const { scope, set } = useScope();
  const [data, setData] = useState<{ key: string; d: Data } | null>(null);
  const [mode, setMode] = useState<"self" | "brand">("self");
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
    if (mode === "self") {
      // 매일 측정은 Claude 하나뿐이라 엔진으로 나누지 않는다: 인포시즈 한 줄
      dates = [...new Set(d.series.map((r) => r.d))].sort();
      series = [{
        key: "self", label: "인포시즈", color: "var(--accent)",
        points: new Map(d.series.map((r) => [r.d, { v: r.v, n: r.n }])),
      }];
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

  // "답변 77개 중 1개"처럼 비율을 셀 수 있는 말로 바꾼다
  const oneIn = (v: number | null | undefined, unit: string, of: string) =>
    v ? `${unit} ${Math.round(1 / v).toLocaleString("ko-KR")}${of} 중 1${of}` : null;
  const kpis = [
    { label: "언급률", value: d ? pct(k?.visibility) : null, means: oneIn(k?.visibility, "AI 답변", "개") && `${oneIn(k?.visibility, "AI 답변", "개")}에 인포시즈 등장`, delta: <Delta now={k?.visibility ?? null} prev={d?.prev?.visibility} kind="rate" /> },
    { label: "언급될 때 순위", value: d ? (k?.rank != null ? `${k.rank.toFixed(1)}번째` : "-") : null, means: k?.rank != null ? "답변에 나온 업체 중 인포시즈 차례" : null, delta: <Delta now={k?.rank ?? null} prev={d?.prev?.rank} kind="rank" /> },
    { label: "업체 언급 점유율", value: d ? pct(k?.sov) : null, means: oneIn(k?.sov, "업체 이름", "번") && `${oneIn(k?.sov, "업체 이름", "번")}이 인포시즈`, delta: <Delta now={k?.sov ?? null} prev={d?.prev?.sov} kind="rate" /> },
    { label: "자사 페이지 인용률", value: d ? pct(k?.own) : null, means: oneIn(k?.own, "AI 답변", "개") && `${oneIn(k?.own, "AI 답변", "개")}이 인포시즈 페이지 인용`, delta: <Delta now={k?.own ?? null} prev={d?.prev?.own} kind="rate" /> },
  ];
  const maxVis = Math.max(1e-9, ...(d?.competitors.map((c) => c.visibility) ?? [0]));
  const maxShare = Math.max(1e-9, ...(d?.domains.map((x) => x.share) ?? [0]));

  return (
    <div>
      <PageHeader title="현황" actions={<Link href="/insights" className="btn btn-line">기회 찾기</Link>} />
      <ScopeBar scope={scope} set={set} />

      <div className={`mt-6 transition-opacity ${loading && d ? "opacity-60" : ""}`}>
        <StatRow>
          {kpis.map((x) => (
            <Stat key={x.label} label={x.label} value={x.value}>
              {x.means && <span>{x.means}</span>}
              {d && x.delta}
            </Stat>
          ))}
        </StatRow>
      </div>

      <Section
        className="mt-10"
        title="Claude 매일 측정 언급률"
        aside={<>
          <Seg label="보기" value={mode} options={[["self", "인포시즈"], ["brand", "경쟁사와 비교"]]} onChange={setMode} />
          <Seg label="단위" value={scope.g} options={[["week", "주"], ["day", "일"]]} onChange={(g) => set({ g })} />
        </>}
      >
        <div className={`transition-opacity ${loading && d ? "opacity-50" : ""}`}>
          {d ? <LineChart dates={dates} series={series} fmt={(v) => pct(v, v < 0.1 ? 1 : 0)} dateLabel={dateLabel} /> : <div className="skeleton h-[280px] rounded-lg" />}
        </div>
      </Section>

      <div className="mt-12 grid gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section title="경쟁 구도">
          <div className="overflow-x-auto">
            <table className="tbl min-w-[560px]">
              <thead>
                <tr>
                  <th className="w-10">#</th>
                  <th>업체</th>
                  <th className="w-[200px]">언급률</th>
                  <th className="num w-[88px]">점유율</th>
                  <th className="num w-[96px]">언급될 때 순위</th>
                  <th className="num w-[72px]">긍정 비율</th>
                </tr>
              </thead>
              <tbody>
                {(d?.competitors ?? []).map((c) => {
                  const self = c.role === "self";
                  return (
                    <tr key={c.name} className={self ? "bg-accent-soft/70" : ""}>
                      <td className="tabular-nums text-ink-3">{c.pos}</td>
                      <td className={`max-w-[240px] truncate whitespace-nowrap ${self ? "font-semibold text-accent dark:text-link" : "text-ink"}`} title={c.name}>{c.name}</td>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full" style={{ width: `${(c.visibility / maxVis) * 100}%`, background: self ? "var(--accent)" : "var(--ink-3)" }} />
                          </div>
                          <span className="w-11 text-right tabular-nums">{pct(c.visibility)}</span>
                        </div>
                      </td>
                      <td className="num">{pct(c.sov)}</td>
                      <td className="num">{c.rank != null ? `${c.rank.toFixed(1)}번째` : "-"}</td>
                      <td className="num">{pct(c.positive, 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!d && <div className="skeleton h-64 rounded-lg" />}
        </Section>

        <Section title="많이 인용된 출처">
          <ul className="space-y-3">
            {(d?.domains ?? []).map((x) => (
              <li key={x.domain} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1.5 text-[13px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-ink">{x.domain}</span>
                  {x.own && <span className="chip chip-accent">자사</span>}
                </span>
                <span className="text-xs tabular-nums text-ink-3">{num(x.k)}건</span>
                <span className="w-12 text-right tabular-nums text-ink-2">{pct(x.share)}</span>
                <div className="col-span-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full" style={{ width: `${(x.share / maxShare) * 100}%`, background: x.own ? "var(--accent)" : "var(--ink-3)" }} />
                </div>
              </li>
            ))}
          </ul>
          {!d && <div className="skeleton h-64 rounded-lg" />}
        </Section>
      </div>
    </div>
  );
}
