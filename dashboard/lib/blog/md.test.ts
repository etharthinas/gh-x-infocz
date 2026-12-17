import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMd } from "./md.ts";

test("frontmatter description is escaped in the blog-meta note", () => {
  const html = renderMd(`---\ntitle: "x"\ndescription: "<script>alert(1)</script> & 설명"\n---\n\n# 제목\n\n본문`);
  assert.match(html, /<p class="blog-meta">메타 설명: &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; 설명<\/p>/);
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("title:"));
  assert.ok(html.indexOf("<h1>") < html.indexOf("blog-meta"), "note sits under the H1");
});

test("images render as links, never <img>", () => {
  const html = renderMd("![로고](https://x.test/a.png) ![bad](javascript:alert(1))");
  assert.ok(!html.includes("<img"));
  assert.match(html, /<a href="https:\/\/x\.test\/a\.png">\[이미지: 로고\]<\/a>/);
  assert.ok(!html.includes("javascript:"));
});

test("single tildes stay literal; double tildes strike through", () => {
  const html = renderMd("21~34% 와 1,500~2,500자");
  assert.ok(!html.includes("<del>"));
  assert.ok(html.includes("21~34%") && html.includes("1,500~2,500자"));
  assert.ok(renderMd("~~x~~").includes("<del>x</del>"));
});

test("draftBlocks drops frontmatter and blank space, keeps top-level blocks", async () => {
  const { draftBlocks } = await import("./md.ts");
  const b = draftBlocks(`---\ntitle: x\n---\n\n# 제목\n\n첫 문단\n둘째 줄\n\n- a\n- b\n\n| a | b |\n|---|---|\n| 1 | 2 |\n`);
  assert.deepEqual(b, ["# 제목", "첫 문단\n둘째 줄", "- a\n- b", "| a | b |\n|---|---|\n| 1 | 2 |"]);
});

test("verify markers are highlighted without unescaping", () => {
  const html = renderMd("문장 [확인 필요: GOS 연동 범위] 끝 [verify: x]");
  assert.equal((html.match(/<mark class="verify-flag">/g) ?? []).length, 2);
  assert.ok(!renderMd("[확인 필요: <b>x</b>]").includes("<b>"));
});

test("an Inblog subtitle replaces the frontmatter meta note under the H1", () => {
  const html = renderMd(`---\ndescription: "옛 설명"\n---\n\n# 제목\n\n본문`, "새 <부제>");
  assert.match(html, /<h1>제목<\/h1>\n?<p class="blog-meta">새 &lt;부제&gt;<\/p>/);
  assert.ok(!html.includes("옛 설명"));
});
