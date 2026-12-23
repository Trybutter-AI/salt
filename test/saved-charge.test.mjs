/**
 * Charging what a buyer owes to its saved payment method: one Stripe invoice
 * per row, a row marked paid only on an invoice Stripe says is paid, and a
 * retry that never raises a second invoice.
 *
 * The queries are the real ones (`lib/saved-charge.mjs`), run against the
 * migrations. Stripe is a stand-in that keeps invoices in memory and can be
 * told to refuse a charge. Requires a throwaway Postgres in `DATABASE_URL`.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { after, before, test } from "node:test";
import postgres from "postgres";
import { chargeMessage, chargeSaved, failInvoice, methodLabel, settleInvoice, withdrawInvoice } from "../lib/saved-charge.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required. Point it at a throwaway Postgres.");
if (!/test/i.test(decodeURIComponent(new URL(url).pathname))) {
  throw new Error("Refusing to run: DATABASE_URL is not named like a test database, and this drops the public schema.");
}

const sql = postgres(url, { max: 1, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", onnotice: () => {} });
after(() => sql.end());

before(async () => {
  await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await promisify(execFile)("node", [path.join(ROOT, "scripts", "migrate.mjs")], { env: { ...process.env, DATABASE_URL: url } });
});

/**
 * Stripe, as far as charging an invoice goes. `refuse` makes paying throw the
 * way a declined card does; `debit` leaves a paid-for invoice open, the way a
 * bank debit does until it clears.
 */
let made = 0;
function fakeStripe({ refuse = null, debit = false } = {}) {
  const invoices = new Map();
  const byKey = new Map();
  const calls = [];
  const stripe = {
    calls,
    invoices: {
      async create(params, options) {
        calls.push("create");
        if (byKey.has(options.idempotencyKey)) return byKey.get(options.idempotencyKey);
        const invoice = { id: `in_${(made += 1)}`, status: "draft", hosted_invoice_url: null, lines: [], ...params };
        invoices.set(invoice.id, invoice);
        byKey.set(options.idempotencyKey, invoice);
        return invoice;
      },
      async retrieve(id) {
        return { ...invoices.get(id) };
      },
      async finalizeInvoice(id) {
        calls.push("finalize");
        const invoice = invoices.get(id);
        invoice.status = "open";
        invoice.hosted_invoice_url = `https://invoice.stripe.test/${id}`;
        return { ...invoice };
      },
      async pay(id, params) {
        calls.push("pay");
        assert.equal(params.off_session, true);
        if (stripe.refuse) throw Object.assign(new Error("declined"), { code: stripe.refuse });
        const invoice = invoices.get(id);
        if (!debit) invoice.status = "paid";
        return { ...invoice };
      },
      async del(id) {
        calls.push("del");
        invoices.delete(id);
      },
      async voidInvoice(id) {
        calls.push("void");
        invoices.get(id).status = "void";
      },
    },
    invoiceItems: {
      async create(params, options) {
        calls.push("item");
        if (byKey.has(options.idempotencyKey)) return byKey.get(options.idempotencyKey);
        invoices.get(params.invoice).lines.push(params);
        byKey.set(options.idempotencyKey, params);
        return params;
      },
    },
    checkout: { sessions: { retrieve: async () => ({ status: "open", payment_status: "unpaid" }), expire: async () => calls.push("expire") } },
    refuse,
    stored: invoices,
  };
  return stripe;
}

let n = 0;
async function account({ saved = true } = {}) {
  n += 1;
  const [buyer] = await sql`
    INSERT INTO buyers (username, password_hash, name, stripe_customer_id, stripe_payment_method)
    VALUES (${`acme-${n}`}, 'x', ${`Acme ${n}`}, ${saved ? `cus_${n}` : null}, ${saved ? `pm_${n}` : null})
    RETURNING id
  `;
  return buyer.id;
}
async function owed(buyerId, amountCents = 48000) {
  const [row] = await sql`
    INSERT INTO buyer_payments (buyer_id, description, amount_cents) VALUES (${buyerId}, 'Kitchen video: 40 delivered hours', ${amountCents})
    RETURNING id
  `;
  return Number(row.id);
}
const read = async (id) => (await sql`SELECT status, stripe_invoice_id AS invoice, invoice_url AS url, receipt_url AS receipt, charge_error AS error, paid_at AS "paidAt" FROM buyer_payments WHERE id = ${id}`)[0];

test("names a saved method by what a buyer would recognise", () => {
  assert.equal(methodLabel({ card: { brand: "visa", last4: "4242" } }), "Visa ending 4242");
  assert.equal(methodLabel({ card: { brand: "american_express", last4: "0005" } }), "American express ending 0005");
  assert.equal(methodLabel({ us_bank_account: { bank_name: "Chase", last4: "6789" } }), "Chase account ending 6789");
  assert.equal(methodLabel({ us_bank_account: { bank_name: null, last4: "6789" } }), "Bank account ending 6789");
  assert.equal(methodLabel({}), "Saved payment method");
});

test("says why a charge failed", () => {
  assert.equal(chargeMessage({ code: "card_declined" }), "The card was declined");
  assert.equal(chargeMessage({ raw: { code: "expired_card" } }), "The card has expired");
  assert.equal(chargeMessage(new Error("network")), "The charge did not go through");
});

test("an account with no saved method is not charged, and the row waits", async () => {
  const stripe = fakeStripe();
  const id = await owed(await account({ saved: false }));
  assert.deepEqual(await chargeSaved(sql, stripe, id), { charged: "none" });
  assert.deepEqual(stripe.calls, []);
  assert.equal((await read(id)).status, "due");
});

test("charges a row as one invoice for its amount, and marks it paid", async () => {
  const stripe = fakeStripe();
  const id = await owed(await account(), 48000);
  assert.deepEqual(await chargeSaved(sql, stripe, id), { charged: "paid" });
  assert.deepEqual(stripe.calls, ["create", "item", "finalize", "pay"]);

  const [invoice] = [...stripe.stored.values()];
  assert.equal(invoice.collection_method, "charge_automatically");
  assert.equal(invoice.auto_advance, false);
  assert.equal(invoice.metadata.payment_id, String(id));
  assert.deepEqual(invoice.lines.map((l) => [l.amount, l.currency]), [[48000, "usd"]]);

  const row = await read(id);
  assert.equal(row.status, "paid");
  assert.equal(row.invoice, invoice.id);
  assert.equal(row.receipt, `https://invoice.stripe.test/${invoice.id}`);
  assert.ok(row.paidAt);
});

test("a paid row is never charged again", async () => {
  const stripe = fakeStripe();
  const id = await owed(await account());
  await chargeSaved(sql, stripe, id);
  stripe.calls.length = 0;
  assert.deepEqual(await chargeSaved(sql, stripe, id), { charged: "none" });
  assert.deepEqual(stripe.calls, []);
});

test("a refused charge leaves the row owed, with why and where to pay by hand", async () => {
  const stripe = fakeStripe({ refuse: "card_declined" });
  const id = await owed(await account());
  assert.deepEqual(await chargeSaved(sql, stripe, id), { charged: "failed", message: "The card was declined" });
  const row = await read(id);
  assert.equal(row.status, "due");
  assert.equal(row.error, "The card was declined");
  assert.match(row.url, /^https:\/\/invoice\.stripe\.test\/in_/);
});

test("charging again after a refusal pays the same invoice, never a second one", async () => {
  const stripe = fakeStripe({ refuse: "card_declined" });
  const id = await owed(await account());
  await chargeSaved(sql, stripe, id);
  stripe.refuse = null;
  stripe.calls.length = 0;
  assert.deepEqual(await chargeSaved(sql, stripe, id), { charged: "paid" });
  assert.deepEqual(stripe.calls, ["pay"]);
  assert.equal(stripe.stored.size, 1);
  const row = await read(id);
  assert.equal(row.status, "paid");
  assert.equal(row.error, null);
});

test("a bank debit on its way leaves the row owed until Stripe says the invoice is paid", async () => {
  const stripe = fakeStripe({ debit: true });
  const id = await owed(await account());
  assert.deepEqual(await chargeSaved(sql, stripe, id), { charged: "processing" });
  const waiting = await read(id);
  assert.equal(waiting.status, "due");
  assert.equal(waiting.error, null);
  assert.ok(waiting.url);

  /* The webhook's part: invoice.paid, twice over. */
  const invoice = { ...(await stripe.invoices.retrieve(waiting.invoice)), status: "paid" };
  assert.equal(await settleInvoice(sql, invoice), true);
  assert.equal(await settleInvoice(sql, invoice), false);
  assert.equal((await read(id)).status, "paid");
});

test("an invoice Stripe has not called paid settles nothing", async () => {
  const stripe = fakeStripe({ debit: true });
  const id = await owed(await account());
  await chargeSaved(sql, stripe, id);
  const { invoice } = await read(id);
  assert.equal(await settleInvoice(sql, { id: invoice, status: "open" }), false);
  await failInvoice(sql, { id: invoice, hosted_invoice_url: "https://invoice.stripe.test/x" }, "The charge did not go through");
  const row = await read(id);
  assert.equal(row.status, "due");
  assert.equal(row.error, "The charge did not go through");
});

test("a Checkout page left open for the row is closed before the method is charged", async () => {
  const stripe = fakeStripe();
  const id = await owed(await account());
  await sql`UPDATE buyer_payments SET stripe_session_id = 'cs_test_1' WHERE id = ${id}`;
  await chargeSaved(sql, stripe, id);
  assert.equal(stripe.calls[0], "expire");
});

test("withdrawing voids an open invoice and deletes a draft", async () => {
  const stripe = fakeStripe({ refuse: "card_declined" });
  const id = await owed(await account());
  await chargeSaved(sql, stripe, id);
  const { invoice } = await read(id);
  await withdrawInvoice(stripe, invoice);
  assert.equal(stripe.stored.get(invoice).status, "void");

  const draft = await stripe.invoices.create({}, { idempotencyKey: "draft" });
  await withdrawInvoice(stripe, draft.id);
  assert.equal(stripe.stored.has(draft.id), false);
});
