import { test } from "node:test";
import assert from "node:assert/strict";
import { extractSources, finalText } from "./sources.ts";

test("citation present", () => {
  const blocks = [{ type: "text", text: "x", citations: [{ type: "web_search_result_location", url: "https://a.com", title: "A" }] }];
  assert.deepEqual(extractSources(blocks, "x"), [{ url: "https://a.com", title: "A" }]);
});
test("tool result title map + url in text", () => {
  const blocks = [{ type: "web_search_tool_result", content: [{ url: "https://b.com/p", title: "B" }] }];
  assert.deepEqual(extractSources(blocks, "see https://b.com/p"), [{ url: "https://b.com/p", title: "B" }]);
});
test("markdown link punctuation stripped", () => {
  assert.deepEqual(extractSources([], "[a](https://x.com/a)."), [{ url: "https://x.com/a", title: "https://x.com/a" }]);
});
test("dedupe, citations first", () => {
  const blocks = [{ type: "text", citations: [{ type: "web_search_result_location", url: "https://a.com", title: "A" }] }];
  const r = extractSources(blocks, "https://z.com https://a.com https://z.com");
  assert.deepEqual(r.map((s) => s.url), ["https://a.com", "https://z.com"]);
});
test("error-shaped tool result does not throw", () => {
  const blocks = [{ type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "x" } }];
  assert.deepEqual(extractSources(blocks, ""), []);
});

const T = (text: string) => ({ type: "text", text });
const tool = [{ type: "server_tool_use" }, { type: "web_search_tool_result", content: [] }];
test("finalText drops narration before last tool block", () => {
  assert.equal(finalText([T("let me search"), ...tool, T("# Doc")]), "# Doc");
});
test("finalText joins across a pause", () => {
  assert.equal(finalText([...tool, T("# Doc part1"), T(" part2")]), "# Doc part1 part2");
});
test("finalText with no tool blocks joins all", () => {
  assert.equal(finalText([T("a"), T("b")]), "ab");
});
