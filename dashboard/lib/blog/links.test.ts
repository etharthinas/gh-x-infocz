import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyLinks, internalLinks, normUrl, titleAndSummary } from "./links.ts";

test("normUrl ignores protocol, www, trailing slash and query", () => {
  assert.equal(normUrl("https://www.blog.infocz.ai/a-b/?x=1#h"), "blog.infocz.ai/a-b");
  assert.equal(normUrl("http://blog.infocz.ai/%EC%9D%B8"), "blog.infocz.ai/인");
});

test("bodyLinks skips images and the references section", () => {
  const md = "# T\n\n본문 [글](https://blog.infocz.ai/a) ![img](https://x.com/i.png)\n\n## 참고 자료\n- [ref](https://blog.infocz.ai/zzz)\n";
  assert.deepEqual(bodyLinks(md), [{ text: "글", url: "https://blog.infocz.ai/a" }]);
});

test("internalLinks flags blog links that are not in the library", () => {
  const md = "[있음](https://blog.infocz.ai/a/) [없음](https://blog.infocz.ai/nope) [외부](https://example.com/x)";
  const r = internalLinks(md, ["https://blog.infocz.ai/a"]);
  assert.equal(r.ok.length, 1);
  assert.deepEqual(r.broken.map((l) => l.text), ["없음"]);
});

test("titleAndSummary reads H1 and first paragraph", () => {
  const r = titleAndSummary("---\ndescription: d\n---\n# 제목\n\n첫 문단 [링크](https://a.b) **굵게**.\n\n## 소제목");
  assert.equal(r.title, "제목");
  assert.equal(r.summary, "첫 문단 링크 굵게.");
});

test("titleAndSummary falls back to the frontmatter title", () => {
  assert.equal(titleAndSummary('---\ntitle: "앞 제목"\n---\n본문만 있음').title, "앞 제목");
});
