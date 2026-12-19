"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { activeTab, sectionOf, type Tab } from "@/lib/sections";

const SLOT = "section-actions";

// 화면 맨 위: 메뉴 이름 + 오른쪽 행동, 그 아래 탭(Toss식 밑줄이 미끄러져 옮겨 간다).
// 루트 레이아웃에 한 번만 두어 화면을 옮겨도 그대로 남는다(그래야 밑줄이 미끄러진다). 화면별 버튼은 <HeaderActions>로 넣는다.
// usePathname은 요청 때만 알 수 있어 Suspense 안에 둔다(빌드 때 미리 그리는 틀을 막지 않게). 버튼 자리는 밖에 둬서 늘 같은 칸이다
export function SectionHeader() {
  return (
    <header className="mb-6">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-xl font-semibold leading-tight text-ink"><Suspense fallback={null}><Title /></Suspense></h1>
        <div id={SLOT} className="flex flex-wrap items-center gap-3" />
      </div>
      <Suspense fallback={null}><Tabs /></Suspense>
    </header>
  );
}

function Title() {
  return <>{sectionOf(usePathname())?.label}</>;
}

function Tabs() {
  const path = usePathname();
  const section = sectionOf(path);
  return section && section.tabs.length > 0 ? <TabBar tabs={section.tabs} path={path} /> : null;
}

function TabBar({ tabs, path }: { tabs: Tab[]; path: string }) {
  // 누른 탭은 누른 그 주소에서만 앞선다: 이동이 끝나면 실제 주소의 탭을 따른다
  const [picked, setPicked] = useState<{ at: string; href: string } | null>(null);
  const on = (picked?.at === path ? picked.href : null) ?? activeTab(tabs, path);
  const refs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const el = on ? refs.current[on] : null;
    if (el) setBar({ x: el.offsetLeft, w: el.offsetWidth });
  }, [on]);

  return (
    <nav className="relative mt-4 flex gap-6 border-b border-line text-[14px]" aria-label="탭">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          ref={(el) => { refs.current[t.href] = el; }}
          onClick={() => setPicked({ at: path, href: t.href })}
          aria-current={t.href === on ? "page" : undefined}
          className={`-mb-px pb-2.5 transition-colors ${t.href === on ? "font-semibold text-ink" : "text-ink-3 hover:text-ink"}`}
        >
          {t.label}
        </Link>
      ))}
      {bar && (
        <span
          aria-hidden
          className="absolute -bottom-px left-0 h-[2px] rounded-full bg-accent transition-[transform,width] duration-[360ms] ease-[cubic-bezier(.32,.72,0,1)]"
          style={{ width: bar.w, transform: `translateX(${bar.x}px)` }}
        />
      )}
    </nav>
  );
}

const noop = () => () => {};
// 화면이 제목 줄 오른쪽에 버튼을 넣는다 (서버 렌더에서는 비워 두고, 화면에 붙은 뒤에 넣는다)
export function HeaderActions({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const slot = mounted ? document.getElementById(SLOT) : null;
  return slot ? createPortal(children, slot) : null;
}
