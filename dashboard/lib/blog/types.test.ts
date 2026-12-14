import assert from "node:assert/strict";
import test from "node:test";
import { deriveLang } from "./types.ts";

test("derive language follows target, LinkedIn follows source", () => {
  assert.equal(deriveLang("blog_en", "blog_ko"), "en");
  assert.equal(deriveLang("blog_ko", "blog_en"), "ko");
  assert.equal(deriveLang("naver", "blog_en"), "ko");
  assert.equal(deriveLang("linkedin", "blog_en"), "en");
  assert.equal(deriveLang("linkedin", "blog_ko"), "ko");
});
