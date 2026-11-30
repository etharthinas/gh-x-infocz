import assert from "node:assert/strict";
import test from "node:test";
import { matchGap, parseNotes, plan, sections, type ReplayData } from "./replay.ts";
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
});
