import type { NextRequest } from "next/server";
import { json, refusal } from "../../../../lib/admin-token";
import { chargeNow } from "../../../../lib/payments";
import { OrderError, billOrder, closeOrder, linkWork, listAllOrders, quoteOrder } from "../../../../lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every work order buyers have placed, with its progress and what has been billed. */
export async function GET(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;
  try {
    return json({ orders: await listAllOrders() });
  } catch (err) {
    if (err instanceof OrderError) return json({ error: err.message }, 500);
    throw err;
  }
}

/**
 * Butter's side of a work order. One of:
 *
 *   { "quote": { "order": 7, "rate_cents_per_hour": 1200, "note"?: "...", "agreement_url"?: "https://..." } }
 *       puts a price on the order for the buyer to accept, or changes it until they have
 *   { "link": { "order": 7, "contract": 345 } }
 *       names a work order in Butter App as collecting for it; its footage then counts on the buyer's page
 *   { "unlink": { "order": 7, "contract": 345 } }
 *   { "bill": { "order": 7, "hours"?: 40, "amount_cents"?: 48000, "description"?: "..." } }
 *       asks the buyer to pay: with only `order`, every delivered hour not yet billed, at the order's price.
 *       An account that has saved a payment method is invoiced and charged at once; the answer's
 *       `charge` is none, paid, processing or failed
 *   { "complete": 7 }   the order is finished
 *   { "cancel": 7 }     the order is called off
 */
export async function POST(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Send a JSON object." }, 400);
  const part = (key: string) => (body[key] && typeof body[key] === "object" ? body[key] : null);

  try {
    const quote = part("quote");
    if (quote) {
      await quoteOrder({ order: quote.order, centsPerHour: quote.rate_cents_per_hour, note: quote.note, agreementUrl: quote.agreement_url });
      return json({ ok: true });
    }
    const link = part("link") ?? part("unlink");
    if (link) {
      await linkWork({ order: link.order, contract: link.contract, remove: "unlink" in body });
      return json({ ok: true });
    }
    const bill = part("bill");
    if (bill) {
      const billed = await billOrder({ order: bill.order, hours: bill.hours, amountCents: bill.amount_cents, description: bill.description });
      /* An account with a saved method is charged there and then; `charge` says how that went. */
      return json({ ok: true, ...billed, charge: await chargeNow(billed.id) });
    }
    if ("complete" in body) {
      await closeOrder(body.complete, "complete");
      return json({ ok: true });
    }
    if ("cancel" in body) {
      await closeOrder(body.cancel, "cancelled");
      return json({ ok: true });
    }
  } catch (err) {
    if (err instanceof OrderError) return json({ error: err.message }, 400);
    throw err;
  }
  return json({ error: "Send quote, link, unlink, bill, complete or cancel." }, 400);
}
