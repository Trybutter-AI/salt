import "server-only";
import type Stripe from "stripe";
import { sql } from "./db";
import { stripe } from "./stripe";
import { chargeSaved, failInvoice, methodLabel, settleInvoice, withdrawInvoice } from "./saved-charge.mjs";

/**
 * What a company owes Butter for a delivery, and paying it.
 *
 * Butter puts an amount on a row through the operator route
 * (`POST /api/admin/buyer-payments`); there is no price list here. The buyer
 * pays on Stripe's own Checkout page, so no card detail ever reaches this
 * app. A row is marked paid only on Stripe's word: the webhook, or the
 * session read back from Stripe when the buyer returns. Never on the address
 * the browser came back to, which anyone can type.
 *
 * An account that has saved a payment method is not asked to do that: each
 * amount is raised as a Stripe invoice and charged to the method as Butter
 * writes the row (lib/saved-charge.mjs). A row whose charge failed keeps its
 * invoice, and Pay opens Stripe's page for it.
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
  /** Stripe's page for the invoice raised for it, when it was charged to a saved method. */
  invoiceUrl: string | null;
  /** Why the charge to the saved method did not go through. Null when none failed. */
  chargeError: string | null;
};

export type PaymentRecord = Payment & { company: string };

export class PaymentError extends Error {}

type Row = Omit<Payment, "id" | "orderId"> & { id: string; orderId: string | null };

const toPayment = (r: Row): Payment => ({ ...r, id: Number(r.id), orderId: r.orderId === null ? null : Number(r.orderId), receiptUrl: safeLink(r.receiptUrl), invoiceUrl: safeLink(r.invoiceUrl) });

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
           created_at AS "createdAt", paid_at AS "paidAt", receipt_url AS "receiptUrl", order_id AS "orderId",
           invoice_url AS "invoiceUrl", charge_error AS "chargeError"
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
  const [row] = await sql<{ description: string; amountCents: number; currency: string; sessionId: string | null; invoiceId: string | null }[]>`
    SELECT description, amount_cents AS "amountCents", currency, stripe_session_id AS "sessionId", stripe_invoice_id AS "invoiceId"
    FROM buyer_payments
    WHERE id = ${paymentId} AND buyer_id = ${buyer.buyerId} AND status = 'due'
  `;
  if (!row) return null;

  /* Already raised as an invoice: it is paid on Stripe's page for it, never a second time here. */
  if (row.invoiceId) {
    const invoice = await stripe.invoices.retrieve(row.invoiceId).catch(() => null);
    if (await settleInvoice(sql, invoice)) return null;
    return safeLink(invoice?.hosted_invoice_url ?? null);
  }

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

/* ── The saved payment method ── */

export type SavedMethod = { label: string; savedAt: Date | null };

/** The method an account has saved, or null. */
export async function savedMethod(buyerId: number): Promise<SavedMethod | null> {
  if (!sql) return null;
  const [row] = await sql<{ label: string | null; savedAt: Date | null }[]>`
    SELECT payment_method_label AS label, payment_method_saved_at AS "savedAt"
    FROM buyers WHERE id = ${buyerId} AND stripe_payment_method IS NOT NULL
  `;
  return row ? { label: row.label ?? "Saved payment method", savedAt: row.savedAt } : null;
}

/**
 * Opens Stripe's page for saving a card or bank account against the account,
 * and returns its address. Nothing is charged there. The account becomes a
 * Stripe customer the first time, and keeps that one.
 */
export async function openMethodSetup(
  buyer: { buyerId: number; memberId: number; email: string; company: string | null },
  origin: string
): Promise<string | null> {
  if (!sql || !stripe) return null;
  const [account] = await sql<{ customer: string | null }[]>`SELECT stripe_customer_id AS customer FROM buyers WHERE id = ${buyer.buyerId}`;
  if (!account) return null;

  let customer = account.customer;
  if (!customer) {
    const created = await stripe.customers.create(
      { name: buyer.company ?? undefined, email: buyer.email, metadata: { buyer_id: String(buyer.buyerId) } },
      { idempotencyKey: `buyer-${buyer.buyerId}-customer` }
    );
    /* Two people saving at once: whoever wrote first is the customer both use. */
    const [kept] = await sql<{ customer: string }[]>`
      UPDATE buyers SET stripe_customer_id = COALESCE(stripe_customer_id, ${created.id}) WHERE id = ${buyer.buyerId}
      RETURNING stripe_customer_id AS customer
    `;
    customer = kept.customer;
  }

  const session = await stripe.checkout.sessions.create({
    mode: "setup",
    customer,
    /* With no list of method types, Stripe offers what the account has switched on. */
    currency: "usd",
    metadata: { buyer_id: String(buyer.buyerId), member_id: String(buyer.memberId) },
    success_url: `${origin}/payment?method={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/payment`,
  });
  return session.url;
}

/**
 * Keeps the method a finished setup session saved: it becomes the customer's
 * default for invoices, and the account's row names it. Safe to call any
 * number of times for one session.
 */
export async function saveMethod(session: Stripe.Checkout.Session): Promise<void> {
  if (!sql || !stripe || session.mode !== "setup" || session.status !== "complete") return;
  const buyerId = Number(session.metadata?.buyer_id);
  const memberId = Number(session.metadata?.member_id);
  const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
  const intentId = typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent?.id;
  if (!Number.isInteger(buyerId) || !customer || !intentId) return;

  const intent = await stripe.setupIntents.retrieve(intentId, { expand: ["payment_method"] });
  const method = intent.payment_method;
  if (intent.status !== "succeeded" || !method || typeof method === "string") return;

  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: method.id } });
  /* Only the account this customer was made for takes the method. */
  await sql`
    UPDATE buyers
    SET stripe_payment_method = ${method.id}, payment_method_label = ${methodLabel(method)},
        payment_method_saved_at = now(),
        payment_method_saved_by = (SELECT id FROM buyer_members WHERE id = ${Number.isInteger(memberId) ? memberId : null})
    WHERE id = ${buyerId} AND stripe_customer_id = ${customer}
  `;
}

/** The buyer is back from saving a method: read the session from Stripe and keep what it says. */
export async function saveMethodReturn(buyerId: number, sessionId: string): Promise<void> {
  if (!sql || !stripe || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return;
  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);
  if (session && Number(session.metadata?.buyer_id) === buyerId) await saveMethod(session);
}

/** Forgets the account's saved method, here and at Stripe. What is owed afterwards is paid by hand. */
export async function removeMethod(buyerId: number): Promise<void> {
  if (!sql) return;
  const rows = await sql<{ method: string | null }[]>`
    UPDATE buyers b
    SET stripe_payment_method = NULL, payment_method_label = NULL, payment_method_saved_at = NULL, payment_method_saved_by = NULL
    FROM (SELECT id, stripe_payment_method AS method FROM buyers WHERE id = ${buyerId} FOR UPDATE) was
    WHERE b.id = was.id
    RETURNING was.method
  `;
  if (rows[0]?.method && stripe) await stripe.paymentMethods.detach(rows[0].method).catch(() => null);
}

export type ChargeOutcome = Awaited<ReturnType<typeof chargeSaved>>;

/**
 * Charges a row still owed to its account's saved method, as its own Stripe
 * invoice. `none` when the account has saved none, or Stripe is not set up:
 * the row then waits on the Payment page as it always has.
 */
export async function chargeNow(paymentId: number): Promise<ChargeOutcome> {
  if (!sql || !stripe) return { charged: "none" };
  try {
    return await chargeSaved(sql, stripe, paymentId);
  } catch (err) {
    /* Stripe unreachable or refusing the call itself. The row is still owed and can be charged again. */
    console.error("[buyer payment] saved method not charged", err);
    return { charged: "failed", message: "Stripe did not answer" };
  }
}

/** Stripe's word on an invoice: paid, or its charge failed. */
export async function invoicePaid(invoice: Stripe.Invoice): Promise<void> {
  if (sql) await settleInvoice(sql, invoice);
}
export async function invoiceFailed(invoice: Stripe.Invoice): Promise<void> {
  if (sql) await failInvoice(sql, invoice, "The charge did not go through");
}

/* ── Butter's side, behind the operator route ── */

function db() {
  if (!sql) throw new PaymentError("No database.");
  return sql;
}

export async function listAllPayments(): Promise<PaymentRecord[]> {
  const rows = await db()<(Row & { company: string })[]>`
    SELECT p.id, b.name AS company, p.description, p.amount_cents AS "amountCents", p.currency, p.status,
           p.created_at AS "createdAt", p.paid_at AS "paidAt", p.receipt_url AS "receiptUrl", p.order_id AS "orderId",
           p.invoice_url AS "invoiceUrl", p.charge_error AS "chargeError"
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
  const rows = await db()<{ sessionId: string | null; invoiceId: string | null }[]>`
    UPDATE buyer_payments SET status = 'void' WHERE id = ${id} AND status = 'due'
    RETURNING stripe_session_id AS "sessionId", stripe_invoice_id AS "invoiceId"
  `;
  if (rows[0]?.sessionId && stripe) await stripe.checkout.sessions.expire(rows[0].sessionId).catch(() => null);
  if (rows[0]?.invoiceId && stripe) await withdrawInvoice(stripe, rows[0].invoiceId);
  return rows.length > 0;
}
