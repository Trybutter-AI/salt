import { after, type NextRequest } from "next/server";
import { json } from "../../../../lib/admin-token";
import { JIA_EMAIL_DOMAIN, answerJia, jiaOwners, receivedEmail, replyByEmail } from "../../../../lib/jia";
import { addressOf, provenSender, signedByResend, textOfHtml, threadOf } from "../../../../lib/jia-inbound.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Resend's webhook for mail received at Jia's domain (`email.received`).
 *
 * The delivery is checked against RESEND_WEBHOOK_SECRET; with none set the
 * route answers 503. Mail is read only when it was written to an address at
 * JIA_EMAIL_DOMAIN by someone on JIA_OWNERS whose message passed DMARC, since
 * a From line alone can be typed by anyone. Everything else is dropped with
 * no answer, so the address tells a stranger nothing.
 *
 * The webhook carries no words, and reading a thread takes longer than a
 * webhook waits, so this answers at once and does the work after.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return json({ error: "Endpoint disabled. Set RESEND_WEBHOOK_SECRET to enable." }, 503);

  const body = await req.text();
  const signed = signedByResend({
    secret,
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
    body,
  });
  if (!signed) return json({ error: "Unauthorized." }, 401);

  let event: { type?: unknown; data?: Record<string, unknown> };
  try {
    event = JSON.parse(body);
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  const data = event.data;
  if (event.type !== "email.received" || !data || typeof data.email_id !== "string") return json({ ok: true });

  const emailId = data.email_id;
  const sender = addressOf(data.from);
  const recipients = [data.to, data.cc, data.received_for].flatMap((list) => (Array.isArray(list) ? list : [])).map(addressOf);
  const jiaAddress = recipients.find((address) => address.endsWith(`@${JIA_EMAIL_DOMAIN}`));
  if (!jiaAddress || !sender || !jiaOwners().has(sender)) return json({ ok: true });

  after(async () => {
    try {
      const email = await receivedEmail(emailId);
      if (!email) return;
      if (!provenSender(email.authentication) && process.env.JIA_ALLOW_UNPROVEN_SENDER !== "1") {
        console.warn(`[jia] email ${emailId} names an owner but did not pass DMARC; not read`);
        return;
      }
      const subject = email.subject || (typeof data.subject === "string" ? data.subject : "");
      const text = (email.text || textOfHtml(email.html)).trim();
      if (!text) return;
      const reply = await answerJia({ channel: "email", sender, thread: threadOf(subject), subject, body: text, externalId: emailId });
      if (reply) await replyByEmail({ to: sender, jiaAddress, subject, messageId: email.messageId, text: reply });
    } catch (err) {
      console.error(`[jia] email ${emailId} was not answered`, err);
    }
  });
  return json({ ok: true });
}
