import { Marked, type MarkedExtension } from "marked";
import { splitFrontmatter, type Check } from "./check.ts";
import { INBLOG_AUTHORS, INBLOG_DEFAULT_AUTHOR, INBLOG_TAGS } from "./inblog-config.ts";
import type { Channel } from "./types";

// 인블로그(inblog.ai) 글 항목. 공식 API(POST /v1/posts)의 attributes와 이름을 맞춘다.
// cover_alt만 API에 없다: 대표 이미지를 만들 때 쓰는 설명(대체 텍스트 후보)이다
export type Inblog = {
  title: string;            // 글 제목 (API 최대 200자, 검색용 60자 이내 권장)
  description: string;      // 제목 아래 부제. 메타 설명이 비면 메타 설명으로도 쓰인다 (최대 160자)
  meta_title: string;       // 검색 결과 제목 (최대 60자, 비면 title)
  meta_description: string; // 검색 결과 설명 (최대 160자)
  slug: string;             // 주소 (영문 소문자·숫자·하이픈)
  tags: string[];           // 카테고리 이름 1~3개 (인블로그 태그)
  cover_alt: string;        // 대표 이미지 설명
  cta_text: string;         // 글 끝 버튼 문구 (30자 이내 권장)
  author: string;           // 작성자 이름 (inblog-config.ts INBLOG_AUTHORS의 키)
};

export const INBLOG_CHANNELS: Channel[] = ["blog_ko", "blog_en"];
export const isInblogChannel = (c: Channel) => INBLOG_CHANNELS.includes(c);

type TextKey = Exclude<keyof Inblog, "tags" | "author">;
// 화면 순서와 기준. max는 넘으면 점검 실패, required는 비면 실패
export const INBLOG_FIELDS: { key: TextKey; label: string; max: number; required: boolean }[] = [
  { key: "title", label: "제목", max: 60, required: true },
  { key: "description", label: "부제", max: 160, required: true },
  { key: "meta_title", label: "메타 제목", max: 60, required: true },
  { key: "meta_description", label: "메타 설명", max: 160, required: true },
  { key: "slug", label: "슬러그", max: 80, required: true },
  { key: "cta_text", label: "CTA 문구", max: 30, required: false },
  { key: "cover_alt", label: "대표 이미지 설명", max: 125, required: false },
];
export const TAGS_MAX = 3;

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// 글자 수: 화면과 점검이 같은 기준(코드 포인트)으로 센다
export const len = (s: string) => [...s].length;

export const emptyInblog = (): Inblog => ({ title: "", description: "", meta_title: "", meta_description: "", slug: "", tags: [], cover_alt: "", cta_text: "", author: INBLOG_DEFAULT_AUTHOR });

// 저장된 값(jsonb)이나 요청 본문을 Inblog로 맞춘다. 모르는 키는 버리고 문자열은 다듬는다
export function normalizeInblog(x: unknown): Inblog | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const out = emptyInblog();
  for (const f of INBLOG_FIELDS) {
    const v = o[f.key];
    if (typeof v === "string") out[f.key] = v.replace(/\s+/g, " ").trim();
  }
  // 카테고리 이름은 설정의 표기로 맞춘다(insight → Insight)
  const canon = (t: string) => Object.keys(INBLOG_TAGS).find((k) => k.toLowerCase() === t.toLowerCase()) ?? t;
  if (Array.isArray(o.tags)) out.tags = [...new Set(o.tags.filter((t): t is string => typeof t === "string").map((t) => canon(t.trim())).filter(Boolean))];
  out.slug = out.slug.toLowerCase();
  if (typeof o.author === "string" && o.author in INBLOG_AUTHORS) out.author = o.author;
  return out;
}

// ponytail: 생성 결과의 frontmatter만 읽는 작은 YAML. key: "값" / '값' / 값, [a, "b"] 배열, "- 항목" 목록
export function parseYaml(meta: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  let listKey: string | null = null;
  for (const line of meta.split(/\r?\n/)) {
    const item = line.match(/^\s+-\s+(.*)$/) ?? line.match(/^-\s+(.*)$/);
    if (item && listKey) {
      (out[listKey] as string[]).push(unquote(item[1]));
      continue;
    }
    const m = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!m) continue;
    const [, key, raw] = m;
    const v = raw.trim();
    listKey = null;
    if (!v) { out[key] = []; listKey = key; continue; }
    if (v.startsWith("[") && v.endsWith("]")) {
      out[key] = splitList(v.slice(1, -1)).map(unquote).filter(Boolean);
      continue;
    }
    out[key] = unquote(v);
  }
  return out;
}

function splitList(s: string) {
  const parts: string[] = [];
  let cur = "", q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === "\\" && q === '"' && i + 1 < s.length) { cur += c + s[++i]; continue; }
      if (c === q) q = null;
      cur += c;
    } else if (c === '"' || c === "'") { q = c; cur += c; }
    else if (c === ",") { parts.push(cur); cur = ""; }
    else cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim());
}

function unquote(v: string) {
  const t = v.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    try { return JSON.parse(t) as string; } catch { return t.slice(1, -1); }
  }
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).replace(/''/g, "'");
  return t.replace(/\s+#.*$/, "");
}

// 본문 첫 줄의 H1 (frontmatter 제외)
export const h1Of = (body: string) => body.match(/^\s*#\s+(.+?)\s*#*\s*$/m)?.[1]?.trim() ?? "";

// 모델 출력(frontmatter + 본문)에서 인블로그 항목을 꺼낸다. 출력에 없는 항목은 base(이전 버전)를 잇고,
// 제목은 마지막으로 H1을 쓴다. 저장할 본문은 frontmatter를 뗀 것이다(항목은 inblog 열이 원본)
export function fromModelOutput(raw: string, base?: Inblog | null): { body: string; inblog: Inblog } {
  const { meta, body } = splitFrontmatter(raw);
  const y = meta ? parseYaml(meta) : {};
  const out = { ...emptyInblog(), ...(base ?? {}) };
  for (const f of INBLOG_FIELDS) {
    const v = y[f.key];
    if (typeof v === "string" && v.trim()) out[f.key] = v;
  }
  const tags = y.tags ?? y.categories;
  if (Array.isArray(tags) && tags.length) out.tags = tags;
  else if (typeof tags === "string" && tags.trim()) out.tags = tags.split(/[,，]/);
  if (!out.title) out.title = h1Of(body);
  return { body: body.replace(/^\s+/, ""), inblog: normalizeInblog(out)! };
}

const yq = (s: string) => JSON.stringify(s);
// 수정·파생 때 모델에게 지금 항목을 frontmatter로 보여 준다(사람이 고친 값이 다음 버전에도 남게)
export function withFrontmatter(raw: string, inblog: Inblog | null | undefined) {
  if (!inblog) return raw;
  const { body } = splitFrontmatter(raw);
  const lines = [
    ...INBLOG_FIELDS.map((f) => `${f.key}: ${yq(inblog[f.key])}`),
    `tags: [${inblog.tags.map(yq).join(", ")}]`,
  ];
  return `---\n${lines.join("\n")}\n---\n\n${body.replace(/^\s+/, "")}`;
}

// 점검: 글자 수 기준과 슬러그 형식 (check.ts의 다른 점검과 같은 모양)
export function inblogChecks(x: Inblog | null | undefined): Check[] {
  if (!x) return [];
  const over = INBLOG_FIELDS.filter((f) => len(x[f.key]) > f.max).map((f) => `${f.label} ${len(x[f.key])}/${f.max}자`);
  const empty = INBLOG_FIELDS.filter((f) => f.required && !x[f.key]).map((f) => f.label);
  if (!x.tags.length) empty.push("카테고리");
  if (x.tags.length > TAGS_MAX) over.push(`카테고리 ${x.tags.length}/${TAGS_MAX}개`);
  const unknown = x.tags.filter((t) => !(t in INBLOG_TAGS));
  if (unknown.length) over.push(`없는 카테고리: ${unknown.join(", ")} (${Object.keys(INBLOG_TAGS).join(", ")} 중에서)`);
  const slugOk = SLUG_RE.test(x.slug);
  return [
    { key: "inblog_fields", label: "인블로그 항목", ok: !over.length && !empty.length,
      detail: [...over, ...(empty.length ? [`비어 있음: ${empty.join(", ")}`] : [])].join(", ") },
    { key: "inblog_slug", label: "슬러그 형식", ok: slugOk,
      detail: slugOk ? x.slug : x.slug ? `${x.slug} (영문 소문자, 숫자, 하이픈만)` : "비어 있음" },
  ];
}

// ---- 본문 HTML: 인블로그 편집기(TipTap)가 받는 태그만 쓴다 ----

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (t: string) => esc(t).replace(/"/g, "&quot;");

const inblogExt: MarkedExtension = {
  gfm: true,
  walkTokens(t) {
    if (t.type !== "link" && t.type !== "image") return;
    if (!/^(https?:\/\/|mailto:|\/|#)/i.test(t.href.trim())) t.href = "#";
  },
  renderer: {
    // 제목은 인블로그 title 칸이 따로 있으므로 H1은 빼고(첫 H1), 다른 H1은 H2로. h5·h6은 h4로
    heading({ tokens, depth }) {
      const d = Math.min(Math.max(depth, 2), 4);
      return `<h${d}>${this.parser.parseInline(tokens)}</h${d}>\n`;
    },
    image({ href, text }) {
      return `<img src="${attr(href)}" alt="${attr(text)}">`;
    },
    del({ raw, tokens }) {
      const inner = this.parser.parseInline(tokens);
      return raw.startsWith("~~") ? `<s>${inner}</s>` : `~${inner}~`;
    },
    html({ text }) {
      return esc(text);
    },
    tablecell(t) {
      const tag = t.header ? "th" : "td";
      return `<${tag}>${this.parser.parseInline(t.tokens)}</${tag}>`;
    },
    link({ href, tokens }) {
      return `<a href="${attr(href)}">${this.parser.parseInline(tokens)}</a>`;
    },
  },
};
const inblogMarked = new Marked(inblogExt);

// 마크다운 본문 → 인블로그 content_html. frontmatter와 첫 H1(제목)은 뺀다
export function inblogHtml(raw: string): string {
  const { body } = splitFrontmatter(raw);
  const noTitle = body.replace(/^\s*#\s+[^\n]*\n?/, "");
  return (inblogMarked.parse(noTitle, { async: false }) as string)
    .replace(/>\n+</g, "><")
    .trim();
}

// ---- 구조화 데이터(JSON-LD): BlogPosting + 본문에 '자주 묻는 질문' 섹션이 있으면 FAQPage ----

const plain = (md: string) =>
  (inblogMarked.parse(md, { async: false }) as string)
    .replace(/<\/(p|li|h[2-4]|tr)>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const FAQ_H2 = /^##\s+(자주\s*(묻는|하는)\s*질문|FAQs?|Frequently asked questions|Q\s*&\s*A)(?=\s|$|[(:])/i;

// '## 자주 묻는 질문' 아래 ### 질문과 그 답 문단들
export function faqItems(raw: string): { q: string; a: string }[] {
  const lines = splitFrontmatter(raw).body.split("\n");
  const start = lines.findIndex((l) => FAQ_H2.test(l.trim()));
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  const sec = lines.slice(start + 1, end < 0 ? undefined : end);
  const out: { q: string; a: string }[] = [];
  let cur: { q: string; a: string[] } | null = null;
  for (const l of sec) {
    const h = l.match(/^###\s+(.+?)\s*#*\s*$/);
    if (h) { if (cur) out.push({ q: cur.q, a: plain(cur.a.join("\n")) }); cur = { q: plain(h[1]).replace(/^Q[.:]\s*/i, ""), a: [] }; }
    else if (cur) cur.a.push(l);
  }
  if (cur) out.push({ q: cur.q, a: plain(cur.a.join("\n")) });
  return out.filter((x) => x.q && x.a);
}

const ORG = { "@type": "Organization", name: "INFOCZ", alternateName: "인포시즈", url: "https://www.infocz.co.kr" };

// 회사 계정이면 회사, 사람이면 그 사람 이름("유혜진 | Brand Manager" → 유혜진)
const authorLd = (a: string) => a === INBLOG_DEFAULT_AUTHOR ? ORG : { "@type": "Person", name: a.split("|")[0].trim() };

export function inblogJsonLd(x: Inblog, raw: string, lang: "ko" | "en"): object[] {
  const post: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: x.title,
    description: x.meta_description || x.description,
    inLanguage: lang === "en" ? "en-US" : "ko-KR",
    author: authorLd(x.author),
    publisher: ORG,
  };
  if (x.tags.length) post.keywords = x.tags.join(", ");
  const faq = faqItems(raw);
  if (!faq.length) return [post];
  return [post, {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  }];
}

// ---- 인블로그 API 요청 본문 (JSON:API). 본문은 언제나 임시 저장(published: false)으로 보내고, 발행은 따로 요청한다 ----

type Rel<T extends string> = { data: { type: T; id: string }[] };
export type InblogRequest = {
  data: {
    type: "posts";
    attributes: {
      title: string; slug: string; description?: string; content_html: string;
      meta_title?: string; meta_description?: string; cta_text?: string; published: false;
      custom_scripts: { json_ld_script: object[] };
    };
    relationships: { tags?: Rel<"tags">; authors: Rel<"authors"> };
  };
};

// 같은 본문을 새 글(POST)과 고치기(PATCH) 모두에 쓴다. 카테고리·작성자 id는 inblog-config.ts에서
export function inblogRequest(x: Inblog, raw: string, lang: "ko" | "en"): InblogRequest {
  const opt = (v: string) => (v ? v : undefined);
  const attributes: InblogRequest["data"]["attributes"] = {
    title: x.title,
    slug: x.slug,
    description: opt(x.description),
    content_html: inblogHtml(raw),
    meta_title: opt(x.meta_title),
    meta_description: opt(x.meta_description),
    cta_text: opt(x.cta_text),
    published: false,
    custom_scripts: { json_ld_script: inblogJsonLd(x, raw, lang) },
  };
  for (const k of Object.keys(attributes) as (keyof typeof attributes)[]) if (attributes[k] === undefined) delete attributes[k];
  const tagIds = x.tags.map((t) => INBLOG_TAGS[t]).filter(Boolean);
  return {
    data: {
      type: "posts",
      attributes,
      relationships: {
        ...(tagIds.length ? { tags: { data: tagIds.map((id) => ({ type: "tags" as const, id })) } } : {}),
        authors: { data: [{ type: "authors", id: authorId(x) }] },
      },
    },
  };
}

// 인블로그에서 이미 발행된 글인지 (GET /posts/{id} 응답). 발행된 글은 덮어쓰지 않는다
export const authorId = (x: Inblog) => INBLOG_AUTHORS[x.author] ?? INBLOG_AUTHORS[INBLOG_DEFAULT_AUTHOR];

export function isPublished(body: unknown): boolean {
  const a = (body as { data?: { attributes?: { published?: boolean; published_at?: string | null } } })?.data?.attributes;
  return !!a && (a.published === true || !!a.published_at);
}

// 인블로그 오류 응답(JSON:API errors)을 화면 문구로
export function inblogError(status: number, body: unknown): string {
  const detail = (body as { errors?: { detail?: string; title?: string }[] })?.errors?.[0];
  const why = detail?.detail || detail?.title || "";
  if (status === 409) return "같은 슬러그의 글이 인블로그에 이미 있어요. 슬러그를 바꿔 다시 보내 주세요.";
  if (status === 401 || status === 403) return "인블로그 API 키가 맞지 않거나 글쓰기 권한(posts:write)이 없어요.";
  if (status === 400) return `인블로그가 요청을 거절했어요${why ? `: ${why}` : ""}`;
  return `인블로그 오류 (${status})${why ? `: ${why}` : ""}`;
}
