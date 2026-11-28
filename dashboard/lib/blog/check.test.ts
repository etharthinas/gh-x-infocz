import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDraft, verifyCount } from "./check.ts";

const para = "온톨로지는 데이터의 의미와 관계를 정의한 지식 구조입니다. 2025년 기준 기업의 30%가 도입을 검토합니다.";
const good =
  `# 온톨로지란 무엇일까?\n\n${para}\n\n` +
  Array.from({ length: 6 }, (_, i) => `## 소제목 ${i + 1}\n\n${"본문 문장입니다. ".repeat(70)}`).join("\n\n") +
  `\n\n| 구분 | 설명 |\n|---|---|\n| A | B |\n\n## 참고 자료\n\n- https://example.com`;

const byKey = (md: string, ch: Parameters<typeof checkDraft>[1]) =>
  Object.fromEntries(checkDraft(md, ch).map((c) => [c.key, c.ok]));

test("good blog_ko passes all checks", () => {
  const r = byKey(good, "blog_ko");
  assert.deepEqual(r, { title: true, answer_first: true, headings: true, table: true, numbers: true, length: true, banned: true });
});

test("missing table and banned word fail", () => {
  const md = good.replace(/\| 구분[\s\S]*?\| A \| B \|\n/, "").replace("본문 문장입니다.", "혁신적인 문장입니다.");
  const r = byKey(md, "blog_ko");
  assert.equal(r.table, false);
  assert.equal(r.banned, false);
});

test("answer_first fails when first paragraph is a heading", () => {
  const md = good.replace(`${para}\n\n`, "");
  assert.equal(byKey(md, "blog_ko").answer_first, false);
});

test("linkedin skips title/table, enforces no headings", () => {
  const md = `${"인포시즈는 2018년부터 그래프 기술을 개발했습니다. ".repeat(40)}\n\n#온톨로지 #AI`;
  const r = byKey(md, "linkedin");
  assert.equal(r.headings, true);
  assert.equal(r.title, undefined);
  assert.equal(r.table, undefined);
  assert.equal(byKey(md + "\n\n## 소제목", "linkedin").headings, false);
});

test("blog_en length counts words", () => {
  const md = `# What is UEBA?\n\nUEBA detects anomalies in 2025 logs.\n\n` +
    Array.from({ length: 5 }, (_, i) => `## H${i}\n\n${"word ".repeat(300)}`).join("\n\n") + `\n\n| a | b |\n|---|---|\n| 1 | 2 |`;
  assert.equal(byKey(md, "blog_en").length, true);
});

test("verifyCount counts both markers", () => {
  assert.equal(verifyCount("a [확인 필요: 고객명] b [verify: number] c"), 2);
});
