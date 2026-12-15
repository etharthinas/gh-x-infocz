// 블로그 글끼리의 링크. 서버(점검·프롬프트)와 화면(편집기)이 같이 쓴다
import type { Digest } from "./types";

export type Post = { url: string; title: string; summary: string | null; category: string | null; lang: "ko" | "en"; source: "site" | "ours"; digest?: Digest | null };

export const SITE_HOST = "blog.infocz.ai";

// 비교용 주소: 프로토콜·www·끝 슬래시·쿼리·해시를 뗀다
export function normUrl(u: string) {
  try {
    const x = new URL(u.trim());
    return (x.host.replace(/^www\./, "").toLowerCase() + decodeURI(x.pathname).replace(/\/+$/, "")).normalize("NFC");
  } catch {
    return u.trim().toLowerCase();
  }
}

// 본문(참고 자료 섹션 앞)의 마크다운 링크
export function bodyLinks(md: string) {
  const body = md.split(/\n##\s*(참고 자료|References|Sources)\s*\n/)[0];
  return [...body.matchAll(/(?<!!)\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ text: m[1], url: m[2] }));
}

// 내부 링크 점검: 우리 블로그로 가는 링크는 실제로 있는 글이어야 한다.
// library가 없으면(옛 화면) 점검하지 않는다
export function internalLinks(md: string, library: string[]) {
  const known = new Set(library.map(normUrl));
  const ours = (u: string) => known.has(normUrl(u)) || normUrl(u).startsWith(SITE_HOST + "/") || normUrl(u) === SITE_HOST;
  const links = bodyLinks(md).filter((l) => ours(l.url));
  return { ok: links.filter((l) => known.has(normUrl(l.url))), broken: links.filter((l) => !known.has(normUrl(l.url))) };
}

// 마크다운 첫 H1과 첫 문단 (발행할 때 목록에 넣을 제목·요약)
export function titleAndSummary(md: string) {
  const fm = md.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/);
  const body = fm ? md.slice(fm[0].length) : md;
  const fmTitle = fm?.[1].match(/^title:\s*["']?(.*?)["']?\s*$/m)?.[1] ?? "";
  const title = body.match(/^#\s+(.+)$/m)?.[1].trim() || fmTitle;
  const para = body.split(/\n\s*\n/).map((b) => b.trim()).find((b) => b && !/^(#|\||[-*] |\d+\. |>)/.test(b)) ?? "";
  return { title, summary: para.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").slice(0, 200) };
}
