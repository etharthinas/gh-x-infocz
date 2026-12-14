import type { ReactNode } from "react";

// 화면 맨 위 제목 줄. GH admin의 PageHeader와 같은 모양 (eyebrow · 제목 · 한 줄 설명 · 오른쪽 행동)
export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-semibold text-ink-2">{eyebrow}</div>}
        <h1 className="text-xl font-semibold leading-tight text-ink">{title}</h1>
        {subtitle && <div className="mt-1 text-sm leading-normal text-ink-2">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
