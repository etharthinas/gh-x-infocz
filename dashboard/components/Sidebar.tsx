"use client";
import { ChartLineUp, GearSix, ListMagnifyingGlass, PencilLine, SidebarSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FOOTER, SECTIONS, sectionOf, type SectionKey } from "@/lib/sections";
import { InfoczLogo, InfoczMark } from "./InfoczLogo";
import { ThemeToggle } from "./ThemeToggle";

const ICON: Record<SectionKey, typeof ChartLineUp> = { status: ChartLineUp, blog: PencilLine, analysis: ListMagnifyingGlass, settings: GearSix };

// 접힘 상태는 <html data-sidebar>에 둔다. 첫 페인트 전 스크립트(layout)가 같은 값을 미리 넣어 깜빡이지 않는다
function setCollapsed(next: boolean) {
  document.documentElement.dataset.sidebar = next ? "collapsed" : "open";
  try { localStorage.setItem("sidebar", next ? "collapsed" : "open"); } catch {}
}
const toggle = () => setCollapsed(document.documentElement.dataset.sidebar !== "collapsed");

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export function Sidebar() {
  const [shortcut, setShortcut] = useState("Ctrl+S");
  // ⌘S(맥) / Ctrl+S: 글을 쓰는 중이 아니면 사이드바를 접고 편다
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘S"); // eslint-disable-line react-hooks/set-state-in-effect
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <aside className="sb sticky top-0 z-20 flex items-center gap-4 border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur md:h-[100dvh] md:w-56 md:shrink-0 md:flex-col md:items-stretch md:gap-6 md:overflow-hidden md:border-b-0 md:border-r md:px-3 md:py-5">
      <div className="flex h-8 shrink-0 items-center md:px-1">
        <Link href="/" aria-label="INFOCZ GEO 현황" className="sb-word flex items-center gap-2 px-2 text-ink">
          <InfoczLogo className="h-[13px] w-auto" />
          <span className="text-[13px] font-medium tracking-[0.08em] text-ink-3">GEO</span>
        </Link>
        {/* 접힌 상태: 마크만 남고, 올리면 펼치기 아이콘으로 바뀐다 (macOS 사이드바 방식) */}
        <button onClick={toggle} title={`사이드바 펼치기 (${shortcut})`} aria-label="사이드바 펼치기"
          className="sb-mark group relative hidden size-8 place-items-center rounded-lg text-ink hover:bg-nav-on">
          <InfoczMark className="size-[18px] group-hover:opacity-0" />
          <SidebarSimple size={18} className="absolute opacity-0 group-hover:opacity-100" />
        </button>
        <button onClick={toggle} title={`사이드바 접기 (${shortcut})`} aria-label="사이드바 접기"
          className="sb-label ml-auto hidden size-8 place-items-center rounded-lg text-ink-3 hover:bg-nav-on hover:text-ink md:grid">
          <SidebarSimple size={18} />
        </button>
      </div>

      {/* usePathname은 요청 때만 알 수 있어 Suspense 안에 둔다. 그 전에는 선택 표시 없이 같은 목록을 그린다 */}
      <Suspense fallback={<NavList path="" />}><CurrentNav /></Suspense>
      <div className="flex gap-1 md:mt-auto md:flex-col">
        <Suspense fallback={<FooterLink path="" />}><CurrentFooter /></Suspense>
        <ThemeToggle />
      </div>
    </aside>
  );
}

function CurrentNav() {
  return <NavList path={usePathname()} />;
}

function CurrentFooter() {
  return <FooterLink path={usePathname()} />;
}

// 설정(작성 가이드·팩트 시트): 아래에 고정. 켜졌을 때 배경만 칠한다
function FooterLink({ path }: { path: string }) {
  const isOn = !!path && sectionOf(path)?.key === FOOTER.key;
  const Icon = ICON[FOOTER.key];
  return (
    <Link href={FOOTER.href} title={FOOTER.label} aria-current={isOn ? "page" : undefined}
      className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] transition-colors ${isOn ? "bg-nav-on font-semibold text-ink" : "text-ink-2 hover:bg-nav-on/60 hover:text-ink"}`}>
      <Icon size={17} weight={isOn ? "fill" : "regular"} className={`shrink-0 ${isOn ? "text-accent" : ""}`} />
      <span className="sb-label hidden sm:inline">{FOOTER.label}</span>
    </Link>
  );
}

function NavList({ path }: { path: string }) {
  const [picked, setPicked] = useState<{ at: string; key: string } | null>(null);
  const on = (picked?.at === path ? picked.key : null) ?? (path ? sectionOf(path)?.key : undefined);
  const list = useRef<HTMLElement>(null);
  const [mark, setMark] = useState<{ y: number; h: number } | null>(null);

  // 선택 표시는 누르는 즉시 다음 줄로 미끄러진다
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(`[data-key="${on}"]`);
    setMark(el ? { y: el.offsetTop, h: el.offsetHeight } : null); // 설정 화면이면 위 목록에는 표시가 없다
  }, [on]);

  return (
    <nav ref={list} className="relative flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
      {mark && (
        <span aria-hidden className="absolute inset-x-0 top-0 hidden rounded-lg bg-nav-on transition-transform duration-[360ms] ease-[cubic-bezier(.32,.72,0,1)] md:block"
          style={{ height: mark.h, transform: `translateY(${mark.y}px)` }} />
      )}
      {SECTIONS.map((s) => {
        const Icon = ICON[s.key], isOn = s.key === on;
        return (
          <Link
            key={s.key}
            data-key={s.key}
            href={s.href}
            onClick={() => setPicked({ at: path, key: s.key })}
            title={s.label}
            aria-current={isOn ? "page" : undefined}
            className={`relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] text-ink transition-colors ${isOn ? "font-semibold max-md:bg-nav-on" : "hover:bg-nav-on/60"}`}
          >
            <Icon size={17} weight={isOn ? "fill" : "regular"} className={`shrink-0 ${isOn ? "text-accent" : ""}`} />
            <span className="sb-label hidden sm:inline">{s.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
