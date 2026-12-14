import assert from "node:assert/strict";
import { test } from "node:test";

test("internal link check: broken links fail, originals need one link", async () => {
  const { linkChecks } = await import("./check.ts");
  const lib = ["https://blog.infocz.ai/a", "https://blog.infocz.ai/b", "https://blog.infocz.ai/c"];
  assert.equal(linkChecks("# T\n\n[a](https://blog.infocz.ai/a)", "blog_ko", lib)[0].ok, true);
  assert.equal(linkChecks("# T\n\n[x](https://blog.infocz.ai/x)", "blog_ko", lib)[0].ok, false);
  assert.equal(linkChecks("# T\n\n본문", "blog_ko", lib)[0].ok, false);
  assert.equal(linkChecks("본문", "linkedin", lib)[0].ok, true);
  assert.deepEqual(linkChecks("본문", "blog_ko"), []);
});
