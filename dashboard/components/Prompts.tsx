"use client";
import { CaretDown, CaretUp, MagnifyingGlass } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { valueLabel } from "@/lib/axes";
import { ENGINE_COLOR, ENGINES, num, pct, scopeQuery } from "@/lib/scope";
import { CaseDrawer } from "./CaseDrawer";
import { ScopeBar, useScope } from "./ScopeBar";

type Row = {
  query_id: number; query_text: string; market: string; stage: string; lang: string; industry: string;
  n: number; visibility: number; rank: number | null; own: number; citations: number;
  engines: Record<string, [number, number]> | null; top_competitor: string | null;
};
type SortKey = "visibility" | "rank" | "own" | "citations" | "n";
const COLS: { key: SortKey; label: string; hint: string }[] = [
  { key: "visibility", label: "가시성", hint: "인포시즈가 나온 답변 비율" },
  { key: "rank", label: "평균 순위", hint: "나왔을 때 몇 번째" },
  { key: "own", label: "자사 링크율", hint: "출처에 인포시즈 사이트" },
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
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">프롬프트</h1>
        <p className="mt-1 text-sm text-ink-3">
          추적 중인 질문 {num(all.length)}개 · 인포시즈가 한 번이라도 나온 질문 {num(seen)}개
        </p>
      </div>
      <ScopeBar scope={scope} set={set} />

      <section className="rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="flex rounded-lg border border-line p-0.5 text-[13px]">
            {([["all", `전체 ${num(all.length)}`], ["seen", `언급됨 ${num(seen)}`], ["unseen", `언급 안 됨 ${num(all.length - seen)}`]] as const).map(([v, l]) => (
              <button key={v} onClick={() => { setTab(v); setLimit(PAGE); }} className={`rounded-md px-2.5 py-1 ${tab === v ? "bg-surface-2 font-medium text-ink" : "text-ink-3 hover:text-ink"}`}>
                {l}
              </button>
            ))}
          </div>
          <label className="ml-auto flex w-full items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[13px] focus-within:border-ink-3 sm:w-72">
            <MagnifyingGlass size={14} className="text-ink-3" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} placeholder="질문 검색" className="w-full bg-transparent outline-none placeholder:text-ink-3" />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full min-w-[960px] text-[13px] transition-opacity ${data && data.key !== qs ? "opacity-50" : ""}`}>
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-3">
                <th className="px-4 py-2.5 font-normal">질문</th>
                {COLS.map((c) => (
                  <th key={c.key} className="px-3 py-2.5 text-right font-normal" title={c.hint}>
                    <button onClick={() => onSort(c.key)} className={`inline-flex items-center gap-0.5 hover:text-ink ${sort.key === c.key ? "font-medium text-ink" : ""}`}>
                      {c.label}
                      {sort.key === c.key && (sort.desc ? <CaretDown size={11} weight="bold" /> : <CaretUp size={11} weight="bold" />)}
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2.5 font-normal">엔진별 가시성</th>
                <th className="px-4 py-2.5 font-normal">가장 많이 나온 경쟁사</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {!data && Array.from({ length: 10 }, (_, i) => (
                <tr key={i}><td colSpan={9} className="px-4 py-3"><div className="skeleton h-5 rounded" /></td></tr>
              ))}
              {rows.slice(0, limit).map((r) => (
                <tr key={r.query_id} onClick={() => setOpen(r)} className="cursor-pointer transition hover:bg-surface-2">
                  <td className="max-w-[420px] px-4 py-3">
                    <p className="line-clamp-2 leading-snug text-ink">{r.query_text}</p>
                    <p className="mt-1 flex flex-wrap gap-1 text-[11px] text-ink-3">
                      <span className="rounded bg-surface-2 px-1.5 py-px">{valueLabel("market", r.market)}</span>
                      <span className="rounded bg-surface-2 px-1.5 py-px">{valueLabel("stage", r.stage)}</span>
                      <span className="rounded bg-surface-2 px-1.5 py-px">{valueLabel("lang", r.lang)}</span>
                    </p>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${(r.visibility / maxVis) * 100}%` }} />
                      </div>
                      <span className={`w-12 tabular-nums ${r.visibility ? "font-medium text-ink" : "text-ink-3"}`}>{pct(r.visibility)}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink-2">{r.rank != null ? r.rank.toFixed(1) : "-"}</td>
                  <td className={`px-3 py-3 text-right tabular-nums ${r.own ? "text-ink" : "text-ink-3"}`}>{pct(r.own)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink-2">{num(r.citations)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink-3">{num(r.n)}</td>
                  <td className="px-3 py-3">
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
                            {v ? Math.round(v[0] * 100) : "·"}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-ink-2">{r.top_competitor ?? <span className="text-ink-3">-</span>}</td>
                </tr>
              ))}
              {data && rows.length === 0 && (
                <tr><td colSpan={9} className="py-16 text-center text-sm text-ink-3">조건에 맞는 질문이 없습니다.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-ink-3">
          <span className="flex flex-wrap items-center gap-3">
            엔진 칸: 숫자는 가시성(%)
            {ENGINES.map((e) => (
              <span key={e} className="inline-flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: ENGINE_COLOR[e] }} />{valueLabel("engine", e)}</span>
            ))}
          </span>
          {rows.length > limit && (
            <button onClick={() => setLimit((l) => l + PAGE)} className="rounded-md border border-line px-3 py-1 text-ink-2 hover:bg-surface-2">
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
