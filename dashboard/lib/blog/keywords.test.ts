import { test } from "node:test";
import assert from "node:assert/strict";
import { groundKeywords, keywordHits, selectKeywords, type GapTerm } from "./keywords.ts";

const row = (term: string, seeds: number, o: Partial<GapTerm> = {}): GapTerm => ({
  term, seeds, gap_seeds: 10, responses: seeds * 2, gap_responses: 30, comp_searches: 0, self_searches: 0,
  kw_pages: null, gap_pages: 100, variant: null, variant_share: null, brand: null, example: `${term} 2026`, ...o,
});

test("selectKeywords keeps evidence-backed core terms and drops noise", () => {
  const rows = [
    row("망분리", 8, { kw_pages: 12, comp_searches: 5 }),
    row("규제", 7), row("완화", 7),
    row("2026", 10),
    row("도입", 9),                       // 수식어
    row("팔란티어", 6, { brand: "competitor" }),
    row("인포시즈", 6, { brand: "self" }),
    row("금융권", 1),                     // 질문 하나뿐
    row("10", 5),                         // 숫자
    row("규제 완화", 6, { kw_pages: 3 }), row("망분리 온프레미스", 6), // 사전에 없는 이웃 단어는 버림
                     // 두 단어가 "규제"·"완화" 근거를 덮어 한 단어 쪽은 빠진다
  ];
  const c = selectKeywords(rows, { market: "kr_ax", stage: "problem" });
  assert.deepEqual(c.map((x) => x.term), ["망분리", "규제 완화", "2026"]);
  assert.equal(c[0].tier, "core");
  assert.match(c[0].evidence, /질문 10개 중 8개\(80%\).*인용 페이지 12곳.*경쟁사 노출, 인포시즈 0건/);
  assert.deepEqual(c.at(-1)!.place, ["title"]);
  // 국내 보안: 연도는 제목이 아니라 첫 문단·메타, 경쟁사는 vendor 단계에서만
  const sec = selectKeywords(rows, { market: "kr_security", stage: "vendor" });
  assert.deepEqual(sec.find((x) => x.term === "2026")!.place, ["lead", "meta"]);
  assert.ok(sec.find((x) => x.term === "팔란티어")!.brand);
});

test("selectKeywords prefers the cited variant spelling and caps the set", () => {
  const rows = [row("그래프db", 6, { variant: "그래프 데이터베이스", variant_share: "0.73" }), row("ueba", 5, { variant: "UEBA", variant_share: "1" })];
  const c = selectKeywords(rows, { market: "kr_security", stage: "problem" });
  assert.deepEqual(c.map((x) => [x.term, x.tier]), [["그래프 데이터베이스", "variant"], ["UEBA", "core"]]);
  const many = Array.from({ length: 12 }, (_, i) => row(`용어${i}`, 4));
  assert.equal(selectKeywords(many, { market: "kr_ax", stage: "problem" }).length, 8);
});

test("groundKeywords keeps only candidates, one primary, brands only in comparison", () => {
  const cands = selectKeywords([row("망분리", 8), row("규제", 7), row("2026", 10), row("팔란티어", 6, { brand: "competitor" })], { market: "kr_ax", stage: "vendor" });
  const picked = [
    { term: "규제", tier: "core" as const, role: "secondary" as const, place: ["h2" as const], why: "a" },
    { term: "망분리", tier: "core" as const, role: "primary" as const, place: ["title" as const, "lead" as const], why: "b" },
    { term: "지어낸 말", tier: "core" as const, role: "secondary" as const, place: [], why: "c" },
    { term: "팔란티어", tier: "core" as const, role: "secondary" as const, place: [], why: "d" },
    { term: "2026", tier: "modifier" as const, role: "primary" as const, place: ["h2" as const], why: "e" },
  ];
  const g = groundKeywords(picked, cands, "explainer");
  assert.deepEqual(g.map((k) => [k.term, k.role]), [["규제", "secondary"], ["망분리", "primary"], ["2026", "secondary"]]);
  assert.deepEqual(g[2].place, ["title"]);      // 수식어 자리는 데이터 규칙을 따른다
  assert.match(g[1].evidence!, /질문 10개 중 8개/);
  assert.ok(groundKeywords(picked, cands, "comparison").some((k) => k.term === "팔란티어"));
  // primary가 없으면 첫 핵심 용어
  assert.equal(groundKeywords(picked.slice(0, 1), cands, "explainer")[0].role, "primary");
});

test("keywordHits finds spacing variants and respects latin word boundaries", () => {
  const body = "지식 그래프와 지식그래프는 같다. OT 보안, ROT13, #OT보안";
  const [kg, ot] = keywordHits(body, [{ term: "지식그래프", role: "primary" }, { term: "OT 보안", role: "secondary" }]);
  assert.equal(kg.count, 2);
  assert.deepEqual(kg.spans[0], [0, 6]);
  assert.equal(kg.positions[1], 8);
  assert.equal(ot.count, 2);
  const md = "---\ndescription: 망분리 규제 요약\n---\n\n# 망분리란?\n\n망분리는 망을 나눕니다.\n\n## 규제 완화\n\n#망분리";
  assert.deepEqual(keywordHits(md, [{ term: "망분리", role: "primary" }])[0].places, ["title", "lead", "meta", "tags"]);
  assert.deepEqual(keywordHits(md, [{ term: "규제 완화", role: "secondary" }])[0].places, ["h2"]);
});

test("selectKeywords drops plain English words in Korean markets but keeps acronyms", () => {
  const rows = [row("ontology", 6, { variant: "Ontology", variant_share: 1 }), row("ueba", 5, { variant: "UEBA", variant_share: 1 }), row("graphrag", 4, { variant: "GraphRAG", variant_share: 1 })];
  assert.deepEqual(selectKeywords(rows, { market: "kr_ax", stage: "tech_name" }).map((c) => c.term), ["UEBA", "GraphRAG"]);
  assert.equal(selectKeywords(rows, { market: "us_security", stage: "tech_name" }).length, 3);
});
