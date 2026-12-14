// 사이드바 메뉴 4개와 그 안의 탭. 같은 데이터를 다른 각도로 보는 화면은 한 메뉴의 탭으로 묶는다.
export type Tab = { href: string; label: string };
export type SectionKey = "status" | "insights" | "blog" | "analysis";
export type Section = { key: SectionKey; href: string; label: string; tabs: Tab[] };

export const SECTIONS: Section[] = [
  // 매일 측정(Claude)이 지금 상태, 10월 측정(5개 엔진)은 한 번 돈 기준점
  { key: "status", href: "/", label: "현황", tabs: [{ href: "/", label: "매일 측정" }, { href: "/baseline", label: "10월 측정" }] },
  { key: "insights", href: "/insights", label: "기회 찾기", tabs: [] },
  { key: "blog", href: "/blog", label: "글 작업", tabs: [{ href: "/blog", label: "글" }, { href: "/blog/posts", label: "발행된 글" }, { href: "/blog/guide", label: "작성 가이드" }, { href: "/blog/facts", label: "팩트 시트" }] },
  { key: "analysis", href: "/prompts", label: "분석", tabs: [{ href: "/prompts", label: "질문별" }, { href: "/entities", label: "업체" }, { href: "/domains", label: "출처" }, { href: "/explore", label: "항목별" }] },
];

const owns = (s: Section, path: string) =>
  [s.href, ...s.tabs.map((t) => t.href)].some((h) => (h === "/" ? path === "/" || path === "/baseline" : path === h || path.startsWith(h + "/")));

export const sectionOf = (path: string) => SECTIONS.find((s) => s.key !== "status" && owns(s, path)) ?? SECTIONS.find((s) => owns(s, path));

// 가장 길게 맞는 탭 하나만 켠다 (/blog/guide가 /blog까지 켜지 않게)
export const activeTab = (tabs: Tab[], path: string) =>
  tabs.filter((t) => (t.href === "/" ? path === "/" : path === t.href || path.startsWith(t.href + "/"))).sort((a, b) => b.href.length - a.href.length)[0]?.href;
