import { Marked } from "marked";
import { metaDescription, splitFrontmatter } from "./check.ts";

// LLM 출력은 웹 검색 결과를 거치므로 원시 HTML을 그대로 렌더하지 않는다
const marked = new Marked({
  gfm: true,
  walkTokens(t) {
    if (t.type !== "link" && t.type !== "image") return;
    // 엄격한 허용 목록: http(s)/mailto/절대경로/앵커/상대경로만. 엔티티로 가린 스킴은 "&"로 시작해 걸러진다
    if (!/^(https?:\/\/|mailto:|\/|#|\.{1,2}\/)/i.test(t.href.trim())) t.href = "#";
  },
  renderer: {
    // 원격 이미지는 열람자 브라우저가 Referer와 함께 불러오므로 링크로만 표시한다
    image({ href, text }) {
      return `<a href="${esc(href).replace(/"/g, "&quot;")}">[이미지: ${esc(text)}]</a>`;
    },
    // GFM은 단일 ~도 취소선으로 본다("21~34%"). ~~만 취소선으로 인정
    del({ raw, tokens }) {
      const inner = this.parser.parseInline(tokens);
      return raw.startsWith("~~") ? `<del>${inner}</del>` : `~${inner}~`;
    },
    html({ text }) {
      return esc(text);
    },
  },
});

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function renderMd(raw: string): string {
  const { meta, body } = splitFrontmatter(raw);
  const desc = metaDescription(meta);
  const note = desc ? `<p class="blog-meta">메타 설명: ${esc(desc)}</p>` : "";
  return note + (marked.parse(body, { async: false }) as string);
}
