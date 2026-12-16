/**
 * Checking a message that arrives for Jia before anything reads it: that the
 * provider really sent it, and that the person who wrote it is one of
 * Butter's own. No database and no network, so the tests run it as it is.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const same = (/** @type {string} */ a, /** @type {string} */ b) => {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Resend signs its webhooks the Svix way: HMAC-SHA256 over `id.timestamp.body`
 * with the base64 part of the `whsec_` secret. The header may carry several
 * signatures, each `v1,<base64>`. One older or newer than five minutes is
 * refused, so a captured delivery cannot be sent again later.
 * @param {{ secret: string, id: string | null, timestamp: string | null, signature: string | null, body: string, now?: number }} input
 */
export function signedByResend({ secret, id, timestamp, signature, body, now = Date.now() }) {
  if (!secret || !id || !timestamp || !signature) return false;
  const sent = Number(timestamp);
  if (!Number.isFinite(sent) || Math.abs(now / 1000 - sent) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    return version === "v1" && Boolean(value) && same(value, expected);
  });
}

/**
 * Twilio signs a webhook with HMAC-SHA1 over the address it called followed
 * by every posted field, name then value, in name order.
 * @param {{ authToken: string, url: string, params: Record<string, string>, signature: string | null }} input
 */
export function signedByTwilio({ authToken, url, params, signature }) {
  if (!authToken || !url || !signature) return false;
  const text = Object.keys(params).sort().reduce((all, name) => all + name + params[name], url);
  return same(signature, createHmac("sha1", authToken).update(text, "utf8").digest("base64"));
}

/** The address in `Dana Lee <dana@acme.test>`, lower case, or "". */
export function addressOf(/** @type {unknown} */ raw) {
  const text = typeof raw === "string" ? raw : "";
  const found = text.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] ?? text.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(found) ? found.toLowerCase() : "";
}

/** A phone number as Twilio sends it for WhatsApp, `whatsapp:+254...`, down to `+254...`, or "". */
export function phoneOf(/** @type {unknown} */ raw) {
  const text = (typeof raw === "string" ? raw : "").trim().replace(/^whatsapp:/i, "").replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(text) ? text : "";
}

/**
 * JIA_OWNERS: the people Jia answers, as email addresses and phone numbers
 * separated by commas. Anyone else is not answered at all.
 * @param {string | undefined} raw
 * @returns {Set<string>}
 */
export function ownersFrom(raw) {
  const owners = new Set();
  for (const part of (raw ?? "").split(",")) {
    const owner = addressOf(part) || phoneOf(part);
    if (owner) owners.add(owner);
  }
  return owners;
}

/**
 * What ties one email to the others in its conversation with Jia: the subject
 * without the Re: and Fwd: in front, so a forward and the replies under it are
 * one thread. WhatsApp has one thread for each person.
 */
export function threadOf(/** @type {unknown} */ subject) {
  let text = (typeof subject === "string" ? subject : "").trim();
  for (let was = ""; was !== text; ) {
    was = text;
    text = text.replace(/^(re|fwd?|aw|tr)\s*:\s*/i, "");
  }
  return text.toLowerCase().replace(/\s+/g, " ").slice(0, 200);
}

/** An HTML email's words, for one that came with no plain text part. */
export function textOfHtml(/** @type {unknown} */ html) {
  return (typeof html === "string" ? html : "")
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Whether the email proved it came from the address it names. A From line can
 * be typed by anyone, so one that did not pass DMARC is treated as a stranger's.
 * @param {unknown} authentication the `authentication` object Resend gives for a received email
 */
export function provenSender(authentication) {
  return Boolean(authentication && typeof authentication === "object" && /** @type {{ dmarc?: unknown }} */ (authentication).dmarc === "pass");
}

/** A WhatsApp message is at most 1,600 characters; a longer answer goes as several, cut at line ends. */
export function whatsappParts(/** @type {string} */ text, max = 1500) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > max) {
    const cut = rest.lastIndexOf("\n", max);
    const at = cut > max / 2 ? cut : max;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
