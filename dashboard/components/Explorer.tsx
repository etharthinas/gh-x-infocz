"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AXES, AXIS, METRIC, METRICS, OTHER, valueLabel, type Filters } from "@/lib/axes";
import { PRESETS, queryToView, viewToQuery, type View } from "@/lib/view";
import { CaseDrawer } from "./CaseDrawer";
import { Chart, fmt, type Pick, type Row } from "./Chart";
import { FilterBar } from "./FilterBar";

type Kpi = { responses: number; mention: number | null; own: number | null; citations: number | null; last: string | null };
const GROUPS = [...new Set(AXES.map((a) => a.group))];

function AxisSelect({ value, onChange, allowNone, exclude, label }: { value: string; onChange: (v: string) => void; allowNone?: boolean; exclude?: string; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-line bg-surface py-1.5 pl-3 pr-8 text-[15px] font-semibold text-accent hover:border-ink-3 focus:outline-2 focus:outline-accent"
    >
      {allowNone && <option value="">나누지 않음</option>}
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {AXES.filter((a) => a.group === g && a.key !== exclude).map((a) => (
            <option key={a.key} value={a.key}>{a.label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function Explorer() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = queryToView(new URLSearchParams(params.toString()));
  const [data, setData] = useState<{ key: string; rows: Row[]; kpi: Kpi } | null>(null);
  const [failed, setFailed] = useState<{ key: string; msg: string } | null>(null);
  const [drawer, setDrawer] = useState<{ title: string; filters: Filters } | null>(null);

  const set = useCallback(
    (patch: Partial<View>) => {
      const next = { ...view, ...patch };
      if (next.s === next.x) next.s = "";
      router.replace(`${pathname}?${viewToQuery(next)}`, { scroll: false });
    },
    [view, router, pathname],
  );

  const qs = viewToQuery({ m: view.m, x: view.x, s: view.s, f: view.f });
  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/pivot?${qs}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.statusText)))
      .then((d) => setData({ key: qs, ...d }))
      .catch((e) => { if (!ac.signal.aborted) setFailed({ key: qs, msg: String(e) }); });
    return () => ac.abort();
  }, [qs]);
  const error = failed?.key === qs ? failed.msg : null;
  const loading = !error && data?.key !== qs;

  const onPick = ({ xv, sv, shownX, shownS }: Pick) => {
    const f: Filters = { ...view.f };
    const add = (axis: string, v: string, shown: string[]) => {
      if (v === OTHER) f[`!${axis}`] = shown.filter((s) => s !== OTHER);
      else f[axis] = [v];
    };
    add(view.x, xv, shownX);
    if (view.s && sv) add(view.s, sv, shownS);
    const title = [valueLabel(view.x, xv), view.s && sv ? valueLabel(view.s, sv) : null].filter(Boolean).join(" · ");
    setDrawer({ title, filters: f });
  };

  const k = data?.kpi;
  const metric = METRIC[view.m];
  const isRate = metric.unit === "%" && view.m !== "share";

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 md:px-8">
      <section className="grid grid-cols-2 gap-y-6 border-b border-line pb-8 md:grid-cols-4">
        {[
          { label: "응답", value: k ? k.responses.toLocaleString("ko-KR") : null },
          { label: "인포시즈 언급률", value: k ? fmt("mention", k.mention) : null },
          { label: "자사 인용률", value: k ? fmt("own", k.own) : null },
          { label: k?.citations != null ? "인용" : "최근 수집", value: k ? (k.citations != null ? k.citations.toLocaleString("ko-KR") : k.last ? new Date(k.last).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "-") : null },
        ].map((kpi, i) => (
          <div key={kpi.label} className={`px-1 md:px-6 ${i ? "md:border-l md:border-line" : "md:pl-0"}`}>
            <p className="text-xs text-ink-3">{kpi.label}</p>
            {kpi.value == null ? (
              <div className="skeleton mt-2 h-8 w-28 rounded" />
            ) : (
              <p className="mt-1 text-[28px] font-semibold tracking-tight tabular-nums">{kpi.value}</p>
            )}
          </div>
        ))}
      </section>

      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-3 text-[15px] text-ink-2">
          <select
            aria-label="지표"
            value={view.m}
            onChange={(e) => set({ m: e.target.value })}
            className="rounded-lg border border-line bg-surface py-1.5 pl-3 pr-8 text-[15px] font-semibold text-accent hover:border-ink-3 focus:outline-2 focus:outline-accent"
          >
            {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
          <span>을(를)</span>
          <AxisSelect label="가로 항목" value={view.x} onChange={(x) => set({ x })} />
          <span>별로,</span>
          <AxisSelect label="분할" value={view.s} onChange={(s) => set({ s })} allowNone exclude={view.x} />
          <span>{view.s ? "로 나눠 보기" : ""}</span>
          {view.s && (
            <div className="ml-auto flex rounded-lg border border-line p-0.5 text-xs">
              {(["bar", "heat"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => set({ v })}
                  className={`rounded-md px-3 py-1.5 ${view.v === v ? "bg-surface-2 font-medium text-ink" : "text-ink-3 hover:text-ink"}`}
                >
                  {v === "bar" ? "막대" : "히트맵"}
                </button>
              ))}
            </div>
          )}
        </div>
        <FilterBar filters={view.f} onChange={(f) => set({ f })} />
        <div className="flex flex-wrap gap-1.5 pt-1">
          <span className="py-1 pr-1 text-xs text-ink-3">자주 보는 질문</span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => router.replace(`${pathname}?${viewToQuery({ s: "", f: {}, ...p.view })}`, { scroll: false })}
              className="rounded-full bg-surface-2 px-3 py-1 text-xs text-ink-2 transition hover:bg-line hover:text-ink active:scale-[0.97]"
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight">
            {AXIS[view.x].label}별 {metric.label}
            {view.s ? <span className="text-ink-2"> · {AXIS[view.s].label}</span> : null}
          </h1>
          <p className="mt-1 max-w-[70ch] text-[13px] text-ink-3">
            {metric.hint}.{" "}
            {isRate ? "흐린 막대는 응답 30건 미만이라 해석에 주의하세요. " : ""}
            막대나 칸을 누르면 해당 응답 사례가 열립니다.
          </p>
        </div>
        {error ? (
          <p className="rounded-lg border border-line px-4 py-10 text-center text-sm text-ink-2">데이터를 불러오지 못했습니다. ({error})</p>
        ) : !data ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-7 rounded" style={{ width: `${90 - i * 8}%` }} />)}
          </div>
        ) : (
          <div className={`transition-opacity ${loading ? "opacity-50" : ""}`}>
            <Chart rows={data.rows} view={view} onPick={onPick} />
          </div>
        )}
      </section>

      {drawer && <CaseDrawer key={JSON.stringify(drawer.filters)} title={drawer.title} filters={drawer.filters} onClose={() => setDrawer(null)} />}
    </main>
  );
}
