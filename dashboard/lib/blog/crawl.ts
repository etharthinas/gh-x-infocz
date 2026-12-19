// blog.infocz.ai(inblog) 글 수집용 파서. server-only가 아니라 시험할 수 있게 따로 둔다
import { unxml } from "./rss.ts";

export const SITE = "https://blog.infocz.ai";

// 사이트맵의 글 주소. 홈·/category/…·/author/…처럼 경로가 한 단계가 아닌 주소는 글이 아니다
export function postUrls(sitemap: string) {
  return [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(([, u]) => unxml(u))
    .filter((u) => /^https:\/\/blog\.infocz\.ai\/[^/?#]+$/.test(u))
    .map((u) => { try { return decodeURI(u); } catch { return u; } });
}

// JSON-LD(BlogPosting): RSS에 없는 글의 제목·요약·날짜를 채울 때 쓴다
export function jsonLd(html: string) {
  for (const [, raw] of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(raw);
      if (j?.["@type"] === "BlogPosting")
        return { title: String(j.headline ?? "").trim(), summary: j.description ?? null, image: j.image?.url ?? null, published_at: j.datePublished ?? null };
    } catch { /* 다음 스크립트 */ }
  }
  return null;
}

// 본문: div.tiptap 하나(안의 div 중첩까지)를 마크다운으로. 없으면 null (화면 구조가 바뀐 것)
export function extractBody(html: string) {
  const open = html.match(/<div[^>]*class="[^"]*\btiptap\b[^"]*"[^>]*>/);
  if (open?.index == null) return null;
  const start = open.index + open[0].length;
  let depth = 1, end = -1;
  for (const m of html.slice(start).matchAll(/<(\/?)div\b[^>]*>/g)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) { end = start + m.index; break; }
  }
  if (end < 0) return null;
  const md = toMarkdown(html.slice(start, end));
  return md || null;
}

const text = (s: string) => unxml(s.replace(/<[^>]+>/g, "")).replace(/&nbsp;| /g, " ").replace(/\s+/g, " ").trim();

function toMarkdown(h: string) {
  return unxml(
    h.replace(/<(script|style|figure)\b[\s\S]*?<\/\1>/g, "")
      .replace(/<\/p>\s*<\/li>/g, "") // <li><p>…</p></li>가 빈 줄을 남기지 않게
      .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, t) => (text(t) ? `[${text(t)}](${unxml(href)})` : ""))
      .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/g, (_, n, t) => `\n\n${"#".repeat(Math.max(2, Number(n)))} ${text(t)}\n\n`)
      .replace(/<li\b[^>]*>/g, "\n- ")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<\/(p|ul|ol|blockquote|div|table|tr)>/g, "\n\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/&nbsp;| /g, " ")
    .split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// 동시에 n개씩 (사이트에 부담을 주지 않게)
export async function mapLimit<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await f(items[k]); }
  }));
  return out;
}

// 본문 → 임베딩할 조각. 소제목에서 끊고, 길면 문단 경계에서 끊는다. 조각만 봐도 무슨 글인지 알게 앞에 글 제목을 붙인다
export function chunks(title: string, md: string, max = 1200) {
  const out: string[] = [];
  let cur = "";
  for (const b of md.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean)) {
    if (cur && (b.startsWith("#") || cur.length + b.length > max)) { out.push(cur); cur = ""; }
    cur += (cur ? "\n\n" : "") + b;
  }
  if (cur) out.push(cur);
  return out.map((c) => `# ${title}\n\n${c}`);
}
