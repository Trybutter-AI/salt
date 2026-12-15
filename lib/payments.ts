import "server-only";
import type Stripe from "stripe";
import { sql } from "./db";
import { stripe } from "./stripe";

/**
 * What a company owes Butter for a delivery, and paying it.
 *
 * Butter puts an amount on a row through the operator route
 * (`POST /api/admin/buyer-payments`); there is no price list here. The buyer
 * pays on Stripe's own Checkout page, so no card detail ever reaches this
 * app. A row is marked paid only on Stripe's word: the webhook, or the
 * session read back from Stripe when the buyer returns. Never on the address
 * the browser came back to, which anyone can type.
 */

export type PaymentStatus = "due" | "paid" | "void";

export type Payment = {
  id: number;
  description: string;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  createdAt: Date;
  paidAt: Date | null;
  receiptUrl: string | null;
  /** The work order it is for, when it is for one. */
  orderId: number | null;
};

export type PaymentRecord = Payment & { company: string };

export class PaymentError extends Error {}

type Row = Omit<Payment, "id" | "orderId"> & { id: string; orderId: string | null };

const toPayment = (r: Row): Payment => ({ ...r, id: Number(r.id), orderId: r.orderId === null ? null : Number(r.orderId), receiptUrl: safeLink(r.receiptUrl) });

/**
 * Whether buyers are shown payment: the Payment page and what an order has
 * been billed. On when `BUYER_PAYMENTS_OPEN` is `1`, so it is switched on
 * for a deployment once Stripe is set up there and a payment has been taken
 * end to end. While it is off the page is not in the sidebar, its address
 * is a 404, Pay does nothing, and the chat does not mention payment. The
 * table, the operator routes and the webhook work either way.
 */
export const PAYMENT_OPEN = process.env.BUYER_PAYMENTS_OPEN === "1";

export function canTakePayment(): boolean {
  return stripe !== null;
}

/** "$1,200.00", from the cents and currency on a row. */
export function money(amountCents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(amountCents / 100);
  } catch {
    return `${(amountCents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** Only an https link is handed to a page. */
function safeLink(url: string | null): string | null {
  return url?.startsWith("https://") ? url : null;
}

/** A company's rows that are owed or paid, newest first. A voided row is not shown. */
export async function listPayments(buyerId: number): Promise<Payment[]> {
  if (!sql) return [];
  const rows = await sql<Row[]>`
    SELECT id, description, amount_cents AS "amountCents", currency, status,
           created_at AS "createdAt", paid_at AS "paidAt", receipt_url AS "receiptUrl", order_id AS "orderId"
    FROM buyer_payments
    WHERE buyer_id = ${buyerId} AND status <> 'void'
    ORDER BY created_at DESC, id DESC
  `;
  return rows.map(toPayment);
}

export async function countDue(buyerId: number): Promise<number> {
  if (!sql) return 0;
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM buyer_payments WHERE buyer_id = ${buyerId} AND status = 'due'
  `;
  return count;
}

/**
 * Opens a Checkout page for one row this company still owes and returns its
 * address, or null when there is no such row. A page opened earlier for the
 * same row is closed first, so the row cannot be paid twice from two tabs.
 */
export async function openCheckout(
  buyer: { buyerId: number; memberId: number; email: string },
  paymentId: number,
  origin: string,
  /** The page to come back to: the Payment page, or the order the row is for. */
  back = "/payment"
): Promise<string | null> {
  if (!sql || !stripe || !Number.isInteger(paymentId)) return null;
  const [row] = await sql<{ description: string; amountCents: number; currency: string; sessionId: string | null }[]>`
    SELECT description, amount_cents AS "amountCents", currency, stripe_session_id AS "sessionId"
    FROM buyer_payments
    WHERE id = ${paymentId} AND buyer_id = ${buyer.buyerId} AND status = 'due'
  `;
  if (!row) return null;

  if (row.sessionId) {
    const earlier = await stripe.checkout.sessions.retrieve(row.sessionId).catch(() => null);
    /* Paid in another tab and not yet recorded: record it rather than charge again. */
    if (earlier?.payment_status === "paid") {
      await settle(earlier);
      return null;
    }
    if (earlier?.status === "open") await stripe.checkout.sessions.expire(row.sessionId).catch(() => null);
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: row.currency,
          unit_amount: row.amountCents,
          product_data: { name: row.description },
        },
      },
    ],
    customer_email: buyer.email,
    client_reference_id: String(paymentId),
    metadata: { payment_id: String(paymentId), member_id: String(buyer.memberId) },
    success_url: `${origin}${back}?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}${back}`,
  });
  await sql`UPDATE buyer_payments SET stripe_session_id = ${session.id} WHERE id = ${paymentId} AND status = 'due'`;
  return session.url;
}

/**
 * Marks the row a Checkout session was opened for as paid, if Stripe says the
 * money arrived. Safe to call any number of times for one session: only a row
 * still owed changes.
 */
export async function settle(session: Stripe.Checkout.Session): Promise<void> {
  if (!sql || !stripe || session.payment_status !== "paid") return;
  const paymentId = Number(session.metadata?.payment_id);
  if (!Number.isInteger(paymentId) || paymentId <= 0) return;
  const memberId = Number(session.metadata?.member_id);

  const intentId = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  let receiptUrl: string | null = null;
  if (intentId) {
    const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] }).catch(() => null);
    const charge = intent?.latest_charge;
    receiptUrl = charge && typeof charge !== "string" ? charge.receipt_url : null;
  }

  await sql`
    UPDATE buyer_payments
    SET status = 'paid', paid_at = now(), stripe_session_id = ${session.id},
        stripe_payment_intent = ${intentId}, receipt_url = ${receiptUrl},
        paid_by = (SELECT id FROM buyer_members WHERE id = ${Number.isInteger(memberId) ? memberId : null})
    WHERE id = ${paymentId} AND status = 'due'
  `;
}

/** The buyer is back from Checkout: read the session from Stripe and record what it says. */
export async function settleReturn(buyerId: number, sessionId: string): Promise<void> {
  if (!sql || !stripe || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return;
  const [owned] = await sql`
    SELECT 1 FROM buyer_payments WHERE buyer_id = ${buyerId} AND stripe_session_id = ${sessionId} AND status = 'due'
  `;
  if (!owned) return;
  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);
  if (session) await settle(session);
}

/* ── Butter's side, behind the operator route ── */

function db() {
  if (!sql) throw new PaymentError("No database.");
  return sql;
}

export async function listAllPayments(): Promise<PaymentRecord[]> {
  const rows = await db()<(Row & { company: string })[]>`
    SELECT p.id, b.name AS company, p.description, p.amount_cents AS "amountCents", p.currency, p.status,
           p.created_at AS "createdAt", p.paid_at AS "paidAt", p.receipt_url AS "receiptUrl", p.order_id AS "orderId"
    FROM buyer_payments p JOIN buyers b ON b.id = p.buyer_id
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT 500
  `;
  return rows.map((r) => ({ ...toPayment(r), receiptUrl: r.receiptUrl, company: r.company }));
}

/** Puts an amount on a company's Payment page. `company` is a buyer as Butter App names it. */
export async function requestPayment(input: {
  company: unknown;
  description: unknown;
  amountCents: unknown;
  currency?: unknown;
}): Promise<{ id: number }> {
  const company = typeof input.company === "string" ? input.company.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim().slice(0, 200) : "";
  const currency = typeof input.currency === "string" ? input.currency.trim().toLowerCase() : "usd";
  if (!company) throw new PaymentError("Say which company.");
  if (!description) throw new PaymentError("Say what the payment is for.");
  if (typeof input.amountCents !== "number" || !Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new PaymentError("amount_cents has to be a whole number of cents above zero.");
  }
  if (!/^[a-z]{3}$/.test(currency)) throw new PaymentError("currency is three letters, such as usd.");

  const buyers = await db()<{ id: string }[]>`SELECT id FROM buyers WHERE lower(name) = ${company.toLowerCase()}`;
  if (buyers.length !== 1) throw new PaymentError(buyers.length === 0 ? "No buyer with that name." : "More than one buyer has that name.");

  const [row] = await db()<{ id: string }[]>`
    INSERT INTO buyer_payments (buyer_id, description, amount_cents, currency)
    VALUES (${buyers[0].id}, ${description}, ${input.amountCents}, ${currency})
    RETURNING id
  `;
  return { id: Number(row.id) };
}

/** Withdraws a row that has not been paid. Whether there was one. */
export async function voidPayment(id: unknown): Promise<boolean> {
  if (typeof id !== "number" || !Number.isInteger(id)) throw new PaymentError("void takes a payment id.");
  const rows = await db()<{ sessionId: string | null }[]>`
    UPDATE buyer_payments SET status = 'void' WHERE id = ${id} AND status = 'due'
    RETURNING stripe_session_id AS "sessionId"
  `;
  if (rows[0]?.sessionId && stripe) await stripe.checkout.sessions.expire(rows[0].sessionId).catch(() => null);
  return rows.length > 0;
}
