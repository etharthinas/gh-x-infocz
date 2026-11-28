import { test } from "node:test";
import assert from "node:assert/strict";
import { crossSiteWrite } from "./csrf.ts";

test("crossSiteWrite", () => {
  assert.equal(crossSiteWrite("POST", "cross-site"), true);
  assert.equal(crossSiteWrite("POST", "same-site"), true);
  assert.equal(crossSiteWrite("PATCH", "none"), true);
  assert.equal(crossSiteWrite("POST", "same-origin"), false);
  assert.equal(crossSiteWrite("POST", null), false);
  assert.equal(crossSiteWrite("GET", "cross-site"), false);
});
