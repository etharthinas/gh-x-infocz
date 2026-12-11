"use client";
import { CalendarCheck, ChartLineUp, Compass, Lightbulb, ListMagnifyingGlass, PencilLine } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "개요", icon: ChartLineUp },
  { href: "/daily", label: "매일 측정", icon: CalendarCheck },
  { href: "/prompts", label: "프롬프트", icon: ListMagnifyingGlass },
  { href: "/explore", label: "탐색", icon: Compass },
  { href: "/insights", label: "콘텐츠 제안", icon: Lightbulb },
  { href: "/blog", label: "블로그", icon: PencilLine },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 md:flex-col">
      {LINKS.map(({ href, label, icon: Icon }) => {
        const on = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] transition ${on ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgb(20_20_15/0.06)] ring-1 ring-line" : "text-ink-2 hover:bg-surface hover:text-ink"}`}
          >
            <Icon size={17} weight={on ? "fill" : "regular"} className={on ? "text-accent" : ""} />
            <span className="hidden sm:inline">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
