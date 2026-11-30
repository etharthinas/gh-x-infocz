import assert from "node:assert/strict";
import test from "node:test";
import { addUsage, costUsd, ZERO } from "./usage.ts";

test("sums turns and prices tokens and searches", () => {
  const u = addUsage(addUsage(ZERO, { input_tokens: 1000, output_tokens: 500, server_tool_use: { web_search_requests: 2 } }), { cache_read_input_tokens: 10000 });
  assert.deepEqual(u, { input: 1000, output: 500, cache_write: 0, cache_read: 10000, searches: 2 });
  // opus: 1000*4 + 10000*0.2 + 500*20 = 16000 / 1e6 = 0.016 + 0.02 searches
  assert.equal(costUsd("claude-opus-5-5", u), 0.036);
  assert.equal(costUsd("unknown", u), 0);
});
