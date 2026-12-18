import "server-only";
import { sql } from "./db";
import { MemberError, addMember, saveForBuyer } from "./buyer-members";
import { ownersFrom, whatsappParts } from "./jia-inbound.mjs";
import {
  closeProposal,
  keepInbound,
  keepProposal,
  keepReply,
  orderFromProposal,
  orderHolder,
  proposalSummary,
  readDesk,
  readThread,
  recordPrice,
  takeProposal,
} from "./jia-store.mjs";
import { placeOrder } from "./orders";

/**
 * Jia, the assistant Butter's own people loop into pricing conversations.
 *
 * Someone at Butter forwards an email thread with a buyer or a seller to an
 * address at JIA_EMAIL_DOMAIN, or sends it to Jia's WhatsApp number. The two
 * routes under `app/api/jia` check the message is real and from someone on
 * JIA_OWNERS, then call `answerJia`. Nobody else is answered.
 *
 * The reading is done by the agent service (`POST /v1/jia`, a LangChain agent):
 * it is sent the thread with the market's open lines, the buyer accounts, the
 * sample room's datasets, the prices recorded so far and this person's
 * proposals still waiting, and it answers with a reply and operations. They
 * are carried out here:
 *
 * - a price somebody named goes into the price book (`jia_prices`) at once;
 * - an order or a sample room is kept as a proposal, and done only when the
 *   person answers yes in a later message. A confirmed order is placed on the
 *   buyer's account the way an owner places one, so it is on the Market in
 *   both apps. A confirmed sample room lets the buyer's address in and puts
 *   the datasets in their room.
 *
 * Jia writes only to the person who wrote to it, never to a buyer or seller.
 */

const AGENT_URL = process.env.AGENT_SERVICE_URL?.replace(/\/+$/, "");
const AGENT_TOKEN = process.env.AGENT_SERVICE_TOKEN;
const RESEND_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.JIA_EMAIL_FROM || process.env.EMAIL_FROM || "Butter <hello@updates.trybutter.ai>";
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://marketplace.trybutter.ai").replace(/\/+$/, "");

/** The domain whose mail is Jia's: anything written to an address on it. */
export const JIA_EMAIL_DOMAIN = (process.env.JIA_EMAIL_DOMAIN || "assistant.trybutter.ai").toLowerCase();

export const jiaOwners = () => ownersFrom(process.env.JIA_OWNERS);

export type JiaMessage = {
  channel: "email" | "whatsapp";
  /** An address or a phone number on JIA_OWNERS. The route has checked it. */
  sender: string;
  thread: string;
  subject: string;
  body: string;
  /** The provider's id for the message, to answer one delivered twice once. */
  externalId: string | null;
};

type Operation = Record<string, unknown> & { op?: string };

const BUSY = "I could not read this just now. Send it again in a few minutes.";

async function askAgent(payload: object): Promise<{ reply: string; operations: Operation[] } | string> {
  if (!AGENT_URL) return "Jia is not set up on this server yet: it has no agent service to ask.";
  try {
    const res = await fetch(`${AGENT_URL}/v1/jia`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(AGENT_TOKEN ? { Authorization: `Bearer ${AGENT_TOKEN}` } : {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(240_000),
    });
    if (!res.ok) {
      console.error(`[jia] agent service answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      return BUSY;
    }
    const said = (await res.json()) as { reply?: unknown; operations?: unknown };
    return {
      reply: typeof said.reply === "string" ? said.reply : "",
      operations: Array.isArray(said.operations) ? (said.operations.filter((o) => o && typeof o === "object") as Operation[]) : [],
    };
  } catch (err) {
    console.error("[jia] agent service could not be reached", err);
    return BUSY;
  }
}

/** Places a confirmed order. What happened, in a line for the person. */
type Done = { line: string; orderId?: number; failed?: boolean };

async function placeProposedOrder(payload: Record<string, unknown>, today: string): Promise<Done> {
  const db = sql!;
  const holder = await orderHolder(db, String(payload.buyer ?? ""));
  if (!holder) return { failed: true, line: `Not placed: nobody can sign in to ${String(payload.buyer)}'s account, so the order has nobody to belong to.` };
  const read = orderFromProposal(payload, today);
  if (!read.ok) return { failed: true, line: `Not placed: ${Object.values(read.errors).join(" ")}` };
  const orderId = await placeOrder({ buyerId: holder.buyerId, memberId: holder.memberId, commits: true }, read.order);
  return { orderId, line: `Placed: order ${orderId} for ${holder.name} is on the market. ${SITE}/market` };
}

/** Prepares a confirmed sample room. */
async function prepareSampleRoom(payload: Record<string, unknown>): Promise<Done> {
  try {
    const member = await addMember({
      email: payload.email,
      name: payload.name || undefined,
      company: payload.company || undefined,
      note: "Let in by Jia",
    });
    const saved = await saveForBuyer({ email: member.email, refs: payload.datasets });
    return { line: `Done: ${member.email} can sign in to the sample room, with ${saved.datasets.join(", ")} in it. ${SITE}/samples` };
  } catch (err) {
    if (err instanceof MemberError) return { failed: true, line: `Sample room not prepared: ${err.message}` };
    throw err;
  }
}

/**
 * Reads a message to Jia, carries out what Jia decided, and answers with the
 * reply to send back. Null for a message already answered.
 */
export async function answerJia(message: JiaMessage): Promise<string | null> {
  if (!sql) return "Jia is not set up on this server yet: it has no database.";
  const db = sql;
  const messageId = await keepInbound(db, message);
  if (messageId === null) return null;

  const of = { channel: message.channel, sender: message.sender, thread: message.thread };
  const desk = await readDesk(db, message.sender);
  const thread = await readThread(db, of);
  const said = await askAgent({
    channel: message.channel,
    sender: message.sender,
    subject: message.subject,
    thread,
    sample_room_url: `${SITE}/samples`,
    ...desk,
  });

  let reply: string;
  if (typeof said === "string") {
    reply = said;
  } else {
    const outcomes: string[] = [];
    for (const op of said.operations) {
      try {
        if (op.op === "record_price") {
          const refused = await recordPrice(db, messageId, op);
          if (refused) outcomes.push(`Not recorded: ${refused}.`);
        } else if (op.op === "propose_order" || op.op === "propose_sample_room") {
          const { op: _, ...payload } = op;
          await keepProposal(db, { sender: message.sender, messageId, kind: op.op === "propose_order" ? "order" : "sample_room", payload });
        } else if (op.op === "confirm" || op.op === "drop") {
          const taken = await takeProposal(db, {
            sender: message.sender,
            id: Number(op.proposal),
            beforeMessage: messageId,
            as: op.op === "confirm" ? "done" : "dropped",
          });
          if (!taken) {
            outcomes.push("Nothing was waiting under that answer, so nothing was done.");
          } else if (op.op === "drop") {
            outcomes.push(`Dropped: ${proposalSummary(taken.kind, taken.payload)}.`);
          } else {
            const done = taken.kind === "order" ? await placeProposedOrder(taken.payload, desk.today) : await prepareSampleRoom(taken.payload);
            await closeProposal(db, taken.id, { failed: done.failed, outcome: done.line, orderId: done.orderId ?? null });
            outcomes.push(done.line);
          }
        }
      } catch (err) {
        console.error(`[jia] ${String(op.op)} failed`, err);
        outcomes.push(`Something went wrong carrying out part of this (${String(op.op).replace(/_/g, " ")}). Nothing was changed by it.`);
      }
    }
    reply = [said.reply.trim(), ...outcomes].filter(Boolean).join("\n\n");
  }

  await keepReply(db, { ...of, subject: message.subject, body: reply });
  return reply;
}

/** Sends Jia's answer to an email, as a reply in the same conversation. */
export async function replyByEmail(input: { to: string; jiaAddress: string; subject: string; messageId: string | null; text: string }): Promise<void> {
  if (!RESEND_KEY) {
    console.info(`[jia] email not configured; would have answered ${input.to}:\n${input.text}`);
    return;
  }
  const subject = /^re:/i.test(input.subject) ? input.subject : `Re: ${input.subject || "your message"}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM.replace(/^[^<]*</, "Jia <"),
      to: [input.to],
      /* An answer to this goes back to Jia, whatever address the sender is. */
      reply_to: input.jiaAddress,
      subject,
      text: input.text,
      ...(input.messageId ? { headers: { "In-Reply-To": input.messageId, References: input.messageId } } : {}),
    }),
  });
  if (!res.ok) console.error(`[jia] answer not sent to ${input.to}: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** Fetches the words of an email Resend received; the webhook carries none. */
export async function receivedEmail(id: string): Promise<{ text: string; html: string; subject: string; messageId: string | null; authentication: unknown } | null> {
  if (!RESEND_KEY) return null;
  const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${RESEND_KEY}` },
  });
  if (!res.ok) {
    console.error(`[jia] received email ${id} could not be read: ${res.status}`);
    return null;
  }
  const email = (await res.json()) as Record<string, unknown>;
  const text = (name: string) => (typeof email[name] === "string" ? (email[name] as string) : "");
  return { text: text("text"), html: text("html"), subject: text("subject"), messageId: text("message_id") || null, authentication: email.authentication };
}

/** Sends Jia's answer on WhatsApp, in as many messages as it takes. */
export async function replyByWhatsApp(to: string, text: string): Promise<void> {
  const account = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.JIA_WHATSAPP_FROM;
  if (!account || !token || !from) {
    console.info(`[jia] WhatsApp not configured; would have answered ${to}:\n${text}`);
    return;
  }
  for (const part of whatsappParts(text)) {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${account}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ From: `whatsapp:${from}`, To: `whatsapp:${to}`, Body: part }),
    });
    if (!res.ok) {
      console.error(`[jia] WhatsApp answer not sent: ${res.status} ${(await res.text()).slice(0, 200)}`);
      return;
    }
  }
}
