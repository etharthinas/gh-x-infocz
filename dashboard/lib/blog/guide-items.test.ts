import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guideItems, numberedGuide } from "./guide-items.ts";
import { renderGuide } from "./md.ts";

const md = `# 가이드

머리말

- 번호 없는 제목 아래라 번호 없음

## 1. 원칙

1. **첫째** 문장 [근거](/?m=top3&x=passage_type)
2. 둘째
   - 하위 항목

| 시장 | 값 |
|---|---|
| 국내 | 34% |

### 5.1 해설
- [ ] 점검 항목

## 부록
- 번호 없음
`;

test("ids come from the nearest numbered heading, counting list items and table rows", () => {
  const items = guideItems(md);
  assert.deepEqual(items.map((i) => i.id), ["1-1", "1-2", "1-3", "5.1-1"]);
  assert.equal(items[0].text, "첫째 문장");
  assert.equal(items[1].text, "둘째 하위 항목");
  assert.equal(items[2].text, "국내 | 34%");
});

test("numberedGuide prefixes each numbered item, drops 근거 links and changes nothing else", () => {
  const n = numberedGuide(md);
  assert.match(n, /^1\. \[1-1\] \*\*첫째\*\* 문장$/m);
  assert.ok(!n.includes("근거") && !n.includes("/?m="));
  assert.match(n, /^\| \[1-3\] 국내 \| 34% \|$/m);
  assert.match(n, /^- \[ \] \[5\.1-1\] 점검 항목$/m);
  assert.equal(n.replace(/\[\d+(?:\.\d+)*-\d+\] /g, ""), md.replace(" [근거](/?m=top3&x=passage_type)", ""));
});

test("a repeated section number gets a letter suffix so ids stay unique", () => {
  const ids = guideItems("## 6.2 네이버\n- a\n\n## 6.2 네이버 (계속)\n- b\n\n### 6.2 또\n- c\n").map((i) => i.id);
  assert.deepEqual(ids, ["6.2-1", "6.2b-1", "6.2c-1"]);
  assert.match(numberedGuide("## 6.2 a\n- x\n\n## 6.2 b\n- y\n"), /- \[6\.2b-1\] y/);
});

test("badge sits inside the first paragraph of a loose list item", () => {
  const html = renderGuide("## 1. x\n\n1. 첫째\n\n2. 둘째\n");
  assert.match(html, /<li id="g-1-1" class="g-item"><p><span class="g-id">1-1<\/span> 첫째<\/p>/);
});

test("renderGuide uses the same ids, badges items and turns evidence links into buttons", () => {
  const html = renderGuide(md);
  const ids = [...html.matchAll(/id="g-([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, guideItems(md).map((i) => i.id));
  assert.match(html, /<li id="g-1-1" class="g-item"><span class="g-id">1-1<\/span> /);
  assert.match(html, /<tr id="g-1-3" class="g-item">\n<td><span class="g-id">1-3<\/span> 국내<\/td>/);
  assert.match(html, /<button type="button" class="g-ev" data-q="m=top3&amp;x=passage_type" aria-expanded="false">근거<\/button>/);
});

test("evidence buttons escape the query and only accept /? links", () => {
  const html = renderGuide(`## 1. x\n- [근거](/?f={"a":"<b>"}) [근거](https://x.test/?a) [근거](javascript:alert(1))`);
  assert.match(html, /data-q="f=\{&quot;a&quot;:&quot;&lt;b&gt;&quot;\}"/);
  assert.equal(html.match(/class="g-ev"/g)?.length, 1);
  assert.ok(!html.includes("javascript:") && !html.includes("<b>"));
});

test("bundled guide: renderer, items and prompt agree", () => {
  const g = readFileSync(new URL("./guide.md", import.meta.url), "utf8");
  const ids = guideItems(g).map((i) => i.id);
  assert.ok(ids.includes("1-6") && ids.includes("2-3") && ids.includes("7-5"));
  assert.deepEqual([...renderGuide(g).matchAll(/id="g-([^"]+)"/g)].map((m) => m[1]), ids);
  assert.deepEqual([...numberedGuide(g).matchAll(/\[(\d+(?:\.\d+)*[a-z]?-\d+)\] /g)].map((m) => m[1]), ids);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!numberedGuide(g).includes("[근거]"));
});

test("buildTrace drops unknown ids, out-of-range and duplicate blocks", async () => {
  const { buildTrace } = await import("./guide-items.ts");
  const items = [{ id: "1-1", text: "a" }, { id: "5.1-2", text: "b" }, { id: "6.2b-1", text: "c" }];
  const t = buildTrace([
    { i: 2, ids: ["5.1-2", "9-9", "5.1-2"], why: "w" },
    { i: 0, ids: ["1-1"], why: "x" },
    { i: 0, ids: ["6.2b-1"], why: "dup" },
    { i: 5, ids: ["1-1"], why: "oob" },
    { i: 1.5, ids: ["1-1"], why: "frac" },
    { i: 1, ids: ["nope"], why: "none" },
  ], items, 3, 7);
  assert.deepEqual(t, {
    guide_id: 7,
    items: [{ id: "1-1", text: "a" }, { id: "5.1-2", text: "b" }],
    blocks: [{ i: 0, ids: ["1-1"], why: "x" }, { i: 2, ids: ["5.1-2"], why: "w" }],
  });
});
