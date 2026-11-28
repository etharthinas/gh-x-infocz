import { Marked } from "marked";

// LLM 출력은 웹 검색 결과를 거치므로 원시 HTML을 그대로 렌더하지 않는다
const marked = new Marked({
  gfm: true,
  walkTokens(t) {
    if (t.type !== "link" && t.type !== "image") return;
    const href = t.href.replace(/[\u0000-\u0020]/g, "");
    // http(s)/mailto/상대·앵커 URL만 허용
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^(https?|mailto):/i.test(href)) t.href = "#";
  },
  renderer: {
    html({ text }) {
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  },
});

export function renderMd(md: string): string {
  return marked.parse(md, { async: false }) as string;
}
