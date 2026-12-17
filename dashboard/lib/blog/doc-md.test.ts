import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getSchema } from "@tiptap/core";
import { docExtensions } from "./doc-schema.ts";
import { docToMd, mdToDoc, type PMNode } from "./doc-md.ts";
import { guideItems, numberedGuide } from "./guide-items.ts";
import { renderGuide, renderMd } from "./md.ts";
import { forbiddenNames } from "./check.ts";
import { docHeads } from "../doc-heads.ts";

// 편집기에 올렸다 내리는 것과 같다: 스키마로 한 번 거른 문서
const schema = getSchema(docExtensions);
const norm = (n: PMNode) => schema.nodeFromJSON(n).toJSON() as PMNode;
const load = (md: string) => norm(mdToDoc(md));

const docs = { guide: readFileSync("lib/blog/guide.md", "utf8"), facts: readFileSync("lib/blog/facts.md", "utf8") };
// 무해한 공백만 맞춘다: 줄 끝 공백, 빈 줄 수
const ws = (s: string) => s.replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n").trim();

for (const [name, md] of Object.entries(docs)) {
  test(`${name}: 고치지 않으면 글자 하나 바뀌지 않는다`, () => {
    assert.equal(docToMd(load(md), { norm, original: md }), md.replace(/\s+$/, "") + "\n");
  });

  // 원문 없이 전부 새로 써도(모든 블록을 고쳤을 때와 같다) 소비하는 쪽 결과가 같아야 한다
  test(`${name}: 전부 새로 써도 항목, 렌더링, 목차, 점검 규칙이 같다`, () => {
    const out = docToMd(load(md), { norm });
    assert.deepEqual(guideItems(out), guideItems(md));
    assert.equal(ws(numberedGuide(out)), ws(numberedGuide(md)));
    assert.equal(renderGuide(out), renderGuide(md));
    assert.equal(renderMd(out), renderMd(md));
    assert.deepEqual(docHeads(out), docHeads(md));
    assert.deepEqual(forbiddenNames(out), forbiddenNames(md));
    assert.equal(ws(out), ws(md));
    assert.deepEqual(load(out), load(md));
  });
}

test("한 블록만 고치면 그 블록만 바뀐다", () => {
  const md = docs.guide;
  const doc = load(md);
  const i = doc.content!.findIndex((n) => n.type === "orderedList");
  const first = doc.content![i].content![0].content![0];
  first.content!.push({ type: "text", text: " 덧붙임" });
  const out = docToMd(doc, { norm, original: md });
  const a = md.split("\n"), b = out.split("\n");
  const changed = b.map((l, k) => (l !== a[k] ? k : -1)).filter((k) => k >= 0);
  assert.equal(changed.length, 1);
  assert.match(b[changed[0]], /^1\. \*\*첫 문단에 답을 둔다\.\*\*.* 덧붙임$/);
  assert.deepEqual(guideItems(out).map((x) => x.id), guideItems(md).map((x) => x.id));
});

test("글자로 쓴 기호는 이스케이프해서 표시가 되지 않게 한다", () => {
  const doc: PMNode = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "*별표* 와 [대괄호](x) 그리고 21~34%" }] }] };
  const out = docToMd(norm(doc), { norm });
  assert.deepEqual(load(out), norm(doc));
  assert.match(out, /21\\?~34%/);
});

test("굵게, 링크, 번호 목록, 표, 체크 목록을 마크다운으로 쓴다", () => {
  const md = "## 2. 제목\n\n1. **굵게** 그리고 [근거](/?m=top3&f={\"a\":[\"b\"]})\n2. 둘째\n   - 하위\n\n| a | b |\n|---|---|\n| 1 | x \\| y |\n\n- [ ] 할 일\n- [x] 한 일\n";
  const out = docToMd(load(md), { norm });
  assert.equal(out, md);
});
