// 업체·출처 페이지 주소. 서버·클라이언트 양쪽에서 쓴다
export const entityHref = (name: string) => `/entities/${encodeURIComponent(name)}`;
export const domainHref = (domain: string) => `/domains/${encodeURIComponent(domain)}`;
export const logoSrc = (q: { name?: string; domain?: string }) =>
  q.name ? `/api/logo?n=${encodeURIComponent(q.name)}` : `/api/logo?d=${encodeURIComponent(q.domain ?? "")}`;
