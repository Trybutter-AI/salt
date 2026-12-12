/**
 * A sign-in code that nothing has to store.
 *
 * When a code is emailed, the browser that asked is handed a token: when the
 * code runs out, and a keyed digest of the address, the code and that time.
 * Checking a typed code means making the digest again and comparing. The
 * token says nothing about the code without the key, which never leaves the
 * server, so holding the token is no help in guessing; guesses are counted
 * by the sign-in form's own limits.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const CODE_MINUTES = 10;

/** A key for codes alone, made from the service's secret key. */
export function codeKey(secret) {
  return createHash("sha256").update("buyer sign-in code\n").update(secret).digest();
}

function digest(email, code, expiresAt, key) {
  return createHmac("sha256", key).update(`${email.toLowerCase()}\n${code}\n${expiresAt}`).digest("base64url");
}

export function makeCodeToken(email, code, key, now = Date.now()) {
  const expiresAt = now + CODE_MINUTES * 60 * 1000;
  return `${expiresAt}.${digest(email, code, expiresAt, key)}`;
}

export function checkCodeToken(email, code, token, key, now = Date.now()) {
  if (typeof token !== "string" || !/^\d{6}$/.test(code)) return false;
  const dot = token.indexOf(".");
  const expiresAt = Number(token.slice(0, dot));
  if (dot < 1 || !Number.isSafeInteger(expiresAt) || expiresAt < now) return false;
  const given = Buffer.from(token.slice(dot + 1));
  const wanted = Buffer.from(digest(email, code, expiresAt, key));
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
