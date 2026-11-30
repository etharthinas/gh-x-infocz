export type Source = { url: string; title: string };
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null;
const str = (v: unknown) => (typeof v === "string" ? v : "");

// 마지막 검색 이후의 text 블록만 최종 답이다. 앞의 것은 "검색해볼게요" 같은 서술.
export function finalText(blocks: unknown[]): string {
  const isTool = (b: unknown) => isRec(b) && (b.type === "server_tool_use" || b.type === "web_search_tool_result");
  const start = blocks.findLastIndex(isTool) + 1;
  return blocks.slice(start).map((b) => (isRec(b) && b.type === "text" ? str(b.text) : "")).join("");
}

// 인용 → 본문 URL 순으로 모은다. 제목은 인용 제목 → 검색 결과 제목 → URL.
export function extractSources(blocks: unknown[], text: string): Source[] {
  const titles = new Map<string, string>();
  const cited: Source[] = [];
  for (const b of blocks) {
    if (!isRec(b)) continue;
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) if (isRec(r) && str(r.url)) titles.set(str(r.url), str(r.title));
    } else if (b.type === "text" && Array.isArray(b.citations)) {
      for (const c of b.citations)
        if (isRec(c) && c.type === "web_search_result_location" && str(c.url)) cited.push({ url: str(c.url), title: str(c.title) });
    }
  }
  const urls = text.match(/https?:\/\/[^\s<>"'\])]+/g)?.map((u) => u.replace(/[.,;:!?)\]>]+$/, "")) ?? [];
  const out = new Map<string, Source>();
  for (const s of [...cited, ...urls.map((url) => ({ url, title: "" }))])
    if (!out.has(s.url)) out.set(s.url, { url: s.url, title: s.title || titles.get(s.url) || s.url });
  return [...out.values()];
}
