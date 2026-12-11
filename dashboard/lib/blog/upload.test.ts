import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUpload } from "./upload.ts";

const img = { media_type: "image/jpeg", data: "QUJD" };
test("parseUpload", () => {
  assert.deepEqual(parseUpload({ note: "GOS", images: [img], channels: ["blog_ko", "blog_en", "blog_ko"] }),
    { note: "GOS", images: [img], channels: ["blog_ko", "blog_en"] });
  assert.ok("error" in parseUpload({ note: "", images: [], channels: ["blog_ko"] }));
  assert.ok("error" in parseUpload({ note: "x", channels: [] }));
  assert.ok("error" in parseUpload({ note: "x", channels: ["naver"] }));
  assert.ok("error" in parseUpload({ images: [{ media_type: "image/gif", data: "QUJD" }], channels: ["blog_ko"] }));
  assert.ok("error" in parseUpload({ images: [{ media_type: "image/jpeg", data: "<script>" }], channels: ["blog_ko"] }));
});
