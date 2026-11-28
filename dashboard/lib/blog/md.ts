import { Marked } from "marked";

// LLM 출력은 웹 검색 결과를 거치므로 원시 HTML을 그대로 렌더하지 않는다
const marked = new Marked({
  gfm: true,
  walkTokens(t) {
    if (t.type !== "link" && t.type !== "image") return;
    // 엄격한 허용 목록: http(s)/mailto/절대경로/앵커/상대경로만. 엔티티로 가린 스킴은 "&"로 시작해 걸러진다
    if (!/^(https?:\/\/|mailto:|\/|#|\.{1,2}\/)/i.test(t.href.trim())) t.href = "#";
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
