// blog.infocz.ai RSS 파서 (server-only가 아니라 시험할 수 있게 따로 둔다)
export const unxml = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&(#39|apos);/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&").trim();
const tag = (item: string, name: string) => {
  const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? unxml(m[1]) : null;
};

export function parseRss(xml: string) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => ({
    url: tag(it, "link") ?? "",
    title: tag(it, "title") ?? "",
    summary: tag(it, "description"),
    category: tag(it, "category"),
    image: it.match(/<enclosure[^>]*url="([^"]+)"/)?.[1]?.replace(/&amp;/g, "&") ?? null,
    published_at: tag(it, "pubDate"),
  })).filter((p) => p.url.startsWith("https://") && p.title);
}
