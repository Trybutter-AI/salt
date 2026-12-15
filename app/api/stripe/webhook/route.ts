import { NextResponse, type NextRequest } from "next/server";
import { invoiceFailed, invoicePaid, saveMethod, settle } from "../../../../lib/payments";
import { stripe } from "../../../../lib/stripe";

/**
 * Stripe telling this app a Checkout page was paid, a payment method was
 * saved, or an invoice charged to a saved method was paid or refused. This is
 * what marks a payment paid when the buyer closes the tab before coming back,
 * and when a bank debit clears days later.
 *
 * The body is checked against `STRIPE_WEBHOOK_SECRET` before anything is
 * believed. With no secret set the route is off.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: "Not set up." }, { status: 503 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Not signed." }, { status: 400 });

  let event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "Bad signature." }, { status: 400 });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    /* A session either took a payment or saved a method; each reads only its own kind. */
    await settle(event.data.object);
    await saveMethod(event.data.object);
  }
  if (event.type === "invoice.paid") await invoicePaid(event.data.object);
  if (event.type === "invoice.payment_failed") await invoiceFailed(event.data.object);
  return NextResponse.json({ received: true });
}
