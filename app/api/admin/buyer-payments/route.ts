import type { NextRequest } from "next/server";
import { json, refusal } from "../../../../lib/admin-token";
import { PaymentError, chargeNow, listAllPayments, requestPayment, voidPayment } from "../../../../lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every amount Butter has asked a buyer for, and whether it was paid. */
export async function GET(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;
  try {
    return json({ payments: await listAllPayments() });
  } catch (err) {
    if (err instanceof PaymentError) return json({ error: err.message }, 500);
    throw err;
  }
}

/**
 * Butter's changes to what a buyer owes. One of:
 *
 *   { "request": { "company": "Acme Robotics", "description": "Delivery, 120 hours of kitchen video",
 *                  "amount_cents": 1200000, "currency"?: "usd" } }
 *       puts the amount on the company's Payment page, and charges it at once to a saved payment method
 *   { "charge": 12 }   charges an unpaid row to the saved method again, after a charge that failed
 *   { "void": 12 }   withdraws a row that has not been paid
 */
export async function POST(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Send a JSON object." }, 400);

  try {
    if ("request" in body && body.request && typeof body.request === "object") {
      const r = body.request;
      const asked = await requestPayment({ company: r.company, description: r.description, amountCents: r.amount_cents, currency: r.currency });
      return json({ ok: true, ...asked, charge: await chargeNow(asked.id) });
    }
    if ("charge" in body) {
      if (typeof body.charge !== "number") return json({ error: "charge takes a payment id." }, 400);
      return json({ ok: true, charge: await chargeNow(body.charge) });
    }
    if ("void" in body) {
      return (await voidPayment(body.void)) ? json({ ok: true }) : json({ error: "No unpaid payment with that id." }, 404);
    }
  } catch (err) {
    if (err instanceof PaymentError) return json({ error: err.message }, 400);
    throw err;
  }
  return json({ error: "Send request, charge or void." }, 400);
}
