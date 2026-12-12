import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { secretKey } from "../secret-box.mjs";
import { CODE_MINUTES, checkCodeToken, codeKey, makeCodeToken } from "./code-token.mjs";

/**
 * A six digit code emailed to an address, to prove whoever is signing in
 * owns it. Sent through Resend from the address the seller app's email comes
 * from, so a buyer sees one Butter sender.
 *
 * Nothing stores the code: the browser that asked holds a token it cannot
 * read (see code-token.mjs), kept in a cookie by the sign-in form.
 *
 * With no Resend key, a development server hands the code back to show on
 * screen. Production never does: there the form says codes cannot be sent.
 */

const API_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM || "Butter <hello@updates.trybutter.ai>";
const REPLY_TO = process.env.EMAIL_REPLY_TO || undefined;
const DEV = process.env.NODE_ENV !== "production";

/* Production signs with the service's secret key. A development server with
   none makes one that lasts until it restarts. */
const configured = secretKey(process.env);
const KEY = configured ? codeKey(configured) : DEV ? codeKey(randomBytes(32)) : null;

export type CodeSent = { ok: true; token: string; devCode?: string } | { ok: false; reason: string };

const UNAVAILABLE = "Codes can't be sent right now. Sign in with Google.";
const NOT_SENT = "The code could not be sent. Try again in a minute.";

export async function sendEmailCode(email: string): Promise<CodeSent> {
  if (!KEY) return { ok: false, reason: UNAVAILABLE };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const token = makeCodeToken(email, code, KEY);

  if (!API_KEY) return DEV ? { ok: true, token, devCode: code } : { ok: false, reason: UNAVAILABLE };

  const tail = `It works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email.`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [email],
        ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
        subject: "Your Butter log-in code",
        text: `Your Butter log-in code is ${code}.\n\n${tail}`,
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#11110f">
  <p style="margin:0 0 12px;font-size:15px">Your Butter log-in code is</p>
  <p style="margin:0 0 16px;font-size:30px;font-weight:700;letter-spacing:4px">${code}</p>
  <p style="margin:0;font-size:13px;line-height:1.55;color:#6b6860">${tail}</p>
</div>`,
      }),
    });
    if (!res.ok) {
      console.error(`[buyer sign-in] code not sent: ${res.status} ${(await res.text()).slice(0, 200)}`);
      return { ok: false, reason: NOT_SENT };
    }
    return { ok: true, token };
  } catch (err) {
    console.error("[buyer sign-in] code not sent", err);
    return { ok: false, reason: NOT_SENT };
  }
}

/** Whether `code` is the one sent to `email` when `token` was handed out. */
export function checkEmailCode(email: string, code: string, token: string | undefined): boolean {
  return KEY !== null && checkCodeToken(email, code, token, KEY);
}
