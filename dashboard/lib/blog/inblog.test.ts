import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  faqItems, fromModelOutput, inblogChecks, inblogError, inblogHtml, inblogJsonLd, inblogRequest, isPublished,
  normalizeInblog, parseYaml, withFrontmatter, type Inblog,
} from "./inblog.ts";
import { INBLOG_TAGS } from "./inblog-config.ts";

const fields: Inblog = {
  title: "온톨로지 기반 AI와 RAG의 차이",
  description: "온톨로지 기반 AI는 업무 개념과 관계를 정의한 의미 체계 위에서 답합니다.",
  meta_title: "온톨로지 기반 AI와 RAG 차이 정리",
  meta_description: "온톨로지 기반 AI와 RAG, GraphRAG의 차이를 2026년 기준으로 정리합니다.",
  slug: "ontology-based-ai-vs-rag",
  tags: ["Insight"],
  cover_alt: "설비와 문서가 선으로 이어진 지식 그래프 그림",
  cta_text: "도입 상담 받기",
  author: "인포시즈(INFOCZ)",
};

const md = [
  "# 온톨로지 기반 AI와 RAG의 차이",
  "",
  "첫 문단 답변입니다. [인포시즈 글](https://blog.infocz.ai/x)을 보세요.",
  "",
  "## 비교",
  "",
  "| 구분 | 설명 |",
  "|:---|---:|",
  "| A | **B** |",
  "",
  "##### 깊은 소제목",
  "",
  "## 자주 묻는 질문",
  "",
  "### RAG만으로 충분한가요?",
  "",
  "관계 질문에서는 부족합니다. [근거](https://example.com)도 있습니다.",
  "",
  "- 항목 하나",
  "- 항목 둘",
  "",
  "### 도입 기간은 얼마나 걸리나요?",
  "보통 3개월입니다.",
  "",
  "## 참고 자료",
  "",
  "- [Microsoft Research, GraphRAG](https://www.microsoft.com/research/graphrag)",
  "- [국가법령정보센터, 개인정보보호법](https://law.go.kr/x)",
  "",
  "<script>alert(1)</script>",
].join("\n");

test("parseYaml reads quoted, plain, inline-array and block-list values", () => {
  const y = parseYaml(`title: "따옴표 \\"안\\" 제목"\nslug: plain-slug\ntags: ["Insight", 'News']\nlist:\n  - a\n  - "b"\ncta_text: '버튼 ''하나'''`);
  assert.equal(y.title, '따옴표 "안" 제목');
  assert.equal(y.slug, "plain-slug");
  assert.deepEqual(y.tags, ["Insight", "News"]);
  assert.deepEqual(y.list, ["a", "b"]);
  assert.equal(y.cta_text, "버튼 '하나'");
});

test("fromModelOutput strips frontmatter, inherits base, falls back to H1", () => {
  const out = fromModelOutput(`---\nslug: "new-slug"\ntags: [insight]\n---\n\n# 본문 제목\n\n본문`, { ...fields, title: "" });
  assert.equal(out.body, "# 본문 제목\n\n본문");
  assert.equal(out.inblog.slug, "new-slug");
  assert.deepEqual(out.inblog.tags, ["Insight"], "tag names follow the config spelling");
  assert.equal(out.inblog.meta_title, fields.meta_title, "missing keys come from the previous version");
  assert.equal(out.inblog.title, "본문 제목");
  const bare = fromModelOutput("# 제목만\n\n본문");
  assert.equal(bare.inblog.title, "제목만");
  assert.equal(bare.inblog.slug, "");
});

test("withFrontmatter round-trips through fromModelOutput", () => {
  const raw = withFrontmatter(`---\ndescription: old\n---\n\n${md}`, fields);
  assert.ok(!raw.includes("description: old"));
  const back = fromModelOutput(raw);
  assert.deepEqual(back.inblog, fields);
  assert.ok(back.body.startsWith("# 온톨로지"));
  assert.equal(withFrontmatter("# a", null), "# a");
});

test("checks: lengths, empty fields, unknown category, slug format", () => {
  const ok = Object.fromEntries(inblogChecks(fields).map((c) => [c.key, c.ok]));
  assert.deepEqual(ok, { inblog_fields: true, inblog_slug: true });
  const bad = inblogChecks({ ...fields, meta_title: "가".repeat(61), cta_text: "나".repeat(31), description: "", tags: ["Tech"], slug: "Bad_Slug" });
  assert.equal(bad[0].ok, false);
  assert.match(bad[0].detail, /메타 제목 61\/60자/);
  assert.match(bad[0].detail, /CTA 문구 31\/30자/);
  assert.match(bad[0].detail, /비어 있음: 부제/);
  assert.match(bad[0].detail, /없는 카테고리: Tech/);
  assert.equal(bad[1].ok, false);
  for (const s of ["a--b", "-a", "a-", "한글", "a b", ""]) assert.equal(inblogChecks({ ...fields, slug: s })[1].ok, false, s);
  assert.equal(inblogChecks({ ...fields, meta_description: "다".repeat(160) })[0].ok, true, "160 is allowed");
  assert.deepEqual(inblogChecks(null), []);
});

test("normalizeInblog drops unknown keys and lowercases the slug", () => {
  const n = normalizeInblog({ ...fields, slug: "Mixed-Case", extra: 1, tags: ["Insight", "Insight", 3] })!;
  assert.equal(n.slug, "mixed-case");
  assert.deepEqual(n.tags, ["Insight"]);
  assert.ok(!("extra" in n));
  assert.equal(normalizeInblog(null), null);
});

test("inblogHtml: no h1, headings clamped to h2-h4, plain tables, references stay a list, raw HTML escaped", () => {
  const html = inblogHtml(`---\ntitle: x\n---\n\n${md}\n\n# 두 번째 H1`);
  assert.ok(!/<h1/.test(html));
  assert.ok(!html.includes("온톨로지 기반 AI와 RAG의 차이</h"), "the title H1 is dropped");
  assert.match(html, /<h4>깊은 소제목<\/h4>/);
  assert.match(html, /<h2>두 번째 H1<\/h2>/);
  assert.ok(!/<h[156]/.test(html));
  assert.match(html, /<th>구분<\/th>/);
  assert.ok(!html.includes("align"));
  assert.match(html, /<h2>참고 자료<\/h2><ul><li><a href="https:\/\/www\.microsoft\.com\/research\/graphrag">Microsoft Research, GraphRAG<\/a><\/li>/);
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("title: x"));
  assert.match(html, /^<p>첫 문단 답변입니다\./);
});

test("images become <img alt>", () => {
  assert.match(inblogHtml("![그래프 그림](https://x.test/a.png)"), /<img src="https:\/\/x\.test\/a\.png" alt="그래프 그림">/);
});

test("faqItems reads ### questions under 자주 묻는 질문 only", () => {
  const f = faqItems(md);
  assert.equal(f.length, 2);
  assert.equal(f[0].q, "RAG만으로 충분한가요?");
  assert.equal(f[0].a, "관계 질문에서는 부족합니다. 근거도 있습니다. 항목 하나 항목 둘");
  assert.equal(f[1].a, "보통 3개월입니다.");
  assert.deepEqual(faqItems("# a\n\n## GraphRAG는 문서 전체를 묻는 질문을 보완합니다\n\n### x\n\ny"), []);
});

test("JSON-LD: BlogPosting always, FAQPage only with a FAQ section", () => {
  const ld = inblogJsonLd(fields, md, "ko") as Record<string, unknown>[];
  assert.equal(ld.length, 2);
  assert.equal(ld[0]["@type"], "BlogPosting");
  assert.equal(ld[0].headline, fields.title);
  assert.equal(ld[0].inLanguage, "ko-KR");
  assert.equal(ld[1]["@type"], "FAQPage");
  assert.equal((ld[1].mainEntity as unknown[]).length, 2);
  assert.equal(inblogJsonLd(fields, "# a\n\nb", "en").length, 1);
});

// 공식 OpenAPI(PostCreateRequest/PostUpdateRequest)의 필수 키·형식에 맞는지
test("request body matches the Inblog OpenAPI create schema", () => {
  const r = inblogRequest(fields, md, "ko");
  assert.equal(r.data.type, "posts");
  const a = r.data.attributes;
  assert.ok(a.title && a.slug, "title and slug are required");
  assert.match(a.slug, /^[a-z0-9-]+$/);
  assert.ok(a.meta_title!.length <= 60 && a.meta_description!.length <= 160 && a.description!.length <= 160);
  assert.equal(a.published, false);
  assert.ok(Array.isArray(a.custom_scripts.json_ld_script), "json_ld_script is an array of JSON-LD objects");
  assert.ok(!("id" in r.data), "id is not allowed on create");
  const allowed = new Set(["title", "slug", "description", "content_html", "published", "image", "canonical_url", "meta_title", "meta_description", "cta_text", "cta_link", "custom_scripts"]);
  for (const k of Object.keys(a)) assert.ok(allowed.has(k), `unknown attribute ${k}`);
  assert.deepEqual(r.data.relationships.tags, { data: [{ type: "tags", id: INBLOG_TAGS.Insight }] });
  assert.equal(r.data.relationships.authors.data[0].type, "authors");
  assert.equal(r.data.relationships.authors.data[0].id, "998c7a9d-bbee-428c-96c7-cb88ab5533f0");
  const noCta = inblogRequest({ ...fields, cta_text: "", tags: ["Tech"] }, md, "ko");
  assert.ok(!("cta_text" in noCta.data.attributes), "empty optional fields are left out");
  assert.ok(!noCta.data.relationships.tags, "unknown categories send no tag relationship");
  const person = inblogRequest({ ...fields, author: "오솔 | Brand Lead" }, md, "ko");
  assert.equal(person.data.relationships.authors.data[0].id, "e4566d7c-aead-4fcc-99b8-271dd11b2ad4");
  assert.deepEqual((person.data.attributes.custom_scripts.json_ld_script[0] as { author: object }).author, { "@type": "Person", name: "오솔" });
  assert.equal(normalizeInblog({ ...fields, author: "없는 사람" })!.author, "인포시즈(INFOCZ)", "unknown authors fall back to the company");
});

test("isPublished reads published and published_at", () => {
  assert.equal(isPublished({ data: { attributes: { published_at: "2026-12-01T00:00:00Z" } } }), true);
  assert.equal(isPublished({ data: { attributes: { published: true } } }), true);
  assert.equal(isPublished({ data: { attributes: { published_at: null } } }), false);
  assert.equal(isPublished(null), false);
});

test("409 slug conflict has a plain Korean message", () => {
  assert.match(inblogError(409, { errors: [{ status: "409", code: "conflict", title: "Conflict" }] }), /슬러그/);
  assert.match(inblogError(400, { errors: [{ detail: "bad tag" }] }), /bad tag/);
});

// 실제 운영 블로그: 발행·삭제 요청은 코드 어디에도 없어야 한다
// 발행은 사람이 확인을 누른 뒤의 publishToInblog 한 곳에서만, 삭제와 발행 취소는 어디서도 하지 않는다
test("no delete or unpublish, and publish only in publishToInblog", () => {
  for (const f of ["inblog.ts", "inblog-api.ts", "inblog-config.ts"]) {
    const src = readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), "utf8");
    assert.ok(!/["'`]DELETE["'`]/i.test(src), `${f}: DELETE`);
    assert.ok(!/unpublish|schedule/.test(src), `${f}: unpublish/schedule`);
    assert.ok(!/published\s*:\s*true/.test(src), `${f}: published: true`);
    const calls = src.match(/\/publish\b/g) ?? [];
    if (f !== "inblog-api.ts") assert.equal(calls.length, 0, `${f}: /publish`);
    else {
      assert.equal(calls.length, 1, "one publish call");
      const fn = src.slice(src.indexOf("export async function publishToInblog"));
      assert.ok(fn.includes("/publish`"), "the publish call is inside publishToInblog");
    }
  }
  const r = inblogRequest(fields, md, "ko");
  assert.equal(r.data.attributes.published, false);
});
