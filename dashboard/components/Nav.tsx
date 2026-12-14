"use client";
import { BookOpen, CalendarCheck, ChartLineUp, Compass, Lightbulb, ListMagnifyingGlass, PencilLine } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// 작업 순서: 지금 어디에 있나 → 무엇을 쓸까 → 쓰기 → 효과가 있나. 그 아래는 근거를 파고드는 도구.
const GROUPS = [
  {
    label: "작업 흐름",
    links: [
      { href: "/", label: "현황", step: 1, icon: ChartLineUp },
      { href: "/insights", label: "기회 찾기", step: 2, icon: Lightbulb },
      { href: "/blog", label: "글 작업", step: 3, icon: PencilLine },
      { href: "/daily", label: "변화 추적", step: 4, icon: CalendarCheck },
    ],
  },
  {
    label: "분석 도구",
    links: [
      { href: "/prompts", label: "질문별 결과", icon: ListMagnifyingGlass },
      { href: "/explore", label: "탐색", icon: Compass },
      { href: "/blog/guide", label: "작성 가이드", icon: BookOpen },
    ],
  },
] as const;

const ALL: string[] = GROUPS.flatMap((g) => g.links.map((l) => l.href));

// 가장 길게 맞는 경로 하나만 켠다 (/blog/guide가 /blog까지 켜지 않게)
function active(path: string) {
  return ALL.filter((h) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];
}

export function Nav() {
  const on = active(usePathname());
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col md:gap-5 md:overflow-visible">
      {GROUPS.map((g) => (
        <div key={g.label} className="flex gap-1 md:flex-col">
          <p className="hidden px-3 pb-1 text-xs font-medium text-ink-3 md:block">{g.label}</p>
          {g.links.map((l) => {
            const Icon = l.icon, isOn = l.href === on;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] transition ${isOn ? "bg-nav-on font-semibold text-ink" : "text-ink hover:bg-nav-on"}`}
              >
                <Icon size={17} weight={isOn ? "fill" : "regular"} />
                <span className="hidden sm:inline">{l.label}</span>
                {"step" in l && <span className="ml-auto hidden text-[11px] tabular-nums text-ink-3 md:inline">{l.step}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
