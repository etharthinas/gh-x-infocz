"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CountUp } from "./CountUp";
import { LiveNumber } from "./LiveNumber";

// 모든 화면이 같이 쓰는 틀. 상자 없이 머리선과 여백으로 나눈다 (변화 추적 화면의 모양을 기준으로 통일)

// 큰 숫자 한 줄. 칸 사이는 머리선, 바깥 상자는 없다
export function StatRow({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 }) {
  return (
    <div className={`grid grid-cols-2 gap-y-6 border-b border-line pb-5 pt-1 md:divide-x md:divide-line ${cols === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
      {children}
    </div>
  );
}

// accent: 화면의 대표 숫자 하나(인포시즈 언급률)에만 포인트 색
export function Stat({ label, value, children, accent }: { label: ReactNode; value: ReactNode; children?: ReactNode; accent?: boolean }) {
  return (
    <div className="min-w-0 pr-4 md:px-6 md:first:pl-0">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={`mt-1.5 text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${accent ? "text-accent" : "text-ink"}`}>{typeof value === "string" ? <LiveNumber><CountUp text={value} /></LiveNumber> : value ?? <span className="skeleton inline-block h-7 w-20 rounded" />}</p>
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

// 밑줄 탭(버튼): 고른 탭으로 밑줄이 미끄러진다. 개수는 이름 옆에
export function UnderTabs<T extends string>({ value, items, onChange }: { value: T; items: readonly { key: T; label: ReactNode; count?: number }[]; onChange: (v: T) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLButtonElement>(`[data-k="${CSS.escape(value)}"]`);
    if (el) setBar({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, items]);
  return (
    <div ref={box} role="tablist" className="relative flex gap-6 overflow-x-auto border-b border-line">
      {items.map((t) => (
        <button key={t.key} data-k={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={`shrink-0 whitespace-nowrap pb-2.5 text-[14px] transition-colors ${value === t.key ? "font-semibold text-ink" : "text-ink-3 hover:text-ink"}`}>
          {t.label}{t.count != null && <span className="ml-1.5 tabular-nums text-ink-3">{t.count}</span>}
        </button>
      ))}
      {bar && <span aria-hidden className="absolute bottom-0 left-0 h-0.5 bg-accent transition-[transform,width] duration-[360ms] ease-[cubic-bezier(.32,.72,0,1)]" style={{ width: bar.w, transform: `translateX(${bar.x}px)` }} />}
    </div>
  );
}

// 켜고 끄는 스위치. 누르면 바로 저장한다 (저장 버튼 없음)
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative inline-flex h-[18px] w-[30px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-45 ${on ? "bg-accent" : "bg-ink-3/35"}`}>
      <span className={`size-[14px] rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(.32,.72,0,1)] ${on ? "translate-x-[14px]" : "translate-x-[2px]"}`} />
    </button>
  );
}
