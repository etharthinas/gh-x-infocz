// 사이드바 메뉴와 그 안의 탭. 같은 데이터를 다른 각도로 보는 화면은 한 메뉴의 탭으로 묶는다.
// 매주 하는 일(현황 → 글 작업 → 분석)이 위에, 가끔 고치는 기준(작성 가이드, 팩트 시트, 측정 질문, 경쟁사)은 아래 "설정"에 둔다
export type Tab = { href: string; label: string };
export type SectionKey = "status" | "blog" | "analysis" | "settings";
export type Section = { key: SectionKey; href: string; label: string; tabs: Tab[] };

export const SECTIONS: Section[] = [
  // 매일 측정(Claude)이 지금 상태, 기회 찾기는 베이스라인 측정의 질문군별 빈 곳, 베이스라인 측정(10월, 5개 엔진)은 한 번 돈 기준점
  { key: "status", href: "/", label: "현황", tabs: [{ href: "/", label: "매일 측정" }, { href: "/insights", label: "기회 찾기" }, { href: "/baseline", label: "베이스라인 측정" }] },
  { key: "blog", href: "/blog", label: "글 작업", tabs: [{ href: "/blog", label: "글" }, { href: "/blog/posts", label: "발행된 글" }] },
  { key: "analysis", href: "/prompts", label: "분석", tabs: [{ href: "/prompts", label: "질문별" }, { href: "/entities", label: "업체" }, { href: "/domains", label: "출처" }, { href: "/explore", label: "항목별" }] },
];

// 사이드바 아래에 고정
export const FOOTER: Section = { key: "settings", href: "/blog/guide", label: "설정", tabs: [{ href: "/blog/guide", label: "작성 가이드" }, { href: "/blog/facts", label: "팩트 시트" }, { href: "/queries", label: "측정 질문" }, { href: "/competitors", label: "경쟁사" }, { href: "/metrics", label: "지표 설명" }] };

const hit = (h: string, path: string) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/"));

// 가장 길게 맞는 주소의 메뉴 (/blog/guide는 글 작업이 아니라 설정)
export const sectionOf = (path: string) => {
  let best: Section | undefined, len = -1;
  for (const s of [...SECTIONS, FOOTER]) for (const h of [s.href, ...s.tabs.map((t) => t.href)]) {
    if (hit(h, path) && h.length > len) { best = s; len = h.length; }
  }
  return best;
};

// 가장 길게 맞는 탭 하나만 켠다 (/blog/posts가 /blog까지 켜지 않게)
export const activeTab = (tabs: Tab[], path: string) =>
  tabs.filter((t) => hit(t.href, path)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
