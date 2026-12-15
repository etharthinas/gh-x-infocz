"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { valueLabel, type Filters } from "@/lib/axes";
import { ENGINE_COLOR, ENGINES, readScope, scopeQuery, type Scope } from "@/lib/scope";
import { FilterBar } from "./FilterBar";

const day = (offset: number) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
const PRESETS = [
  { label: "전체", from: "", to: "" },
  { label: "최근 7일", days: 7 },
  { label: "최근 30일", days: 30 },
  { label: "최근 90일", days: 90 },
];

export function useScope() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const scope = readScope(new URLSearchParams(params.toString()));
  const set = (patch: Partial<Scope>) => router.replace(`${pathname}?${scopeQuery({ ...scope, ...patch })}`, { scroll: false });
  return { scope, set };
}

// engines=false: 엔진이 하나뿐인 화면(매일 측정)에서는 엔진 버튼을 숨긴다
export function ScopeBar({ scope, set, engines: showEngines = true }: { scope: Scope; set: (p: Partial<Scope>) => void; engines?: boolean }) {
  const engines = scope.f.engine ?? [];
  const toggle = (e: string) => {
    const next = engines.includes(e) ? engines.filter((x) => x !== e) : [...engines, e];
    const f: Filters = { ...scope.f, engine: next };
    if (!next.length) delete f.engine;
    set({ f });
  };
  const preset = PRESETS.find((p) => ("days" in p ? scope.from === day(p.days! - 1) && scope.to === day(0) : !scope.from && !scope.to));
  const rest = Object.fromEntries(Object.entries(scope.f).filter(([k]) => k !== "engine"));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {showEngines && <div className="flex flex-wrap gap-1.5">
          {ENGINES.map((e) => {
            const on = engines.includes(e);
            return (
              <button
                key={e}
                onClick={() => toggle(e)}
                aria-pressed={on}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] transition-colors ${
                  on ? "bg-ink text-canvas" : engines.length ? "bg-surface-2 text-ink-3 hover:text-ink" : "bg-surface-2 text-ink-2 hover:text-ink"
                }`}
              >
                <span className="size-2 rounded-full" style={{ background: ENGINE_COLOR[e], opacity: on || !engines.length ? 1 : 0.35 }} />
                {valueLabel("engine", e)}
              </button>
            );
          })}
        </div>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="seg">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={preset === p}
                onClick={() => set("days" in p ? { from: day(p.days! - 1), to: day(0) } : { from: "", to: "" })}
              >
                {p.label}
              </button>
            ))}
          </div>
          <label className="field flex items-center gap-1 text-ink-2">
            <input type="date" aria-label="시작일" value={scope.from} onChange={(e) => set({ from: e.target.value })} className="bg-transparent tabular-nums" />
            <span className="text-ink-3">~</span>
            <input type="date" aria-label="종료일" value={scope.to} onChange={(e) => set({ to: e.target.value })} className="bg-transparent tabular-nums" />
          </label>
        </div>
      </div>
      <FilterBar filters={rest} onChange={(f) => set({ f: engines.length ? { ...f, engine: engines } : f })} />
    </div>
  );
}
