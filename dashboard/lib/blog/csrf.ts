// 브라우저가 캐시된 Basic 인증을 교차 사이트 폼 POST에 붙이므로, 변경 요청은 same-origin만 허용한다.
// sec-fetch-site가 없으면(curl 등 비브라우저) 통과.
export function crossSiteWrite(method: string, secFetchSite: string | null): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) return false;
  return secFetchSite !== null && secFetchSite !== "same-origin";
}
