// 업체·출처 페이지 주소. 서버·클라이언트 양쪽에서 쓴다
export const entityHref = (name: string) => `/entities/${encodeURIComponent(name)}`;
export const domainHref = (domain: string) => `/domains/${encodeURIComponent(domain)}`;
export const logoSrc = (q: { name?: string; domain?: string }) =>
  q.name ? `/api/logo?n=${encodeURIComponent(q.name)}` : `/api/logo?d=${encodeURIComponent(q.domain ?? "")}`;

// 글 목록을 구간(시장 × 단계)과 탭으로 걸러 연다: /blog?market=&stage=&tab=
export type BlogTab = "proposed" | "writing" | "drafted" | "approved" | "published" | "failed" | "all";
export const blogHref = (q: { market?: string; stage?: string; tab?: BlogTab }) => {
  const p = new URLSearchParams();
  if (q.market) p.set("market", q.market);
  if (q.stage) p.set("stage", q.stage);
  if (q.tab) p.set("tab", q.tab);
  const s = p.toString();
  return s ? `/blog?${s}` : "/blog";
};
// 현황 매일 측정에서 그 구간 칸을 연 채로
export const segmentHref = (market: string, stage: string) => `/?seg=${market}.${stage}#segments`;
