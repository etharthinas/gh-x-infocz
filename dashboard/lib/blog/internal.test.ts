import { test } from "node:test";
import assert from "node:assert/strict";
import { internalAuthorized, isInternalPath } from "./internal.ts";

test("isInternalPath", () => {
  assert.equal(isInternalPath("/api/blog/internal/step"), true);
  assert.equal(isInternalPath("/api/blog/internal"), false);
  assert.equal(isInternalPath("/api/blog/topics"), false);
});

test("internalAuthorized", () => {
  assert.equal(internalAuthorized("", ""), false);
  assert.equal(internalAuthorized(null, undefined), false);
  assert.equal(internalAuthorized("x", ""), false);
  assert.equal(internalAuthorized(null, "secret"), false);
  assert.equal(internalAuthorized("secreT", "secret"), false);
  assert.equal(internalAuthorized("secret2", "secret"), false);
  assert.equal(internalAuthorized("secret", "secret"), true);
});
