"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DocHead as H } from "@/lib/doc-heads";

const SEL = ".prose-blog h2, .prose-blog h3";

// 긴 문서(작성 가이드·팩트 시트): 읽기 폭 본문 + 오른쪽에 따라오는 목차. 넓은 화면의 빈 오른쪽을 목차로 쓴다
export function DocLayout({ heads, children }: { heads: H[]; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState<string | null>(null);

  // 지금 읽는 구역: 화면 위쪽 3분의 1을 지난 마지막 소제목
  useEffect(() => {
    if (!heads.length) return;
    const onScroll = () => {
      let cur: string | null = heads[0].id;
      body.current?.querySelectorAll(SEL).forEach((el, i) => { if (el.getBoundingClientRect().top < window.innerHeight / 3) cur = String(i); });
      setOn(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [heads]);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,760px)_200px] lg:justify-between xl:grid-cols-[minmax(0,760px)_240px]">
      <div ref={body} className="min-w-0">{children}</div>
      {heads.length > 2 && (
        <nav aria-label="목차" className="hidden lg:block">
          <ol className="sticky top-8 max-h-[calc(100dvh-4rem)] space-y-1 overflow-y-auto border-l border-line text-[13px]">
            {heads.map((h) => (
              <li key={h.id}>
                <a
                  href="#"
                  onClick={(e) => { e.preventDefault(); body.current?.querySelectorAll(SEL)[Number(h.id)]?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  className={`-ml-px block border-l py-1 leading-snug transition-colors ${h.depth === 3 ? "pl-6" : "pl-3"} ${
                    on === h.id ? "border-ink font-medium text-ink" : "border-transparent text-ink-3 hover:text-ink"
                  }`}
                >
                  {h.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  );
}
