import { Lexer, Marked, type MarkedExtension } from "marked";
import { metaDescription, splitFrontmatter } from "./check.ts";
import { numberTokens, type Numbered } from "./guide-items.ts";

// LLM 출력은 웹 검색 결과를 거치므로 원시 HTML을 그대로 렌더하지 않는다
const base: MarkedExtension = {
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
};
const marked = new Marked(base);

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const badge = (id: string) => `<span class="g-id">${id}</span> `;

// 가이드 페이지 전용: 번호 항목에 id="g-<번호>"와 번호 표시, [근거](/?…) 링크는 차트 여는 버튼으로
const guideMarked = new Marked(base, {
  hooks: {
    processAllTokens(tokens) {
      numberTokens(tokens);
      return tokens;
    },
  },
  renderer: {
    listitem(item) {
      const id = (item as Numbered).gid;
      if (!id) return false;
      // 느슨한 목록은 본문이 <p>로 시작한다. 번호는 첫 문단 안에 둬야 같은 줄에 붙는다
      const body = this.parser.parse(item.tokens).replace(/^(<p>)?/, (m) => m + badge(id));
      return `<li id="g-${id}" class="g-item">${body}</li>\n`;
    },
    table(t) {
      const ids = (t as Numbered).gids;
      if (!ids) return false;
      const head = this.tablerow({ text: t.header.map((c) => this.tablecell(c)).join("") });
      const rows = t.rows.map((r, i) => {
        const cells = r.map((c) => this.tablecell(c)).join("").replace(/^<td[^>]*>/, (m) => m + badge(ids[i]));
        return `<tr id="g-${ids[i]}" class="g-item">\n${cells}</tr>\n`;
      });
      return `<table>\n<thead>\n${head}</thead>\n<tbody>${rows.join("")}</tbody></table>\n`;
    },
    link({ href, text }) {
      if (text !== "근거" || !href.startsWith("/?")) return false;
      return `<button type="button" class="g-ev" data-q="${esc(href.slice(2)).replace(/"/g, "&quot;")}" aria-expanded="false">근거</button>`;
    },
  },
});

export const renderGuide = (md: string) => guideMarked.parse(md, { async: false }) as string;

// subtitle: 인블로그 부제(description). 있으면 인블로그 글처럼 제목 아래에 그대로 보인다. 없으면 옛 frontmatter의 메타 설명
export function renderMd(raw: string, subtitle?: string | null): string {
  const { meta, body } = splitFrontmatter(raw);
  const desc = metaDescription(meta);
  const note = subtitle ? `<p class="blog-meta">${esc(subtitle)}</p>` : desc ? `<p class="blog-meta">메타 설명: ${esc(desc)}</p>` : "";
  const html = marked.parse(body, { async: false }) as string;
  // 메타 설명은 글 머리(H1) 바로 아래 부제 자리에 둔다
  const h1 = html.match(/^<h1[^>]*>[\s\S]*?<\/h1>\n?/);
  return markVerify(h1 ? h1[0] + note + html.slice(h1[0].length) : note + html);
}

// [확인 필요: …]/[verify: …] 표시를 형광펜으로. 이미 이스케이프된 HTML의 텍스트만 감싼다(<, " 없음)
const markVerify = (html: string) => html.replace(/\[(?:확인 필요|verify)[^\]<]*\]/g, (m) => `<mark class="verify-flag">${m}</mark>`);

// 초안 본문(frontmatter 제외)을 최상위 블록으로 나눈다. 가이드 추적의 블록 번호와 화면 표시가 같은 함수를 쓴다
export const draftBlocks = (raw: string) =>
  Lexer.lex(splitFrontmatter(raw).body, { gfm: true }).filter((t) => t.type !== "space").map((t) => t.raw.trimEnd());
