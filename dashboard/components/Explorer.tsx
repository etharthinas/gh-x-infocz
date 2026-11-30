"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { VISIBLE_AXES, AXIS, METRIC, METRICS, OTHER, valueLabel, type Filters } from "@/lib/axes";
import { PRESETS, queryToView, viewToQuery, type View } from "@/lib/view";
import { CaseDrawer } from "./CaseDrawer";
import { Chart, fmt, type Pick, type Row } from "./Chart";
import { FilterBar } from "./FilterBar";

type Kpi = { responses: number; mention: number | null; own: number | null; citations: number | null; last: string | null };
const GROUPS = [...new Set(VISIBLE_AXES.map((a) => a.group))];

const METRIC_GROUPS = [...new Set(METRICS.map((m) => m.group))];

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 flex items-center gap-2 text-xs font-medium text-ink-2">
        <span className="grid size-[18px] place-items-center rounded-full bg-surface-2 text-[11px] tabular-nums text-ink-2">{n}</span>
        {title}
      </p>
      {children}
    </div>
  );
}

function AxisSelect({ value, onChange, allowNone, exclude, label }: { value: string; onChange: (v: string) => void; allowNone?: boolean; exclude?: string; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-line bg-surface py-2 pl-3 pr-8 text-[14px] font-medium text-ink hover:border-ink-3 focus:outline-2 focus:outline-accent"
    >
      {allowNone && <option value="">비교 안 함</option>}
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {VISIBLE_AXES.filter((a) => a.group === g && a.key !== exclude).map((a) => (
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

  // 차트 위 한 줄 요약: 분할이 없을 때 가장 높은/낮은 항목 (표본 30건 이상만)
  const summary = (() => {
    if (!data || view.s || data.rows.length < 2 || view.m === "share") return null;
    const ok = data.rows.filter((r) => r.x !== OTHER && r.x !== "__null" && (!isRate || r.n >= 30));
    if (ok.length < 2) return null;
    const sorted = [...ok].sort((a, b) => b.v - a.v);
    const hi = sorted[0], lo = sorted[sorted.length - 1];
    const overall = view.m === "mention" ? data.kpi.mention : view.m === "own" ? data.kpi.own : null;
    const word = isRate ? ["가장 높음", "가장 낮음"] : ["가장 많음", "가장 적음"];
    return [
      { k: word[0], v: `${valueLabel(view.x, hi.x)} ${fmt(view.m, hi.v)}` },
      { k: word[1], v: `${valueLabel(view.x, lo.x)} ${fmt(view.m, lo.v)}` },
      ...(overall != null ? [{ k: "전체 평균", v: fmt(view.m, overall) }] : []),
    ];
  })();

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 md:px-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">탐색</h1>
      <section className="grid grid-cols-2 gap-y-6 border-b border-line pb-8 md:grid-cols-4">
        {[
          { label: "수집한 AI 답변", sub: Object.keys(view.f).length ? "필터 적용됨" : "5개 엔진 전체", value: k ? `${k.responses.toLocaleString("ko-KR")}건` : null },
          { label: "언급률", sub: METRIC.mention.hint, value: k ? fmt("mention", k.mention) : null },
          { label: "자사 링크율", sub: METRIC.own.hint, value: k ? fmt("own", k.own) : null },
          { label: "최근 수집", sub: "매시 7분에 갱신", value: k ? (k.last ? new Date(k.last).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "-") : null },
        ].map((kpi, i) => (
          <div key={kpi.label} className={`px-1 md:px-6 ${i ? "md:border-l md:border-line" : "md:pl-0"}`}>
            <p className="text-xs text-ink-3">{kpi.label}</p>
            {kpi.value == null ? (
              <div className="skeleton mt-2 h-8 w-28 rounded" />
            ) : (
              <p className="mt-1 text-[28px] font-semibold tracking-tight tabular-nums">{kpi.value}</p>
            )}
            <p className="mt-1 max-w-[32ch] text-xs leading-snug text-ink-3">{kpi.sub}</p>
          </div>
        ))}
      </section>

      <section className="mt-8 rounded-2xl border border-line bg-surface p-4 md:p-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Step n={1} title="무엇을 볼까요">
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {METRIC_GROUPS.map((g) => (
                <div key={g} className="flex items-center gap-1.5">
                  <span className="text-[11px] text-ink-3">{g}</span>
                  <div className="flex rounded-lg border border-line p-0.5">
                    {METRICS.filter((m) => m.group === g).map((m) => (
                      <button
                        key={m.key}
                        onClick={() => set({ m: m.key })}
                        className={`rounded-md px-2.5 py-1.5 text-[13px] transition active:scale-[0.97] ${view.m === m.key ? "bg-accent font-medium text-white" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[13px] leading-snug text-ink">{metric.hint}</p>
            <p className="mt-0.5 text-xs text-ink-3">{metric.example}</p>
          </Step>
          <Step n={2} title="무엇별로 나눌까요 (막대)">
            <AxisSelect label="가로 항목" value={view.x} onChange={(x) => set({ x })} />
          </Step>
          <Step n={3} title="색으로 함께 비교 (선택)">
            <div className="flex gap-2">
              <AxisSelect label="비교 항목" value={view.s} onChange={(s) => set({ s })} allowNone exclude={view.x} />
              {view.s && (
                <div className="flex shrink-0 rounded-lg border border-line p-0.5 text-xs">
                  {(["bar", "heat"] as const).map((v) => (
                    <button
                      key={v}
                      onClick={() => set({ v })}
                      className={`rounded-md px-2.5 ${view.v === v ? "bg-surface-2 font-medium text-ink" : "text-ink-3 hover:text-ink"}`}
                    >
                      {v === "bar" ? "막대" : "표"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Step>
        </div>
        <div className="mt-5 border-t border-line pt-4">
          <FilterBar filters={view.f} onChange={(f) => set({ f })} />
        </div>
      </section>

      <div className="mt-4 flex flex-wrap gap-1.5">
        <span className="py-1 pr-1 text-xs text-ink-3">바로 보기</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => router.replace(`${pathname}?${viewToQuery({ s: "", v: "bar", f: {}, ...p.view })}`, { scroll: false })}
            className="rounded-full bg-surface-2 px-3 py-1 text-xs text-ink-2 transition hover:bg-line hover:text-ink active:scale-[0.97]"
          >
            {p.label}
          </button>
        ))}
      </div>

      <section className="mt-10">
        <div className="mb-6">
          <h2 className="text-xl font-semibold tracking-tight">
            {AXIS[view.x].label}별 {metric.label}
            {view.s ? <span className="text-ink-2">, {AXIS[view.s].label}로 비교</span> : null}
          </h2>
          {summary && (
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
              {summary.map((x) => (
                <div key={x.k} className="flex gap-2">
                  <dt className="text-ink-3">{x.k}</dt>
                  <dd className="font-medium tabular-nums text-ink">{x.v}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-2 max-w-[80ch] text-xs text-ink-3">
            막대나 칸을 누르면 실제 AI 답변을 볼 수 있습니다.
            {isRate ? " 흐린 막대는 답변이 30건 미만이라 수치가 흔들릴 수 있습니다." : ""}
            {" "}n = 답변 수.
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
