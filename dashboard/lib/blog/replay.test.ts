import assert from "node:assert/strict";
import test from "node:test";
import { changes, flagContexts, sourceBlock, matchGap, parseNotes, plan, sections, shortRule, stripFlags, type ReplayData } from "./replay.ts";
import type { TopicSpec } from "./types.ts";

const spec = { title: "T", question: "", queries: ["q2"], market: "kr_ax", stage: "problem", type: "explainer", engines: [], outline: [], facts_needed: [], rationale: "" } as TopicSpec;
const g = (topic: string, market = "kr_ax", q: string[] = []) => ({ market, stage: "problem", topic, responses: 100, mention_rate: 0, top_domains: [], sample_queries: q });

test("matchGap prefers query overlap, then rank within market/stage", () => {
  assert.equal(matchGap(spec, [g("a"), g("b", "kr_ax", ["q2"])])?.topic, "b");
  assert.equal(matchGap(spec, [g("x", "us_security"), g("a"), g("b")])?.topic, "a");
  assert.equal(matchGap(spec, [g("x", "us_security")]), null);
});

test("parseNotes splits sections and pulls URLs out of bullets", () => {
  const n = parseNotes("## 통계\n- **Gartner**는 30%라고 했다. https://a.com/x , https://b.com/y\n- [보고서](https://c.com/z) 참고\n\n## 빈 절\n");
  assert.equal(n.length, 1);
  assert.deepEqual(n[0].items[0], { text: "Gartner는 30%라고 했다.", urls: ["https://a.com/x", "https://b.com/y"] });
  assert.deepEqual(n[0].items[1], { text: "보고서 참고", urls: ["https://c.com/z"] });
});

test("sections start at H1 intro and each H2", () => {
  assert.deepEqual(sections(["# 제목", "답", "## 하나", "a", "## 둘"]).map((s) => [s.title, s.from, s.to]), [["도입", 0, 2], ["하나", 2, 4], ["둘", 4, 5]]);
});

test("plan skips research when notes are missing and lists derived channels once", () => {
  const d = (id: string, channel: string, parent: string | null, version = 1, notes: string | null = null) =>
    ({ id, channel, version, parent_id: parent, body_md: "# T\n\n답 1\n\n## A\n\nx", notes, sources: [], trace: null, fixed: false, status: "ready", created_at: "", updated_at: "" });
  const data = { topic: { id: "1", spec, created_at: "" }, batch: [], segs: [], gaps: [],
    drafts: [d("1", "blog_ko", null), d("2", "blog_ko", "1", 2), d("3", "naver", "1"), d("4", "naver", "2", 2)] } as unknown as ReplayData;
  const p = plan(data);
  assert.ok(!p.beats.some((b) => b.stage === 2));
  assert.deepEqual(p.children.map((c) => c.id), ["4"]);
  assert.equal(p.revisions, 1);
  assert.equal(p.beats.at(-1)?.key, "done");
  assert.ok(plan({ ...data, drafts: [d("1", "blog_ko", null, 1, "## s\n- a https://x.com")] }).beats.some((b) => b.key === "note-0"));
  // 키워드 없는 주제는 키워드 비트·점검 항목이 없고, 있으면 고르기 비트와 점검 항목이 붙는다
  assert.ok(!p.beats.some((b) => b.key.startsWith("kw")) && !p.checks.some((c) => c.key.startsWith("kw")));
  const kw = plan({ ...data, topic: { ...data.topic, spec: { ...spec, keywords: [{ term: "답", tier: "core", role: "primary", place: ["title"], why: "w" }] } as typeof spec } });
  assert.deepEqual(kw.beats.filter((b) => b.key.startsWith("kw")).map((b) => b.key), ["kw", "kw-pick"]);
  assert.ok(kw.checks.some((c) => c.key === "kw_primary"));
});

test("flags are stripped for writing and attached to their sentence later", () => {
  const md = "# T\n\n앞 문장이다. AXIOM은 폐쇄망을 지원한다 [확인 필요: 폐쇄망 지원]. 다음.\n\n- **커넥터** 범위 [verify: connectors]";
  assert.equal(stripFlags(md).includes("["), false);
  assert.deepEqual(flagContexts(md), [
    { before: "AXIOM은 폐쇄망을 지원한다", flag: "[확인 필요: 폐쇄망 지원]" },
    { before: "커넥터 범위", flag: "[verify: connectors]" },
  ]);
});

test("shortRule keeps the first clause", () => {
  assert.equal(shortRule("**첫 문단에 답을 둔다.** 정의형 문장이 인용된다"), "첫 문단에 답을 둔다");
  assert.equal(shortRule("제목: 실제 질문 문장. 예시"), "제목: 실제 질문 문장");
});

test("changes pairs channel rules with measured effects", () => {
  const root = { id: "1", channel: "blog_ko", body_md: "# 제목\n\n첫 답 문단입니다.\n\n## 하나\n\n전력 실증에서 RAG는 20%였습니다.\n\n## 둘\n\n| a | b |\n|---|---|\n| 1 | 2 |", trace: null } as never;
  const child = { id: "2", channel: "linkedin", body_md: "전력 실증에서 RAG는 20%였습니다.\n\n짧게 씁니다.\n\n#AI #온톨로지 #GEO", trace: { guide_id: 1, items: [], blocks: [{ i: 1, ids: ["6.3-7"], why: "회사 시점으로 썼습니다." }] } } as never;
  const rules = [{ id: "6.3-1", text: "900~1,500자." }, { id: "6.3-2", text: "마크다운 소제목은 쓰지 않는다." }, { id: "6.3-3", text: "첫 두 줄: 결론이나 수치로 시작한다." },
    { id: "6.3-6", text: "해시태그 3~5개." }, { id: "6.3-7", text: "1인칭 회사 시점으로 쓴다." }, { id: "6.2-1", text: "2,500~4,000자." }];
  const c = changes(root, child, rules);
  assert.deepEqual(c.map((x) => x.id), ["6.3-1", "6.3-2", "6.3-3", "6.3-6", "6.3-7"]);
  assert.equal(c[1].effect, "소제목 2개 → 0개");
  assert.equal(c[1].ok, true);
  assert.match(c[2].effect, /← 원본 2번째 문단$/);
  assert.equal(c[3].effect, "태그 3개");
  assert.equal(c[4].effect, "회사 시점으로 썼습니다.");
  assert.equal(sourceBlock(["완전히 다른 글", "abc"], "전혀 무관"), null);
});
