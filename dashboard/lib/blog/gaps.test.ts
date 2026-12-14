import { strict as assert } from "node:assert";
import { test } from "node:test";
import { gapOf, type Gap } from "./types.ts";

const g = (topic: string, qs: string[]): Gap => ({ market: "kr_ax", stage: "problem", topic, responses: 100, mention_rate: 0, top_domains: [], sample_queries: qs });

test("gapOf matches a topic to the gap whose sample query it copied", () => {
  const gaps = [g("ontology", ["온톨로지란?"]), g("graphrag", ["GraphRAG 차이"])];
  assert.deepEqual(gapOf(["x", "GraphRAG 차이"], gaps), { market: "kr_ax", stage: "problem", topic: "graphrag" });
  assert.equal(gapOf(["없는 질문"], gaps), undefined);
});
