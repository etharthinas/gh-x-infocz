import { Marked } from "marked";

// LLM 출력은 웹 검색 결과를 거치므로 원시 HTML을 그대로 렌더하지 않는다
const marked = new Marked({
  gfm: true,
  renderer: {
    html({ text }) {
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  },
});

export function renderMd(md: string): string {
  return marked.parse(md, { async: false }) as string;
}
