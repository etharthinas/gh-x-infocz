import assert from "node:assert/strict";
import test from "node:test";
import { retryDropped } from "./pgretry.ts";

test("retries dropped connections, then succeeds", async () => {
  let n = 0;
  const r = await retryDropped(async () => { if (++n < 3) throw Object.assign(new Error("x"), { code: "CONNECTION_CLOSED" }); return "ok"; }, 3, 1);
  assert.equal(r, "ok"); assert.equal(n, 3);
});

test("does not retry other errors", async () => {
  let n = 0;
  await assert.rejects(retryDropped(async () => { n++; throw Object.assign(new Error("x"), { code: "42P01" }); }, 3, 1));
  assert.equal(n, 1);
});
