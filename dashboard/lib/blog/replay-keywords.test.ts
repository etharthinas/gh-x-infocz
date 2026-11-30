import assert from "node:assert/strict";
import test from "node:test";
import { blockPlaces, keywordHits, kwChecks, kwRegex, markKeywords, tagFates, topicKeywords, type RKeyword } from "./replay-keywords.ts";

const K = (term: string, role: RKeyword["role"] = "secondary", tier: RKeyword["tier"] = "core", place: RKeyword["place"] = []): RKeyword => ({ term, role, tier, place, why: "" });
const md = `---
title: x
description: 생성형 AI PoC가 멈추는 이유
---

# 생성형 AI PoC가 멈추는 이유

생성형AI poc는 금융권에서 자주 멈춥니다.

## 망분리 규제는 어떻게 바뀌나

금융권 망분리 이야기. AI는 PoCs가 아니다.

## 참고 자료

- 망분리 망분리 망분리
`;

test("kwRegex: case-insensitive, Korean spacing-tolerant, latin word boundary, no injection", () => {
  assert.equal("생성형AI poc / 생성형 AI PoC".match(kwRegex("생성형 AI PoC"))?.length, 2);
  assert.equal("PoCs".match(kwRegex("PoC")), null);
  assert.equal("망분리는".match(kwRegex("망분리"))?.length, 1); // 조사
  assert.equal("a+b (c)".match(kwRegex("a+b (c)"))?.length, 1);
  assert.equal("aab".match(kwRegex("a+b")), null);
});

test("keywordHits classifies places and skips the references section", () => {
  const [p, m, f] = keywordHits(md, [K("생성형 AI PoC", "primary"), K("망분리"), K("금융권")]);
  assert.deepEqual(p.places, ["title", "lead", "meta"]);
  assert.equal(p.count, 2); // frontmatter 제외, 제목·첫 문단
  assert.deepEqual(m.places, ["h2", "body"]);
  assert.equal(m.count, 2); // 참고 자료의 3회는 세지 않는다
  assert.deepEqual(f.places, ["lead", "body"]);
});

test("kwChecks: primary placement, coverage, place targets, stuffing", () => {
  const ks = [K("생성형 AI PoC", "primary", "core", ["title", "lead"]), K("망분리", "secondary", "core", ["h2"]), K("규제 완화", "secondary", "core", ["h2"]), K("2026", "secondary", "modifier", ["title"])];
  const c = Object.fromEntries(kwChecks(md, "blog_ko", ks).map((x) => [x.key, x]));
  assert.equal(c.kw_primary.ok, true);
  assert.equal(c.kw_cover.detail, "1/2 (빠짐: 규제 완화)");
  assert.equal(c.kw_cover.ok, false);
  assert.equal(c.kw_place.detail, "1/3 (빠짐: 규제 완화→소제목, 2026→제목)");
  assert.equal(c.kw_stuffing.ok, true);
  const stuffed = "# t\n\n" + "망분리 ".repeat(10);
  assert.equal(kwChecks(stuffed, "blog_ko", [K("망분리", "primary")]).find((x) => x.key === "kw_stuffing")!.ok, false);
  assert.deepEqual(kwChecks(md, "blog_ko", []), []);
});

test("markKeywords wraps text only, longest term first", () => {
  const html = `<h1>생성형 AI PoC</h1><a href="/x?q=망분리">망분리 PoC</a>`;
  const out = markKeywords(html, [K("PoC"), K("생성형 AI PoC", "primary"), K("망분리")]);
  assert.equal(out, `<h1><mark class="kw kw-primary" data-kw="1">생성형 AI PoC</mark></h1><a href="/x?q=망분리"><mark class="kw kw-secondary" data-kw="2">망분리</mark> <mark class="kw kw-secondary" data-kw="0">PoC</mark></a>`);
});

test("tagFates: kept, split into parts, dropped, modifier excluded", () => {
  const naver = "# 제목\n\n본문\n\n태그: #생성형AI #PoC #망분리 #AX";
  const { fates, other } = tagFates(naver, [K("생성형 AI PoC", "primary"), K("망분리"), K("금융권"), K("2026", "secondary", "modifier")]);
  assert.deepEqual(fates.map((f) => f.fate), ["split", "kept", "dropped", "modifier"]);
  assert.deepEqual(fates[0].parts, ["#생성형AI", "#PoC"]);
  assert.deepEqual(other, ["#AX"]);
});

test("blockPlaces and topicKeywords", () => {
  assert.deepEqual(blockPlaces(["# T", "## A", "lead", "- x", "p", "## B"]), ["title", "h2", "lead", "body", "body", "h2"]);
  assert.deepEqual(topicKeywords({}), []);
  assert.deepEqual(topicKeywords({ keywords: [{ term: "", tier: "core" }, { term: "a", tier: "x" }, { term: "b", tier: "core", role: "primary", place: ["title", "nope"], why: "w" }] }),
    [{ term: "b", tier: "core", role: "primary", place: ["title"], why: "w" }]);
});

test("kwStat reads shares and counts from evidence", async () => {
  const { kwStat } = await import("./replay-keywords.ts");
  const s = kwStat("질문 31개 중 6개(19%)의 팬아웃 검색에 엔진이 추가 · 인용 페이지 314곳의 주제 키워드 · 이 검색 4건에 경쟁사 노출, 인포시즈 0건 · 인용 표기 '지식 그래프 생성' 100%");
  assert.deepEqual(s, { share: 19, asked: "6/31", pages: 314, compOnly: 4, variant: 100 });
  assert.equal(kwStat(undefined).share, null);
});
