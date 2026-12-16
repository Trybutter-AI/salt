import { after, type NextRequest } from "next/server";
import { answerJia, jiaOwners, replyByWhatsApp } from "../../../../lib/jia";
import { phoneOf, signedByTwilio } from "../../../../lib/jia-inbound.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const EMPTY = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
const twiml = (status = 200) => new Response(EMPTY, { status, headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" } });

/**
 * Twilio's webhook for a WhatsApp message sent to Jia's number.
 *
 * The delivery is checked against TWILIO_AUTH_TOKEN, over the address Twilio
 * was given (JIA_WHATSAPP_WEBHOOK_URL, or this site's /api/jia/whatsapp).
 * Only numbers on JIA_OWNERS are read; anyone else gets no answer.
 *
 * Twilio waits fifteen seconds and a thread takes longer to read, so this
 * answers with nothing at once and sends Jia's reply as a message after.
 * A person's messages are one thread. A picture or a file is not read.
 */
export async function POST(req: NextRequest) {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) return new Response("Endpoint disabled. Set TWILIO_AUTH_TOKEN to enable.", { status: 503 });

  const form = new URLSearchParams(await req.text());
  const params = Object.fromEntries(form.entries());
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const url = process.env.JIA_WHATSAPP_WEBHOOK_URL || `${site}/api/jia/whatsapp`;
  if (!signedByTwilio({ authToken, url, params, signature: req.headers.get("x-twilio-signature") })) {
    return new Response("Unauthorized.", { status: 401 });
  }

  const sender = /^whatsapp:/i.test(params.From ?? "") ? phoneOf(params.From) : "";
  const sid = params.MessageSid || null;
  const text = (params.Body ?? "").trim();
  if (!sender || !jiaOwners().has(sender)) return twiml();

  after(async () => {
    try {
      const body = text || (Number(params.NumMedia) > 0 ? "(A picture or file was sent, with no words. Jia cannot read those yet.)" : "");
      if (!body) return;
      const reply = await answerJia({ channel: "whatsapp", sender, thread: "", subject: "", body, externalId: sid });
      if (reply) await replyByWhatsApp(sender, reply);
    } catch (err) {
      console.error(`[jia] WhatsApp message ${sid} was not answered`, err);
    }
  });
  return twiml();
}
