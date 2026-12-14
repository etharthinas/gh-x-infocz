import type { ReactNode } from "react";

// 모든 화면이 같이 쓰는 틀. 상자 없이 머리선과 여백으로 나눈다 (변화 추적 화면의 모양을 기준으로 통일)

// 큰 숫자 한 줄. 칸 사이는 머리선, 바깥 상자는 없다
export function StatRow({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 }) {
  return (
    <div className={`grid grid-cols-2 gap-y-6 border-b border-line pb-5 pt-1 md:divide-x md:divide-line ${cols === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
      {children}
    </div>
  );
}

export function Stat({ label, value, children }: { label: ReactNode; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 pr-4 md:px-6 md:first:pl-0">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className="mt-1.5 text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink">{value ?? <span className="skeleton inline-block h-7 w-20 rounded" />}</p>
      {children && <div className="mt-2 flex min-h-5 flex-wrap gap-x-3 gap-y-1 text-[12px] leading-5 text-ink-3">{children}</div>}
    </div>
  );
}

export function Section({ title, aside, children, className = "" }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 ${className}`}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="h-section">{title}</h2>
        {aside && <div className="flex flex-wrap items-center gap-3 text-[13px] text-ink-3">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}
