import assert from "node:assert/strict";
import { test } from "node:test";
import { chunks, extractBody, jsonLd, mapLimit, postUrls } from "./crawl.ts";

test("postUrls keeps one-segment post paths only, decoded", () => {
  const xml = ["https://blog.infocz.ai", "https://blog.infocz.ai/category/news", "https://blog.infocz.ai/author/user-1",
    "https://blog.infocz.ai/ontology", "https://blog.infocz.ai/%EC%9D%B8%ED%8F%AC-1"].map((u) => `<url><loc>${u}</loc></url>`).join("");
  assert.deepEqual(postUrls(xml), ["https://blog.infocz.ai/ontology", "https://blog.infocz.ai/인포-1"]);
});

test("extractBody turns the tiptap div into markdown and stops at its own closing div", () => {
  const html = `<div class="BODY"><div class="px-5 w-full tiptap">
    <p style="x"><span><strong>요약&nbsp;</strong></span></p>
    <h2 id="a">소제목 &amp; 하나</h2>
    <div class="img"><img src="x.png"/></div>
    <p>본문은 <a href="https://blog.infocz.ai/ontology?a=1&amp;b=2" target="_blank">온톨로지 글</a>에서 다뤘다.</p>
    <ul><li><p>첫째</p></li><li><p>둘째</p></li></ul>
  </div><div>사이드바</div></div>`;
  assert.equal(extractBody(html), "요약\n\n## 소제목 & 하나\n\n본문은 [온톨로지 글](https://blog.infocz.ai/ontology?a=1&b=2)에서 다뤘다.\n\n- 첫째\n- 둘째");
  assert.equal(extractBody("<div>no body</div>"), null);
});

test("jsonLd reads BlogPosting", () => {
  const html = `<script type="application/ld+json">{"@type":"Organization"}</script><script id="j" type="application/ld+json">{"@type":"BlogPosting","headline":" 제목 ","description":"요약","datePublished":"2026-12-15T04:13:01Z","image":{"url":"https://i"}}</script>`;
  assert.deepEqual(jsonLd(html), { title: "제목", summary: "요약", image: "https://i", published_at: "2026-12-15T04:13:01Z" });
});

test("mapLimit keeps order", async () => {
  assert.deepEqual(await mapLimit([3, 1, 2], 2, async (x) => { await new Promise((r) => setTimeout(r, x)); return x * 10; }), [30, 10, 20]);
});

test("chunks splits at headings and by size, prefixed with the title", () => {
  const md = "intro a\n\nintro b\n\n## Sec\n\n" + "x".repeat(30) + "\n\n" + "y".repeat(30);
  assert.deepEqual(chunks("T", md, 50), ["# T\n\nintro a\n\nintro b", "# T\n\n## Sec\n\n" + "x".repeat(30), "# T\n\n" + "y".repeat(30)]);
  assert.deepEqual(chunks("T", ""), []);
});
