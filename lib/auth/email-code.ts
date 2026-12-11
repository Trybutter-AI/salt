import "server-only";
import { randomInt } from "node:crypto";

/**
 * A six digit code sent to an email address, through Twilio Verify.
 *
 * Twilio makes the code, sends it, keeps it and checks it, with its own
 * expiry and its own cap on wrong guesses, so nothing here stores one. The
 * Verify service needs an email integration attached in the Twilio console.
 *
 * With Twilio not set up, a development server makes its own code, keeps it
 * in memory and hands it back to show on screen. Production never does: there
 * the form says codes cannot be sent.
 */

const ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const API_KEY_SID = process.env.TWILIO_API_KEY_SID;
const API_KEY_SECRET = process.env.TWILIO_API_KEY_SECRET;
const SERVICE_SID = process.env.TWILIO_VERIFY_SERVICE_SID;

export function isEmailCodeConfigured(): boolean {
  return Boolean(ACCOUNT_SID && API_KEY_SID && API_KEY_SECRET && SERVICE_SID);
}

const DEV = process.env.NODE_ENV !== "production";
const DEV_TTL_MS = 10 * 60 * 1000;
const devCodes = new Map<string, { code: string; expiresAt: number; tries: number }>();

export type CodeSent = { ok: true; devCode?: string } | { ok: false; reason: string };
export type CodeChecked = { ok: true } | { ok: false; reason: string };

async function twilio(path: string, body: Record<string, string>) {
  const res = await fetch(`https://verify.twilio.com/v2/Services/${SERVICE_SID}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${API_KEY_SID}:${API_KEY_SECRET}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body),
  });
  return { status: res.status, payload: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}

export async function sendEmailCode(email: string): Promise<CodeSent> {
  if (!isEmailCodeConfigured()) {
    if (!DEV) return { ok: false, reason: "Codes can't be sent right now. Sign in with Google." };
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    devCodes.set(email, { code, expiresAt: Date.now() + DEV_TTL_MS, tries: 0 });
    return { ok: true, devCode: code };
  }
  try {
    const { status, payload } = await twilio("Verifications", { To: email, Channel: "email" });
    if (status >= 400) {
      console.error(`[buyer sign-in] code not sent: ${String(payload?.message ?? status)}`);
      return { ok: false, reason: "The code could not be sent. Try again in a minute." };
    }
    return { ok: true };
  } catch (err) {
    console.error("[buyer sign-in] code not sent", err);
    return { ok: false, reason: "The code could not be sent. Try again in a minute." };
  }
}

export async function checkEmailCode(email: string, code: string): Promise<CodeChecked> {
  const wrong = { ok: false as const, reason: "That code did not work. Check it, or ask for a new one." };
  if (!/^\d{6}$/.test(code)) return wrong;

  if (!isEmailCodeConfigured()) {
    if (!DEV) return wrong;
    const held = devCodes.get(email);
    if (!held || held.expiresAt < Date.now() || held.tries >= 5) return wrong;
    held.tries += 1;
    if (held.code !== code) return wrong;
    devCodes.delete(email);
    return { ok: true };
  }
  try {
    const { status, payload } = await twilio("VerificationCheck", { To: email, Code: code });
    /* 404 is a code that ran out or was already used. */
    if (status >= 400 || payload?.status !== "approved") return wrong;
    return { ok: true };
  } catch (err) {
    console.error("[buyer sign-in] code not checked", err);
    return { ok: false, reason: "The code could not be checked. Try again in a minute." };
  }
}
