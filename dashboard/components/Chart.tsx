"use client";
import { useMemo, useRef, useState } from "react";
import { AXIS, METRIC, NULL, OTHER, valueLabel } from "@/lib/axes";
import type { View } from "@/lib/view";

export type Row = { x: string; s: string; v: number; n: number };
export type Pick = { xv: string; sv: string | null; shownX: string[]; shownS: string[] };

const SERIES = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6", "--s7", "--s8"];
const LOW_N = 30;

export function fmt(metric: string, v: number | null | undefined) {
  if (v == null || Number.isNaN(v)) return "-";
  if (METRIC[metric]?.unit === "%") return `${(v * 100).toFixed(v > 0 && v < 0.1 ? 2 : 1)}%`;
  return Math.round(v).toLocaleString("ko-KR");
}

// 정해진 순서(축 정의 순) → 숫자 → 문자열. 미분류·기타는 맨 뒤.
function axisOrder(axis: string) {
  const keys = Object.keys(AXIS[axis]?.values ?? {});
  return (a: string, b: string) => {
    const rank = (v: string) => (v === OTHER ? 2 : v === NULL ? 3 : 0);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    const ia = keys.indexOf(a), ib = keys.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    const na = Number(a), nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  };
}

export function Chart({ rows, view, onPick }: { rows: Row[]; view: View; onPick: (p: Pick) => void }) {
  const tipRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ title: string; value: string; n: number } | null>(null);
  const { m, x, s } = view;
  const isRate = METRIC[m].unit === "%" && m !== "share";
  const mode = !s ? "single" : view.v === "heat" ? "heat" : isRate ? "grouped" : "stacked";

  const model = useMemo(() => {
    const sVals = [...new Set(rows.map((r) => r.s))].sort(s ? axisOrder(s) : undefined);
    const color = (sv: string) => (sv === OTHER || sv === NULL ? "var(--s-other)" : `var(${SERIES[sVals.filter((v) => v !== OTHER && v !== NULL).indexOf(sv) % 8]})`);
    const byX = new Map<string, { cells: Map<string, Row>; total: number; n: number }>();
    for (const r of rows) {
      const g = byX.get(r.x) ?? { cells: new Map(), total: 0, n: 0 };
      g.cells.set(r.s, r);
      g.total += r.v;
      g.n += r.n;
      byX.set(r.x, g);
    }
    const xVals = [...byX.keys()];
    if (AXIS[x].ordered) xVals.sort(axisOrder(x));
    else {
      const key = (v: string) => (mode === "single" || mode === "stacked" ? byX.get(v)!.total : byX.get(v)!.n);
      xVals.sort((a, b) => (a === NULL || a === OTHER ? 1 : b === NULL || b === OTHER ? -1 : key(b) - key(a)));
    }
    const max = Math.max(1e-9, ...(mode === "stacked" ? xVals.map((v) => byX.get(v)!.total) : rows.map((r) => r.v)));
    return { sVals, color, byX, xVals, max };
  }, [rows, x, s, mode]);

  if (!rows.length) {
    return <p className="py-20 text-center text-sm text-ink-3">조건에 맞는 데이터가 없습니다. 필터를 줄여 보세요.</p>;
  }

  const { sVals, color, byX, xVals, max } = model;
  const pick = (xv: string, sv: string | null) => onPick({ xv, sv, shownX: xVals, shownS: sVals });
  const hover = (r: Row, sv: string | null) => ({
    onMouseEnter: () => setTip({ title: [valueLabel(x, r.x), sv ? valueLabel(s, sv) : null].filter(Boolean).join(" · "), value: fmt(m, r.v), n: r.n }),
    onMouseLeave: () => setTip(null),
  });
  const move = (e: React.MouseEvent) => {
    if (tipRef.current) tipRef.current.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 14}px)`;
  };

  return (
    <div onMouseMove={move} className="relative">
      {s && (
        <ul className="mb-5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-2">
          {mode === "heat" ? (
            <li className="flex items-center gap-2">
              낮음
              <span className="h-2 w-24 rounded-sm" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--accent) 6%, var(--surface)), var(--accent))" }} />
              높음
              <span className="ml-3 text-ink-3">열: {AXIS[s].label}</span>
            </li>
          ) : (
            sVals.map((sv) => (
              <li key={sv} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px]" style={{ background: color(sv) }} />
                {valueLabel(s, sv)}
              </li>
            ))
          )}
        </ul>
      )}

      {mode === "heat" ? (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-[2px] text-sm">
            <thead>
              <tr>
                <th />
                {sVals.map((sv) => (
                  <th key={sv} className="px-2 pb-2 text-left text-xs font-medium text-ink-2">{valueLabel(s, sv)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {xVals.map((xv) => (
                <tr key={xv}>
                  <th className="max-w-48 truncate pr-4 text-left text-[13px] font-normal text-ink-2">{valueLabel(x, xv)}</th>
                  {sVals.map((sv) => {
                    const r = byX.get(xv)!.cells.get(sv);
                    if (!r) return <td key={sv} className="h-11 rounded bg-surface-2" />;
                    const pct = Math.round(8 + 92 * (r.v / max));
                    return (
                      <td key={sv} className="h-11 min-w-20 p-0">
                        <button
                          {...hover(r, sv)}
                          onClick={() => pick(xv, sv)}
                          className="size-full rounded px-2.5 text-left tabular-nums transition hover:ring-2 hover:ring-ink/40 active:scale-[0.98]"
                          style={{
                            background: `color-mix(in oklab, var(--accent) ${pct}%, var(--surface))`,
                            color: pct > 55 ? "#fcfcfb" : "var(--ink)",
                            opacity: r.n < LOW_N ? 0.45 : 1,
                          }}
                        >
                          {fmt(m, r.v)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-1">
          {xVals.map((xv, i) => {
            const g = byX.get(xv)!;
            const cells = sVals.map((sv) => g.cells.get(sv)).filter(Boolean) as Row[];
            return (
              <li key={xv} className="grid grid-cols-1 items-center gap-x-4 gap-y-1 md:grid-cols-[200px_1fr_110px]">
                <span className="truncate text-[13px] text-ink-2" title={valueLabel(x, xv)}>{valueLabel(x, xv)}</span>
                {mode === "single" ? (
                  <button {...hover(cells[0], null)} onClick={() => pick(xv, null)} className="group flex h-7 w-full items-center text-left">
                    <span
                      className="bar-in block h-4 rounded-r-[4px] bg-accent transition-[filter] group-hover:brightness-110"
                      style={{ width: `${Math.max(0.4, (cells[0].v / max) * 100)}%`, opacity: cells[0].n < LOW_N ? 0.45 : 1, animationDelay: `${i * 18}ms` }}
                    />
                  </button>
                ) : mode === "stacked" ? (
                  <div className="bar-in flex h-7 items-center" style={{ animationDelay: `${i * 18}ms` }}>
                    <div className="flex h-4 overflow-hidden rounded-r-[4px]" style={{ width: `${(g.total / (m === "share" ? 1 : max)) * 100}%` }}>
                      {cells.map((r) => (
                        <button
                          key={r.s}
                          {...hover(r, r.s)}
                          onClick={() => pick(xv, r.s)}
                          className="h-full border-r-2 border-surface last:border-r-0 transition-[filter] hover:brightness-110"
                          style={{ width: `${(r.v / g.total) * 100}%`, background: color(r.s) }}
                          aria-label={`${valueLabel(x, xv)} ${valueLabel(s, r.s)} ${fmt(m, r.v)}`}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-[2px] py-1">
                    {cells.map((r) => (
                      <button key={r.s} {...hover(r, r.s)} onClick={() => pick(xv, r.s)} className="group flex h-2.5 w-full items-center">
                        <span
                          className="bar-in block h-full rounded-r-[3px] transition-[filter] group-hover:brightness-110"
                          style={{ width: `${Math.max(0.4, (r.v / max) * 100)}%`, background: color(r.s), opacity: r.n < LOW_N ? 0.45 : 1 }}
                        />
                      </button>
                    ))}
                  </div>
                )}
                <span className="text-right text-[13px] tabular-nums text-ink md:text-left">
                  {mode === "single" ? fmt(m, cells[0].v) : mode === "stacked" && m !== "share" ? fmt(m, g.total) : ""}
                  {mode !== "grouped" && m !== "share" && (
                    <span className="ml-1.5 text-xs text-ink-3">n={(mode === "single" ? cells[0].n : g.n).toLocaleString("ko-KR")}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div
        ref={tipRef}
        className={`pointer-events-none fixed left-0 top-0 z-50 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-[0_8px_24px_rgb(20_20_15/0.12)] transition-opacity ${tip ? "opacity-100" : "opacity-0"}`}
      >
        {tip && (
          <>
            <div className="text-ink-2">{tip.title}</div>
            <div className="mt-0.5 text-base font-semibold tabular-nums text-ink">{tip.value}</div>
            <div className="text-ink-3">
              답변 {tip.n.toLocaleString("ko-KR")}건{tip.n < LOW_N ? " · 표본 적음" : ""} · 눌러서 답변 보기
            </div>
          </>
        )}
      </div>
    </div>
  );
}
