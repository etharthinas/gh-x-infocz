"use client";
import { CaretDown, CaretUp, MagnifyingGlass } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { valueLabel } from "@/lib/axes";
import { ENGINE_COLOR, ENGINES, num, pct, scopeQuery } from "@/lib/scope";
import { CaseDrawer } from "./CaseDrawer";
import { Seg } from "./ui";
import { ScopeBar, useScope } from "./ScopeBar";
import { EntityLink } from "@/components/EntityLink";

type Row = {
  query_id: number; query_text: string; market: string; stage: string; lang: string; industry: string;
  n: number; visibility: number; rank: number | null; own: number; citations: number;
  engines: Record<string, [number, number]> | null; top_competitor: string | null;
};
type SortKey = "visibility" | "rank" | "own" | "citations" | "n";
const COLS: { key: SortKey; label: string; hint: string }[] = [
  { key: "visibility", label: "언급률", hint: "인포시즈가 나온 답변 비율" },
  { key: "rank", label: "언급될 때 순위", hint: "답변에 나온 업체 중 인포시즈가 평균 몇 번째인가" },
  { key: "own", label: "자사 인용률", hint: "출처에 인포시즈 페이지가 걸린 답변 비율" },
  { key: "citations", label: "출처 링크", hint: "답변에 달린 링크 수 합계" },
  { key: "n", label: "답변", hint: "수집한 답변 수" },
];
const PAGE = 100;

export function Prompts() {
  const { scope, set } = useScope();
  const qs = scopeQuery({ f: scope.f, from: scope.from, to: scope.to });
  const [data, setData] = useState<{ key: string; rows: Row[] } | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "seen" | "unseen">("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "visibility", desc: true });
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Row | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/prompts?${qs}`, { signal: ac.signal }).then((r) => r.json()).then((rows) => setData({ key: qs, rows })).catch(() => {});
    return () => ac.abort();
  }, [qs]);

  const all = data?.rows ?? [];
  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    const out = all.filter((r) =>
      (tab === "all" || (tab === "seen" ? r.visibility > 0 : r.visibility === 0)) && (!s || r.query_text.toLowerCase().includes(s)));
    const dir = sort.desc ? -1 : 1;
    // 순위는 없는 값(언급 안 됨)을 항상 뒤로
    return out.sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      if (av == null) return bv == null ? 0 : 1;
      if (bv == null) return -1;
      return (av - bv) * dir || b.n - a.n;
    });
  }, [all, search, tab, sort]);

  const seen = all.filter((r) => r.visibility > 0).length;
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "rank" }));
  const maxVis = Math.max(1e-9, ...rows.map((r) => r.visibility));

  return (
    <div>
      <ScopeBar scope={scope} set={set} />

      <section className="mt-8">
        <div className="flex flex-wrap items-center gap-3 pb-4">
          <Seg label="질문 보기" value={tab} onChange={(v) => { setTab(v); setLimit(PAGE); }}
            options={[["all", `전체 ${num(all.length)}`], ["seen", `언급됨 ${num(seen)}`], ["unseen", `언급 안 됨 ${num(all.length - seen)}`]]} />
          <label className="field flex min-w-0 flex-1 items-center gap-2">
            <MagnifyingGlass size={14} className="text-ink-3" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} placeholder="질문 검색" className="w-full bg-transparent outline-none placeholder:text-ink-3" />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className={`tbl min-w-[1040px] transition-opacity ${data && data.key !== qs ? "opacity-50" : ""}`}>
            <thead>
              <tr>
                <th>질문</th>
                {COLS.map((c) => (
                  <th key={c.key} className="num" title={c.hint}>
                    <button onClick={() => onSort(c.key)} className={`inline-flex items-center gap-0.5 hover:text-ink ${sort.key === c.key ? "font-medium text-ink" : ""}`}>
                      {c.label}
                      {sort.key === c.key && (sort.desc ? <CaretDown size={11} weight="bold" /> : <CaretUp size={11} weight="bold" />)}
                    </button>
                  </th>
                ))}
                <th>엔진별 언급률</th>
                <th>가장 많이 나온 경쟁사</th>
              </tr>
            </thead>
            <tbody>
              {!data && Array.from({ length: 10 }, (_, i) => (
                <tr key={i}><td colSpan={9}><div className="skeleton h-5 rounded" /></td></tr>
              ))}
              {rows.slice(0, limit).map((r) => (
                <tr key={r.query_id} onClick={() => setOpen(r)} className="cursor-pointer transition hover:bg-surface-2">
                  <td className="max-w-[420px]">
                    <p className="line-clamp-2 leading-snug text-ink">{r.query_text}</p>
                    <p className="mt-1 flex flex-wrap gap-1 text-[11px] text-ink-3">
                      <span className="chip">{valueLabel("market", r.market)}</span>
                      <span className="chip">{valueLabel("stage", r.stage)}</span>
                      <span className="chip">{valueLabel("lang", r.lang)}</span>
                    </p>
                  </td>
                  <td className="num">
                    <div className="flex items-center justify-end gap-2">
                      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${(r.visibility / maxVis) * 100}%` }} />
                      </div>
                      <span className={`w-12 tabular-nums ${r.visibility ? "font-medium text-ink" : "text-ink-3"}`}>{pct(r.visibility)}</span>
                    </div>
                  </td>
                  <td className="num text-ink-2">{r.rank != null ? r.rank.toFixed(1) : "-"}</td>
                  <td className={`num ${r.own ? "text-ink" : "text-ink-3"}`}>{pct(r.own)}</td>
                  <td className="num text-ink-2">{num(r.citations)}</td>
                  <td className="num text-ink-3">{num(r.n)}</td>
                  <td>
                    <div className="flex gap-1">
                      {ENGINES.map((e) => {
                        const v = r.engines?.[e];
                        return (
                          <span
                            key={e}
                            title={`${valueLabel("engine", e)}: ${v ? `${pct(v[0])} (답변 ${v[1]}건)` : "답변 없음"}`}
                            className="grid h-6 w-9 place-items-center rounded text-[10px] tabular-nums"
                            style={
                              !v ? { background: "var(--surface-2)", color: "var(--ink-3)" }
                              : v[0] > 0 ? { background: `color-mix(in oklab, ${ENGINE_COLOR[e]} ${Math.round(25 + 75 * Math.min(1, v[0] * 2))}%, var(--surface))`, color: v[0] > 0.25 ? "#fff" : "var(--ink)" }
                              : { background: "transparent", color: "var(--ink-3)", boxShadow: "inset 0 0 0 1px var(--line)" }
                            }
                          >
                            {v ? Math.round(v[0] * 100) : "-"}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="max-w-0 text-ink-2">{r.top_competitor ? <EntityLink name={r.top_competitor} /> : <span className="text-ink-3">-</span>}</td>
                </tr>
              ))}
              {data && rows.length === 0 && (
                <tr><td colSpan={9} className="py-16 text-center text-sm text-ink-3">조건에 맞는 질문이 없어요.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs text-ink-3">
          <span className="flex flex-wrap items-center gap-3">
            엔진 칸: 숫자는 언급률(%)
            {ENGINES.map((e) => (
              <span key={e} className="inline-flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: ENGINE_COLOR[e] }} />{valueLabel("engine", e)}</span>
            ))}
          </span>
          {rows.length > limit && (
            <button onClick={() => setLimit((l) => l + PAGE)} className="btn btn-line btn-sm">
              더 보기 ({num(rows.length - limit)}개 남음)
            </button>
          )}
        </div>
      </section>

      {open && (
        <CaseDrawer key={open.query_id} title={open.query_text} filters={{ ...scope.f, query_id: [String(open.query_id)] }} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
