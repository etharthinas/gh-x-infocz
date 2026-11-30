"use client";
import { Funnel, Plus, X } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { VISIBLE_AXES, AXIS, NULL, valueLabel, type Filters } from "@/lib/axes";

const GROUPS = [...new Set(VISIBLE_AXES.map((a) => a.group))];

function useValues(axis: string | null) {
  const [fetched, setFetched] = useState<Record<string, string[]>>({});
  const fixed = axis ? AXIS[axis].values : undefined;
  useEffect(() => {
    if (!axis || AXIS[axis].values) return;
    fetch(`/api/values?axis=${axis}`).then((r) => r.json())
      .then((rows: { v: string }[]) => setFetched((f) => ({ ...f, [axis]: rows.map((r) => r.v) })));
  }, [axis]);
  if (!axis) return [];
  return fixed ? [...Object.keys(fixed), NULL] : fetched[axis] ?? [];
}

export function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const [open, setOpen] = useState(false);
  const [axis, setAxis] = useState<string | null>(null);
  const vals = useValues(axis);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const toggle = (k: string, v: string) => {
    const cur = filters[k] ?? [];
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    const f = { ...filters, [k]: next };
    if (!next.length) delete f[k];
    onChange(f);
  };
  const remove = (k: string) => {
    const f = { ...filters };
    delete f[k];
    onChange(f);
  };

  const active = Object.entries(filters);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Funnel size={15} className="text-ink-3" />
      {active.map(([k, v]) => {
        const neg = k.startsWith("!");
        const key = k.replace(/^!/, "");
        return (
          <span key={k} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pl-3 pr-1.5 text-xs">
            <span className="text-ink-3">{AXIS[key]?.label}{neg ? " 제외" : ""}</span>
            <span className="max-w-64 truncate text-ink">{v.map((x) => valueLabel(key, x)).join(", ")}</span>
            <button onClick={() => remove(k)} className="rounded-full p-0.5 text-ink-3 hover:bg-line hover:text-ink" aria-label="필터 지우기">
              <X size={12} />
            </button>
          </span>
        );
      })}
      <div className="relative" ref={ref}>
        <button
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-3 py-1 text-xs text-ink-2 hover:border-ink-3 hover:text-ink"
        >
          <Plus size={12} /> 필터
        </button>
        {open && (
          <div className="fade-in absolute left-0 top-9 z-30 flex h-80 w-[min(520px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-[0_16px_40px_rgb(20_20_15/0.14)]">
            <div className="w-44 shrink-0 overflow-y-auto border-r border-line py-2">
              {GROUPS.map((g) => (
                <div key={g} className="mb-2">
                  <p className="px-3 py-1 text-[11px] text-ink-3">{g}</p>
                  {VISIBLE_AXES.filter((a) => a.group === g).map((a) => (
                    <button
                      key={a.key}
                      onClick={() => setAxis(a.key)}
                      className={`block w-full px-3 py-1.5 text-left text-[13px] ${axis === a.key ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-surface-2"}`}
                    >
                      {a.label}
                      {filters[a.key] ? <span className="ml-1 text-accent">·{filters[a.key].length}</span> : null}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {!axis ? (
                <p className="p-4 text-sm text-ink-3">왼쪽에서 축을 고르세요.</p>
              ) : (
                vals.map((v) => (
                  <label key={v} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] hover:bg-surface-2">
                    <input type="checkbox" checked={filters[axis]?.includes(v) ?? false} onChange={() => toggle(axis, v)} className="accent-[var(--accent)]" />
                    <span className="truncate">{valueLabel(axis, v)}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        )}
      </div>
      {active.length > 0 && (
        <button onClick={() => onChange({})} className="text-xs text-ink-3 hover:text-ink">모두 지우기</button>
      )}
    </div>
  );
}
