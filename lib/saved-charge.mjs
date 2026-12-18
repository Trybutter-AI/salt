// @ts-check
/**
 * Charging what a buyer owes to the payment method its account saved.
 *
 * Each amount is its own Stripe invoice, charged the moment it is raised, so
 * the buyer has a numbered invoice for every delivery and nothing is added up
 * across a month. The invoice is Stripe's: if the charge does not go through
 * it stays open on Stripe's page, where the buyer can pay it by hand.
 *
 * A row changes to paid only on an invoice Stripe says is paid. Everything
 * here takes the database and Stripe as arguments so it can be run against a
 * throwaway database and a stand-in for Stripe (test/saved-charge.test.mjs).
 */

/** "Visa ending 4242", from a Stripe payment method. @param {any} method */
export function methodLabel(method) {
  if (method?.card) {
    const brand = String(method.card.brand ?? "card").replace(/_/g, " ");
    return `${brand.charAt(0).toUpperCase()}${brand.slice(1)} ending ${method.card.last4}`;
  }
  if (method?.us_bank_account) {
    const bank = method.us_bank_account.bank_name;
    return `${bank ? `${bank} account` : "Bank account"} ending ${method.us_bank_account.last4}`;
  }
  return "Saved payment method";
}

/** Why a charge failed, in words a buyer can act on. @param {any} err */
export function chargeMessage(err) {
  const code = err?.code ?? err?.raw?.code;
  if (code === "authentication_required") return "The bank asked for confirmation";
  if (code === "expired_card") return "The card has expired";
  if (code === "insufficient_funds") return "Insufficient funds";
  if (code === "card_declined") return "The card was declined";
  return "The charge did not go through";
}

/**
 * Marks the row an invoice was raised for as paid, if Stripe says it is.
 * Safe to call any number of times: only a row still owed changes.
 * @param {import("postgres").Sql} sql @param {any} invoice
 */
export async function settleInvoice(sql, invoice) {
  if (!invoice?.id || invoice.status !== "paid") return false;
  const rows = await sql`
    UPDATE buyer_payments
    SET status = 'paid', paid_at = now(), charge_error = NULL,
        invoice_url = ${invoice.hosted_invoice_url ?? null},
        receipt_url = ${invoice.hosted_invoice_url ?? null}
    WHERE stripe_invoice_id = ${invoice.id} AND status = 'due'
    RETURNING id
  `;
  return rows.length > 0;
}

/**
 * Records that the charge for an invoice failed, and where it can be paid by hand.
 * @param {import("postgres").Sql} sql @param {any} invoice @param {string} message
 */
export async function failInvoice(sql, invoice, message) {
  if (!invoice?.id) return;
  await sql`
    UPDATE buyer_payments
    SET charge_error = ${message}, invoice_url = ${invoice.hosted_invoice_url ?? null}
    WHERE stripe_invoice_id = ${invoice.id} AND status = 'due'
  `;
}

/**
 * Charges one row still owed to its account's saved method.
 *
 *   none        no such row owed, or the account has saved no method
 *   paid        charged, and the row is marked paid
 *   processing  the charge is on its way (a bank debit); Stripe's webhook marks it paid
 *   failed      the charge did not go through; the invoice stays open to pay by hand
 *
 * Running it again for the same row picks the same invoice up where it was
 * left, so a retry never raises a second one.
 *
 * @param {import("postgres").Sql} sql
 * @param {import("stripe").default} stripe
 * @param {number} paymentId
 * @returns {Promise<{ charged: "none" | "paid" | "processing" | "failed", message?: string }>}
 */
export async function chargeSaved(sql, stripe, paymentId) {
  if (!Number.isInteger(paymentId)) return { charged: "none" };
  const [row] = await sql`
    SELECT p.description, p.amount_cents AS "amountCents", p.currency,
           p.stripe_invoice_id AS "invoiceId", p.stripe_session_id AS "sessionId",
           b.stripe_customer_id AS customer, b.stripe_payment_method AS method
    FROM buyer_payments p JOIN buyers b ON b.id = p.buyer_id
    WHERE p.id = ${paymentId} AND p.status = 'due'
  `;
  if (!row || !row.customer || !row.method) return { charged: "none" };

  /* A Checkout page left open for this row could take the money a second time. */
  if (row.sessionId) {
    const earlier = await stripe.checkout.sessions.retrieve(row.sessionId).catch(() => null);
    if (earlier?.payment_status === "paid") return { charged: "none" };
    if (earlier?.status === "open") await stripe.checkout.sessions.expire(row.sessionId).catch(() => null);
  }

  let invoiceId = row.invoiceId;
  if (!invoiceId) {
    /* The keys make a call repeated after a dropped answer return the first
       invoice rather than raise another. */
    const invoice = await stripe.invoices.create(
      {
        customer: row.customer,
        collection_method: "charge_automatically",
        auto_advance: false,
        default_payment_method: row.method,
        currency: row.currency,
        description: row.description,
        pending_invoice_items_behavior: "exclude",
        metadata: { payment_id: String(paymentId) },
      },
      { idempotencyKey: `buyer-payment-${paymentId}-invoice` }
    );
    await stripe.invoiceItems.create(
      { customer: row.customer, invoice: invoice.id, amount: row.amountCents, currency: row.currency, description: row.description },
      { idempotencyKey: `buyer-payment-${paymentId}-item` }
    );
    await sql`UPDATE buyer_payments SET stripe_invoice_id = ${invoice.id} WHERE id = ${paymentId} AND status = 'due'`;
    invoiceId = invoice.id;
  }

  let invoice = await stripe.invoices.retrieve(invoiceId);
  try {
    if (invoice.status === "draft") invoice = await stripe.invoices.finalizeInvoice(invoiceId, { auto_advance: false });
    if (invoice.status === "open") invoice = await stripe.invoices.pay(invoiceId, { off_session: true });
  } catch (err) {
    const message = chargeMessage(err);
    /* Read again: finalizing gives the invoice its page even when paying it failed. */
    invoice = await stripe.invoices.retrieve(invoiceId).catch(() => invoice);
    if (await settleInvoice(sql, invoice)) return { charged: "paid" };
    await failInvoice(sql, invoice, message);
    return { charged: "failed", message };
  }

  if (invoice.status === "paid") {
    await settleInvoice(sql, invoice);
    return { charged: "paid" };
  }
  /* Open with nothing refused: a bank debit that clears in a few days. */
  await sql`
    UPDATE buyer_payments SET invoice_url = ${invoice.hosted_invoice_url ?? null}, charge_error = NULL
    WHERE id = ${paymentId} AND status = 'due'
  `;
  return { charged: "processing" };
}

/**
 * Withdraws the Stripe invoice of a row Butter has voided, so it can no
 * longer be paid: a draft is deleted, an open one voided.
 * @param {import("stripe").default} stripe @param {string} invoiceId
 */
export async function withdrawInvoice(stripe, invoiceId) {
  const invoice = await stripe.invoices.retrieve(invoiceId).catch(() => null);
  if (invoice?.status === "draft") await stripe.invoices.del(invoiceId).catch(() => null);
  else if (invoice?.status === "open") await stripe.invoices.voidInvoice(invoiceId).catch(() => null);
}
