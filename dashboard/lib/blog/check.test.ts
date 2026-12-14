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

test("table: a plain --- horizontal rule is not a table", () => {
  const md = good.replace(/\| 구분[\s\S]*?\| A \| B \|\n/, "\n---\n");
  assert.equal(byKey(md, "blog_ko").table, false);
});

test("length: too short and too long both fail", () => {
  const short = `# 짧은 글\n\n${para}\n\n## a\n\n## b\n\n## c\n\n| a |\n|---|\n| 1 |`;
  const long = good.replace("본문 문장입니다. ".repeat(70), "본문 문장입니다. ".repeat(400));
  assert.equal(byKey(short, "blog_ko").length, false);
  assert.equal(byKey(long, "blog_ko").length, false);
});

test("headings: only 3 H2 fails blog_ko", () => {
  const md = `# 온톨로지란?\n\n${para}\n\n## a\n\n## b\n\n## c\n\n| a |\n|---|\n| 1 |`;
  assert.equal(byKey(md, "blog_ko").headings, false);
});

test("references section is excluded from length and H2 count", () => {
  const withRefs = good + "\n- https://x.example\n".repeat(200);
  const base = Object.fromEntries(checkDraft(good, "blog_ko").map((c) => [c.key, c.detail]));
  const more = Object.fromEntries(checkDraft(withRefs, "blog_ko").map((c) => [c.key, c.detail]));
  assert.equal(more.length, base.length);
  assert.equal(more.headings, base.headings);
});

test("naver: a passing naver-shaped draft passes all checks", () => {
  const md = `# 온톨로지란?\n\n${para}\n\n` +
    Array.from({ length: 5 }, (_, i) => `## 소제목 ${i + 1}\n\n${"본문 문장입니다. ".repeat(60)}`).join("\n\n") +
    `\n\n| 구분 | 설명 |\n|---|---|\n| A | B |`;
  const failing = checkDraft(md, "naver").filter((c) => !c.ok);
  assert.deepEqual(failing, []);
});

test("banned words match case-insensitively", () => {
  const md = "# What is UEBA?\n\nRevolutionary tools detect anomalies.\n\n## H\n\n| a | b |\n|---|---|\n| 1 | 2 |";
  assert.equal(byKey(md, "blog_en").banned, false);
});

test("leading YAML frontmatter is ignored by checks", () => {
  const md = `---\ntitle: "x"\ndescription: "메타 설명"\n---\n\n${good}`;
  const r = byKey(md, "blog_ko");
  assert.equal(r.title, true);
  assert.equal(r.answer_first, true);
});

test("blog_en answer-first uses a 120-word limit", () => {
  const en = (n: number) => Array(n).fill("word").join(" ") + ".";
  const md = (n: number) => `# Title\n\n${en(n)}\n\n## A\n\nbody 1`;
  assert.equal(byKey(md(110), "blog_en").answer_first, true);
  assert.equal(byKey(md(130), "blog_en").answer_first, false);
});

test("fixFeedback lists only failed checks with the guide rule", async () => {
  const { fixFeedback } = await import("./check.ts");
  const fb = fixFeedback(checkDraft(good.replace(/\| 구분[\s\S]*?\| A \| B \|\n/, ""), "blog_ko"));
  assert.match(fb, /- 표: .*표로 1개 이상/);
  assert.ok(!fb.includes("소제목 수"));
});

test("keyword checks: skipped without keywords, placement and stuffing guard", () => {
  assert.equal(checkDraft(good, "blog_ko").some((c) => c.key.startsWith("kw_")), false);
  assert.equal(checkDraft(good, "blog_ko", []).some((c) => c.key.startsWith("kw_")), false);
  const kws = [
    { term: "온톨로지", tier: "core" as const, role: "primary" as const, place: ["title" as const, "lead" as const], why: "" },
    { term: "지식 구조", tier: "core" as const, role: "secondary" as const, place: ["h2" as const], why: "" },
    { term: "망분리", tier: "core" as const, role: "secondary" as const, place: [], why: "" },
  ];
  const r = Object.fromEntries(checkDraft(good, "blog_ko", kws).map((c) => [c.key, c]));
  assert.equal(r.kw_primary.ok, true);
  assert.equal(r.kw_cover.ok, false);           // 1/2
  assert.match(r.kw_cover.detail, /빠짐: 망분리/);
  assert.equal(r.kw_place.ok, false);           // 소제목에 "지식 구조" 없음
  assert.match(r.kw_place.detail, /지식 구조→소제목/);
  assert.equal(r.kw_stuffing.ok, true);
  const stuffed = good.replace(/본문 문장입니다\. /g, "온톨로지 문장입니다. ");
  assert.equal(checkDraft(stuffed, "blog_ko", kws).find((c) => c.key === "kw_stuffing")!.ok, false);
  const noTitle = good.replace("# 온톨로지란 무엇일까?", "# 무엇일까?");
  assert.match(checkDraft(noTitle, "blog_ko", kws).find((c) => c.key === "kw_primary")!.detail, /제목에 없음/);
  // LinkedIn: 해시태그로 태그 자리 확인
  const li = "온톨로지는 데이터의 의미 구조입니다.\n두 번째 줄 30%.\n\n본문.\n\n#온톨로지 #지식구조";
  const tagKw = [{ ...kws[0], place: ["tags" as const] }, { ...kws[1], place: ["tags" as const] }];
  assert.equal(checkDraft(li, "linkedin", tagKw).find((c) => c.key === "kw_place")!.ok, true);
});
