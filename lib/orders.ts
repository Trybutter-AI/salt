import "server-only";
import { sql } from "./db";
import { readDeliveries, readProgress } from "./order-progress.mjs";
import { deliveredPrice, matchedHours, matchedPrice, readBook } from "./market.mjs";
import { costCents, hoursOf, unbilledHours, type OrderInput } from "./order-terms.mjs";

/**
 * A buyer account's work orders: what it asked Butter to have recorded, the
 * price Butter put on it, and how far collection and delivery have got.
 *
 * The order is this app's own row. Progress is read, never stored: Butter
 * links the seller app's work orders (`contracts`) that collect for it in
 * `buyer_order_work`, and the footage recorded under those, staged and
 * delivered, is counted from the seller app's tables each time the page is
 * drawn. Nothing here writes to those tables.
 *
 * Every query for a buyer carries `buyer_id`, so a page that forgets to
 * check cannot show another account's order. Which workspace collects, and
 * what Butter pays it, are never read.
 */

export type OrderStatus = "requested" | "quoted" | "accepted" | "complete" | "cancelled";

export type Order = OrderInput & {
  id: number;
  status: OrderStatus;
  centsPerHour: number | null;
  currency: string;
  quoteNote: string;
  agreementUrl: string | null;
  placedBy: string | null;
  createdAt: Date;
  quotedAt: Date | null;
  acceptedAt: Date | null;
};

export type OrderProgress = {
  /** Whether any work order is collecting for it yet. */
  linked: boolean;
  recordings: number;
  recordedSeconds: number;
  /** Checked and waiting to be sent. */
  stagedSeconds: number;
  deliveredSeconds: number;
  lastDeliveredAt: Date | null;
};

export type OrderDay = { day: string; recordings: number; seconds: number };

export type OrderMoney = { billedHours: number; billedCents: number; paidCents: number; dueCents: number };

export class OrderError extends Error {}

type Row = Omit<Order, "id" | "hours"> & { id: string; hours: string };

const NO_PROGRESS: OrderProgress = { linked: false, recordings: 0, recordedSeconds: 0, stagedSeconds: 0, deliveredSeconds: 0, lastDeliveredAt: null };

/** Only an https link is handed to a page. */
const safeLink = (url: string | null) => (url?.startsWith("https://") ? url : null);

const toOrder = (r: Row): Order => ({ ...r, id: Number(r.id), hours: Number(r.hours), agreementUrl: safeLink(r.agreementUrl) });

function db() {
  if (!sql) throw new OrderError("No database.");
  return sql;
}

const COLUMNS = `o.id, o.title, o.scenes, o.other_scene AS "otherScene", o.regions, o.countries, o.rigs,
          o.rig_note AS "rigNote", o.hours, to_char(o.due_on, 'YYYY-MM-DD') AS "dueOn", o.license, o.licenses, o.notes,
          o.kind, to_char(o.expires_on, 'YYYY-MM-DD') AS "expiresOn", o.status, o.rate_cents_per_hour AS "centsPerHour", o.currency, o.quote_note AS "quoteNote",
          o.agreement_url AS "agreementUrl", m.email AS "placedBy", o.created_at AS "createdAt",
          o.quoted_at AS "quotedAt", o.accepted_at AS "acceptedAt"`;

/** An account's orders, newest first. */
export async function listOrders(buyerId: number): Promise<Order[]> {
  if (!sql) return [];
  const rows = await sql<Row[]>`
    SELECT ${sql.unsafe(COLUMNS)}
    FROM buyer_orders o LEFT JOIN buyer_members m ON m.id = o.member_id
    WHERE o.buyer_id = ${buyerId}
    ORDER BY o.created_at DESC, o.id DESC
  `;
  return rows.map(toOrder);
}

export async function getOrder(buyerId: number, orderId: number): Promise<Order | null> {
  if (!sql || !Number.isInteger(orderId) || orderId <= 0) return null;
  const rows = await sql<Row[]>`
    SELECT ${sql.unsafe(COLUMNS)}
    FROM buyer_orders o LEFT JOIN buyer_members m ON m.id = o.member_id
    WHERE o.buyer_id = ${buyerId} AND o.id = ${orderId}
  `;
  return rows[0] ? toOrder(rows[0]) : null;
}

/** Orders with a price the account has not answered yet. */
export async function countQuoted(buyerId: number): Promise<number> {
  if (!sql) return 0;
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM buyer_orders WHERE buyer_id = ${buyerId} AND status = 'quoted'
  `;
  return count;
}

/**
 * Places an order with its bid: the most the account pays per delivered hour.
 * An owner or admin commits the account by placing it, so theirs goes on the
 * market at once. A member's waits for one of them to accept the price.
 */
export async function placeOrder(
  buyer: { buyerId: number; memberId: number; commits: boolean },
  order: OrderInput
): Promise<number> {
  const [row] = await db()<{ id: string }[]>`
    INSERT INTO buyer_orders (buyer_id, member_id, title, scenes, other_scene, regions, countries, rigs, rig_note,
                              hours, due_on, license, licenses, notes, kind, expires_on, rate_cents_per_hour, status, quoted_at,
                              accepted_at, accepted_by)
    VALUES (${buyer.buyerId}, ${buyer.memberId}, ${order.title}, ${order.scenes}, ${order.otherScene},
            ${order.regions}, ${order.countries}, ${order.rigs}, ${order.rigNote},
            ${order.hours}, ${order.dueOn}, ${order.license}, ${order.licenses}, ${order.notes}, ${order.kind}, ${order.expiresOn}, ${order.bidCents},
            ${buyer.commits ? "accepted" : "quoted"}, now(),
            ${buyer.commits ? db()`now()` : null}, ${buyer.commits ? buyer.memberId : null})
    RETURNING id
  `;
  return Number(row.id);
}

/** Accepts the price on an order. Whether there was a priced order to accept. */
export async function acceptOrder(buyer: { buyerId: number; memberId: number }, orderId: number): Promise<boolean> {
  const rows = await db()`
    UPDATE buyer_orders SET status = 'accepted', accepted_at = now(), accepted_by = ${buyer.memberId}
    WHERE id = ${orderId} AND buyer_id = ${buyer.buyerId} AND status = 'quoted'
    RETURNING id
  `;
  return rows.length > 0;
}

/**
 * Calls an order off: before its price was accepted, or while it is a bid on
 * the market that nothing has been matched to. Once work is matched or
 * collecting it is Butter's to end.
 */
export async function cancelOrder(buyerId: number, orderId: number): Promise<boolean> {
  const taken = await matchedHours(db(), [orderId]);
  const rows = await db()`
    UPDATE buyer_orders SET status = 'cancelled', cancelled_at = now()
    WHERE id = ${orderId} AND buyer_id = ${buyerId}
      AND (status IN ('requested', 'quoted')
           OR (status = 'accepted' AND ${!taken.has(orderId)}
               AND NOT EXISTS (SELECT 1 FROM buyer_order_work w WHERE w.order_id = buyer_orders.id)))
    RETURNING id
  `;
  return rows.length > 0;
}

/**
 * Changes the bid on an order nothing has been matched to, and the day an
 * off the shelf order stands until. The same orders that can be cancelled.
 */
export async function changeOrder(buyerId: number, orderId: number, change: { bidCents: number; expiresOn: string | null }): Promise<boolean> {
  const taken = await matchedHours(db(), [orderId]);
  const rows = await db()`
    UPDATE buyer_orders
    SET rate_cents_per_hour = ${change.bidCents},
        expires_on = CASE WHEN kind = 'shelf' THEN ${change.expiresOn}::date ELSE expires_on END
    WHERE id = ${orderId} AND buyer_id = ${buyerId}
      AND (status IN ('requested', 'quoted')
           OR (status = 'accepted' AND ${!taken.has(orderId)}
               AND NOT EXISTS (SELECT 1 FROM buyer_order_work w WHERE w.order_id = buyer_orders.id)))
    RETURNING id
  `;
  return rows.length > 0;
}

/** Hours of an order the market has matched to workspaces, by order. An order with none is absent. */
export async function orderMatched(orderIds: number[]): Promise<Map<number, number>> {
  if (!sql || orderIds.length === 0) return new Map();
  return matchedHours(sql, orderIds);
}

/** What an order's matched hours cost per hour, on average, by order. */
export async function orderMatchedPrice(orderIds: number[]): Promise<Map<number, number>> {
  if (!sql || orderIds.length === 0) return new Map();
  return matchedPrice(sql, orderIds);
}

/** The market's open book, without names. */
export async function marketBook(buyerId: number | null) {
  if (!sql) return { bids: [], asks: [] };
  return readBook(sql, buyerId);
}

/* ── Progress, read from the seller app's tables ── */

/** How far each of these orders has got. The counting is in `lib/order-progress.mjs`. */
export async function orderProgress(orderIds: number[]): Promise<Map<number, OrderProgress>> {
  const out = new Map<number, OrderProgress>(orderIds.map((id) => [id, NO_PROGRESS]));
  if (!sql || orderIds.length === 0) return out;
  for (const { orderId, ...progress } of await readProgress(sql, orderIds)) out.set(orderId, progress);
  return out;
}

/** What has been delivered for one order, a line for each day it landed, newest first. */
export async function orderDeliveries(orderId: number): Promise<OrderDay[]> {
  return sql ? readDeliveries(sql, orderId) : [];
}

/** What has been asked and paid for each of these orders. */
export async function orderMoney(orderIds: number[]): Promise<Map<number, OrderMoney>> {
  const out = new Map<number, OrderMoney>(orderIds.map((id) => [id, { billedHours: 0, billedCents: 0, paidCents: 0, dueCents: 0 }]));
  if (!sql || orderIds.length === 0) return out;
  const rows = await sql<({ orderId: string; billedHours: string } & Omit<OrderMoney, "billedHours">)[]>`
    SELECT order_id AS "orderId", COALESCE(sum(hours), 0) AS "billedHours",
           COALESCE(sum(amount_cents), 0)::int AS "billedCents",
           COALESCE(sum(amount_cents) FILTER (WHERE status = 'paid'), 0)::int AS "paidCents",
           COALESCE(sum(amount_cents) FILTER (WHERE status = 'due'), 0)::int AS "dueCents"
    FROM buyer_payments
    WHERE order_id = ANY(${orderIds}) AND status <> 'void'
    GROUP BY order_id
  `;
  for (const { orderId, billedHours, ...money } of rows) out.set(Number(orderId), { ...money, billedHours: Number(billedHours) });
  return out;
}

/* ── Butter's side, behind the operator route ── */

export type OrderRecord = Order & { company: string; progress: OrderProgress; money: OrderMoney; contracts: number[] };

export async function listAllOrders(): Promise<OrderRecord[]> {
  const rows = await db()<(Row & { company: string; contracts: string[] })[]>`
    SELECT ${db().unsafe(COLUMNS)}, b.name AS company,
           COALESCE((SELECT array_agg(w.contract_id ORDER BY w.contract_id) FROM buyer_order_work w WHERE w.order_id = o.id), '{}') AS contracts
    FROM buyer_orders o JOIN buyers b ON b.id = o.buyer_id LEFT JOIN buyer_members m ON m.id = o.member_id
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 500
  `;
  const ids = rows.map((r) => Number(r.id));
  const [progress, money] = await Promise.all([orderProgress(ids), orderMoney(ids)]);
  return rows.map((r) => ({
    ...toOrder(r),
    company: r.company,
    contracts: r.contracts.map(Number),
    progress: progress.get(Number(r.id))!,
    money: money.get(Number(r.id))!,
  }));
}

const orderId = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) throw new OrderError("order is an order's id.");
  return value;
};

/** Puts a price on an order, or changes it, until the buyer has accepted one. */
export async function quoteOrder(input: { order: unknown; centsPerHour: unknown; note?: unknown; agreementUrl?: unknown }): Promise<void> {
  const id = orderId(input.order);
  const cents = input.centsPerHour;
  if (typeof cents !== "number" || !Number.isInteger(cents) || cents <= 0 || cents > 10_000_000) {
    throw new OrderError("rate_cents_per_hour has to be a whole number of cents above zero.");
  }
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 1000) : "";
  const url = typeof input.agreementUrl === "string" ? input.agreementUrl.trim() : null;
  if (url && !safeLink(url)) throw new OrderError("agreement_url has to be an https address.");
  const rows = await db()`
    UPDATE buyer_orders
    SET status = 'quoted', rate_cents_per_hour = ${cents}, quote_note = ${note}, agreement_url = ${url || null}, quoted_at = now()
    WHERE id = ${id} AND status IN ('requested', 'quoted')
    RETURNING id
  `;
  if (rows.length === 0) throw new OrderError("No order with that id waiting on a price.");
}

/** Names a seller app work order as collecting for an accepted order, or takes it off again. */
export async function linkWork(input: { order: unknown; contract: unknown; remove?: boolean }): Promise<void> {
  const id = orderId(input.order);
  const contract = input.contract;
  if (typeof contract !== "number" || !Number.isInteger(contract) || contract <= 0) throw new OrderError("contract is a work order's id in Butter App.");
  if (input.remove) {
    await db()`DELETE FROM buyer_order_work WHERE order_id = ${id} AND contract_id = ${contract}`;
    return;
  }
  const [order] = await db()<{ status: OrderStatus }[]>`SELECT status FROM buyer_orders WHERE id = ${id}`;
  if (!order) throw new OrderError("No order with that id.");
  if (order.status !== "accepted") throw new OrderError("The buyer has not accepted a price on that order.");
  /* An order handed down is counted with the one above it, so only that one is linked. */
  const [found] = await db()<{ handedDown: boolean }[]>`
    SELECT parent_contract_id IS NOT NULL AS "handedDown" FROM contracts WHERE id = ${contract}
  `;
  if (!found) throw new OrderError("No work order with that id in Butter App.");
  if (found.handedDown) throw new OrderError("That is a child order. Link the work order it was handed down from.");
  const rows = await db()`
    INSERT INTO buyer_order_work (order_id, contract_id) VALUES (${id}, ${contract})
    ON CONFLICT DO NOTHING RETURNING order_id
  `;
  if (rows.length === 0) {
    const [held] = await db()<{ orderId: string }[]>`SELECT order_id AS "orderId" FROM buyer_order_work WHERE contract_id = ${contract}`;
    if (held && Number(held.orderId) !== id) throw new OrderError(`That work order already collects for order ${held.orderId}.`);
  }
}

/**
 * Asks the buyer to pay for an order: the delivered hours nobody has been
 * asked for yet at the order's price, or the hours or amount given. The row
 * lands on the buyer's Payment page and on the order.
 */
export async function billOrder(input: { order: unknown; hours?: unknown; amountCents?: unknown; description?: unknown }): Promise<{ id: number; hours: number | null; amountCents: number }> {
  const id = orderId(input.order);
  const [order] = await db()<{ buyerId: string; title: string; hours: string; centsPerHour: number | null; currency: string; status: OrderStatus }[]>`
    SELECT buyer_id AS "buyerId", title, hours, rate_cents_per_hour AS "centsPerHour", currency, status
    FROM buyer_orders WHERE id = ${id}
  `;
  if (!order) throw new OrderError("No order with that id.");
  if (order.status !== "accepted" && order.status !== "complete") throw new OrderError("The buyer has not accepted a price on that order.");

  let hours: number | null = null;
  let amountCents: number;
  if (input.amountCents !== undefined) {
    if (typeof input.amountCents !== "number" || !Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      throw new OrderError("amount_cents has to be a whole number of cents above zero.");
    }
    amountCents = input.amountCents;
    if (input.hours !== undefined) {
      if (typeof input.hours !== "number" || !(input.hours > 0)) throw new OrderError("hours has to be above zero.");
      hours = Math.round(input.hours * 10) / 10;
    }
  } else {
    if (input.hours !== undefined) {
      if (typeof input.hours !== "number" || !(input.hours > 0)) throw new OrderError("hours has to be above zero.");
      hours = Math.round(input.hours * 10) / 10;
    } else {
      const [progress, money] = await Promise.all([orderProgress([id]), orderMoney([id])]);
      hours = unbilledHours({
        orderedHours: Number(order.hours),
        deliveredSeconds: progress.get(id)!.deliveredSeconds,
        billedHours: money.get(id)!.billedHours,
      });
      if (hours <= 0) throw new OrderError("Every delivered hour on that order has been billed.");
    }
    /* Delivered hours are billed at what their match settled on, the ask and
       Butter's fee, which may be under the order's bid. A typed number of
       hours has no footage to price it by and is at the order's own price. */
    const rate = input.hours === undefined ? await deliveredPrice(db(), id, order.centsPerHour!) : order.centsPerHour!;
    amountCents = costCents(hours, rate);
    if (amountCents <= 0) throw new OrderError("That comes to nothing.");
  }

  const typed = typeof input.description === "string" ? input.description.trim().slice(0, 200) : "";
  const description = typed || (hours === null ? order.title : `${order.title}: ${hours.toLocaleString("en-US")} delivered hours`).slice(0, 200);
  const [row] = await db()<{ id: string }[]>`
    INSERT INTO buyer_payments (buyer_id, order_id, hours, description, amount_cents, currency)
    VALUES (${order.buyerId}, ${id}, ${hours}, ${description}, ${amountCents}, ${order.currency})
    RETURNING id
  `;
  return { id: Number(row.id), hours, amountCents };
}

/** Ends an order: finished, or called off. A finished one was accepted first. */
export async function closeOrder(order: unknown, as: "complete" | "cancelled"): Promise<void> {
  const id = orderId(order);
  const rows =
    as === "complete"
      ? await db()`UPDATE buyer_orders SET status = 'complete', completed_at = now() WHERE id = ${id} AND status = 'accepted' RETURNING id`
      : await db()`UPDATE buyer_orders SET status = 'cancelled', cancelled_at = now() WHERE id = ${id} AND status NOT IN ('complete', 'cancelled') RETURNING id`;
  if (rows.length === 0) throw new OrderError(as === "complete" ? "No accepted order with that id." : "No open order with that id.");
}

export { hoursOf };
