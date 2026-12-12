/**
 * The sign-in code's token: the right code opens it, for the address it was
 * sent to, until it runs out, and only with the server's key.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { CODE_MINUTES, checkCodeToken, codeKey, makeCodeToken } from "../lib/auth/code-token.mjs";

const key = codeKey(randomBytes(32));
const now = 1_800_000_000_000;

test("accepts the code that was sent, for that address", () => {
  const token = makeCodeToken("ana@acme.test", "042917", key, now);
  assert.ok(!token.includes("042917"), "the token does not carry the code");
  assert.equal(checkCodeToken("ana@acme.test", "042917", token, key, now + 60_000), true);
  assert.equal(checkCodeToken("Ana@Acme.test", "042917", token, key, now), true, "whatever the case");
});

test("refuses another code, another address and another key", () => {
  const token = makeCodeToken("ana@acme.test", "042917", key, now);
  assert.equal(checkCodeToken("ana@acme.test", "042918", token, key, now), false);
  assert.equal(checkCodeToken("sam@acme.test", "042917", token, key, now), false);
  assert.equal(checkCodeToken("ana@acme.test", "042917", token, codeKey(randomBytes(32)), now), false);
});

test("refuses a code that has run out, and a token whose time was changed", () => {
  const token = makeCodeToken("ana@acme.test", "042917", key, now);
  const late = now + CODE_MINUTES * 60_000 + 1;
  assert.equal(checkCodeToken("ana@acme.test", "042917", token, key, late), false);
  const stretched = `${late + 60_000}.${token.split(".")[1]}`;
  assert.equal(checkCodeToken("ana@acme.test", "042917", stretched, key, late), false);
});

test("refuses a missing or malformed token or code", () => {
  const token = makeCodeToken("ana@acme.test", "042917", key, now);
  assert.equal(checkCodeToken("ana@acme.test", "042917", undefined, key, now), false);
  assert.equal(checkCodeToken("ana@acme.test", "042917", "nonsense", key, now), false);
  assert.equal(checkCodeToken("ana@acme.test", "42917", token, key, now), false);
});
