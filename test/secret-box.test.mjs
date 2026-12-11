/**
 * Sealing a buyer's access details: what goes in comes out, only with the
 * same key, and a changed value is refused rather than read.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { open, seal, secretKey } from "../lib/secret-box.mjs";

const key = randomBytes(32);

test("opens what it sealed", () => {
  const secret = { accessKeyId: "AKIAEXAMPLE", secretAccessKey: "not-a-real-key" };
  const sealed = seal(secret, key);
  assert.ok(!sealed.includes("not-a-real-key"), "the sealed text does not carry the secret");
  assert.deepEqual(open(sealed, key), secret);
});

test("seals the same value differently each time", () => {
  assert.notEqual(seal({ a: 1 }, key), seal({ a: 1 }, key));
});

test("refuses another key and a changed value", () => {
  const sealed = seal({ sasToken: "sig=abc" }, key);
  assert.throws(() => open(sealed, randomBytes(32)));
  const parts = sealed.split(".");
  parts[3] = Buffer.from("tampered").toString("base64");
  assert.throws(() => open(parts.join("."), key));
  assert.throws(() => open("plain text", key));
});

test("takes a key only when it is 32 bytes of base64", () => {
  assert.equal(secretKey({}), null);
  assert.equal(secretKey({ BUYER_SECRETS_KEY: "short" }), null);
  assert.equal(secretKey({ BUYER_SECRETS_KEY: key.toString("base64") })?.length, 32);
});
