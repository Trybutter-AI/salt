/**
 * The market's open book: what buyers bid and what workspaces ask.
 *
 * The page shows it as two lists. Off the shelf is two-sided: workspaces'
 * asks for footage they have already recorded, and buyers' off the shelf
 * bids for it, each standing until the day it expires. A bid and an ask that
 * cross while both stand are a trade. In the wild are buyers' open
 * orders for footage recorded for them, each with what it asks for and what it pays. A workspace's offer
 * to collect is not listed to buyers: it is what the service answers an in
 * the wild order with.
 *
 * A bid is a work order whose account has committed to its price. An ask is
 * a workspace's offer in the seller app (`market_asks` there): work it will
 * collect, or a listing of footage it has already recorded, which is licensed
 * as it stands and so is never used up. The Butter
 * Market service pairs them and records each pairing in `market_matches`
 * beside the SOW invite it sent the workspace; hours count as taken while
 * that invite is pending or accepted, and come back when it is declined.
 *
 * A trade is at the ask. The buyer pays the ask and Butter's fee on top.
 * Every price here is before the fee, bids and asks alike, the same number
 * the seller app shows a workspace, and each line also carries what a buyer
 * pays at it with the fee (`payCentsPerHour`). An order keeps the most its
 * account pays per hour, fee included, so its bid is that with the fee off.
 *
 * Read without names: a buyer never sees which workspace asked, or the
 * country it is in, and nobody sees which account bid. Each line carries a
 * short code for whoever posted it ("Seller 7F3A"), the same every time and
 * the same in the seller app, so a regular can be recognised and nothing more. The seller app's
 * tables may not be there yet (a fresh database), and then there are no asks.
 *
 * Plain SQL over a connection that is passed in, so the tests run these very
 * queries. Nothing here writes.
 */

import { createHash } from "node:crypto";
import { netOfFee, timeframeName, timeframeOf, withFee } from "./order-terms.mjs";

export { netOfFee, withFee };

const LIVE = `i.status IN ('pending', 'accepted')`;

/**
 * Today on the clock the app picks days by (UTC), whatever zone the database sits in.
 * A line that expires today stands until that day ends.
 */
const TODAY = `(now() AT TIME ZONE 'UTC')::date`;

/** Until the seller app's `market_settings` is there to say otherwise. */
const DEFAULT_FEE = { bps: 2000, minCents: 0 };

/**
 * Butter's fee on a market trade: a share of the ask, 20% to start, and a
 * floor per hour if one is set.
 * A trade is at the seller's ask, and the buyer pays the ask and this on top.
 * @param {import("postgres").Sql} sql
 * @returns {Promise<{ bps: number, minCents: number }>}
 */
export async function readFee(sql) {
  const [{ there }] = await sql`SELECT to_regclass('market_settings') IS NOT NULL AS there`;
  if (!there) return DEFAULT_FEE;
  const [row] = await sql`SELECT fee_bps AS bps, min_fee_cents_per_hour AS "minCents" FROM market_settings`;
  return row ?? DEFAULT_FEE;
}

/** @param {import("postgres").Sql} sql */
async function hasMarket(sql) {
  const [{ there }] = await sql`
    SELECT to_regclass('market_asks') IS NOT NULL AND to_regclass('market_matches') IS NOT NULL
           AND to_regclass('sow_invites') IS NOT NULL AS there
  `;
  return there;
}

/**
 * Matched hours by order. An order with none is absent.
 * @param {import("postgres").Sql} sql
 * @param {number[]} orderIds
 * @returns {Promise<Map<number, number>>}
 */
export async function matchedHours(sql, orderIds) {
  if (orderIds.length === 0 || !(await hasMarket(sql))) return new Map();
  const rows = await sql`
    SELECT m.order_id AS id, sum(m.hours) AS hours
    FROM market_matches m JOIN sow_invites i ON i.id = m.invite_id
    WHERE m.order_id = ANY(${orderIds}) AND ${sql.unsafe(LIVE)}
    GROUP BY m.order_id
  `;
  return new Map(rows.map((r) => [Number(r.id), Number(r.hours)]));
}

/**
 * @typedef {{ id: number, scenes: string[], otherScene: string, regions: string[], rigs: string[],
 *   hours: number, centsPerHour: number, payCentsPerHour: number, mine: boolean, recorded: boolean, timeframe: string,
 *   party: string, expiresOn: string | null }} BookLine
 * `expiresOn` is the last day a line stands (YYYY-MM-DD), or null when it stands until it is closed.
 * A bid also says what its order asked for, to read when its line is opened:
 * @typedef {BookLine & { kind: "wild" | "shelf", licenses: string[], dueOn: string | null, ordered: number,
 *   rigNote: string, notes: string }} WildLine
 * `kind` says which list a bid belongs to: an in the wild order, or an off the shelf order, a
 * bid for footage that is already recorded.
 * `notes` are the buyer's own words and may name it, so only its own account reads them here.
 */

/** "Buyer K2Q9", "Seller 7F3A": made the same way in the seller app. */
export function partyCode(/** @type {"buyer" | "seller"} */ kind, /** @type {string | number} */ id) {
  const code = createHash("sha256").update(`butter-market:${kind}:${id}`).digest("hex").slice(0, 4).toUpperCase();
  return `${kind === "buyer" ? "Buyer" : "Seller"} ${code}`;
}

/**
 * Bids dearest first, asks cheapest first, each with the hours nobody has taken.
 * @param {import("postgres").Sql} sql
 * @param {number | null} buyerId whose bids to mark as theirs
 * @returns {Promise<{ bids: WildLine[], asks: BookLine[] }>}
 */
export async function readBook(sql, buyerId) {
  const market = await hasMarket(sql);
  const fee = await readFee(sql);
  const taken = (/** @type {string} */ column) =>
    market
      ? sql`COALESCE((SELECT sum(m.hours) FROM market_matches m JOIN sow_invites i ON i.id = m.invite_id
                      WHERE ${sql.unsafe(column)} AND ${sql.unsafe(LIVE)}), 0)`
      : sql`0`;

  const bids = await sql`
    SELECT o.id, o.scenes, o.other_scene AS other, o.regions, o.rigs, o.rate_cents_per_hour AS cents,
           o.buyer_id AS buyer, to_char(o.due_on, 'YYYY-MM-DD') AS "dueOn",
           o.licenses, o.hours AS ordered, o.rig_note AS "rigNote", o.notes, o.kind,
           to_char(o.expires_on, 'YYYY-MM-DD') AS "expiresOn",
           to_char(${sql.unsafe(TODAY)}, 'YYYY-MM-DD') AS today, o.hours - ${taken("m.order_id = o.id")} AS open
    FROM buyer_orders o
    WHERE o.status = 'accepted' AND o.rate_cents_per_hour IS NOT NULL
      AND (o.expires_on IS NULL OR o.expires_on >= ${sql.unsafe(TODAY)})
    ORDER BY o.rate_cents_per_hour DESC, o.id
  `;
  const asks = market
    ? await sql`
        SELECT a.id, a.scenes, a.region, a.rigs, a.ask_cents_per_hour AS cents, a.org_id AS org,
               a.listing_id IS NOT NULL AS recorded,
               CASE WHEN a.listing_id IS NOT NULL THEN 'asap'
                    ELSE COALESCE(to_jsonb(a)->>'timeframe', 'months') END AS timeframe,
               to_jsonb(a)->>'expires_on' AS "expiresOn",
               CASE WHEN a.listing_id IS NOT NULL THEN a.hours
                    ELSE a.hours - ${taken("m.ask_id = a.id")} END AS open
        FROM market_asks a LEFT JOIN listings l ON l.id = a.listing_id
        WHERE a.status = 'open' AND (a.listing_id IS NULL OR l.status = 'approved')
          AND COALESCE((to_jsonb(a)->>'expires_on')::date >= ${sql.unsafe(TODAY)}, true)
        ORDER BY a.ask_cents_per_hour, a.id
      `
    : [];

  return {
    bids: bids
      .filter((b) => Number(b.open) > 0)
      .map((b) => ({
        id: Number(b.id),
        scenes: b.scenes,
        otherScene: b.other ?? "",
        regions: b.regions,
        rigs: b.rigs,
        hours: Number(b.open),
        /* The bid: what the order's account pays at most, less Butter's fee. */
        centsPerHour: netOfFee(b.cents, fee),
        payCentsPerHour: b.cents,
        mine: buyerId !== null && Number(b.buyer) === buyerId,
        recorded: false,
        timeframe: timeframeOf(b.dueOn, b.today),
        party: partyCode("buyer", b.buyer),
        expiresOn: b.expiresOn ?? null,
        kind: b.kind === "shelf" ? "shelf" : "wild",
        licenses: b.licenses ?? [],
        dueOn: b.dueOn,
        ordered: Number(b.ordered),
        rigNote: b.rigNote ?? "",
        notes: buyerId !== null && Number(b.buyer) === buyerId ? (b.notes ?? "") : "",
      })),
    asks: asks
      .filter((a) => Number(a.open) > 0)
      .map((a) => ({
        id: Number(a.id),
        scenes: a.scenes,
        otherScene: "",
        regions: [a.region],
        rigs: a.rigs,
        hours: Number(a.open),
        centsPerHour: a.cents,
        /* What the buyer would pay: the ask and Butter's fee. */
        payCentsPerHour: withFee(a.cents, fee),
        mine: false,
        recorded: a.recorded,
        timeframe: timeframeName(a.timeframe),
        party: partyCode("seller", a.org),
        expiresOn: a.expiresOn ?? null,
      })),
  };
}

/**
 * What an order's matched hours cost the buyer per hour, on average: each
 * match is priced at its ask and the fee, which may be under the bid. An
 * order with nothing matched is absent.
 * @param {import("postgres").Sql} sql
 * @param {number[]} orderIds
 * @returns {Promise<Map<number, number>>}
 */
export async function matchedPrice(sql, orderIds) {
  if (orderIds.length === 0 || !(await hasMarket(sql))) return new Map();
  const rows = await sql`
    SELECT m.order_id AS id,
           sum(m.hours * COALESCE(m.buyer_cents_per_hour, m.bid_cents_per_hour)) / sum(m.hours) AS cents
    FROM market_matches m JOIN sow_invites i ON i.id = m.invite_id
    WHERE m.order_id = ANY(${orderIds}) AND ${sql.unsafe(LIVE)}
    GROUP BY m.order_id
  `;
  return new Map(rows.map((r) => [Number(r.id), Math.round(Number(r.cents))]));
}

/**
 * The price per hour to bill an order's delivered footage at. Each seller
 * work order linked to the order is priced at what its match settled on (the
 * ask and the fee); one linked by hand is at the order's own price. The
 * answer is the average over the delivered seconds, so an order met by
 * several workspaces at different asks is billed for what each delivered.
 * With nothing delivered it is the order's own price.
 * @param {import("postgres").Sql} sql
 * @param {number} orderId
 * @param {number} orderCents the order's own price per hour
 * @returns {Promise<number>}
 */
export async function deliveredPrice(sql, orderId, orderCents) {
  const market = await hasMarket(sql);
  const rows = await sql`
    WITH work AS (
      SELECT w.contract_id AS top, c.id AS contract_id
      FROM buyer_order_work w
      JOIN contracts c ON c.id = w.contract_id OR c.parent_contract_id = w.contract_id
      WHERE w.order_id = ${orderId}
    ),
    sent AS (
      SELECT DISTINCT ON (e.id) work.top, e.id, first.seconds
      FROM work
      JOIN assignments a ON a.contract_id = work.contract_id
      JOIN data_episodes e ON e.assignment_id = a.id
      JOIN LATERAL (
        SELECT de.duration_seconds AS seconds
        FROM buyer_delivery_episodes de JOIN buyer_deliveries d ON d.id = de.delivery_id
        WHERE de.episode_id = e.id AND d.status = 'done'
        ORDER BY d.created_at, d.id LIMIT 1
      ) first ON true
      ORDER BY e.id
    )
    SELECT s.top, sum(s.seconds)::int AS seconds,
           ${
             market
               ? sql`(SELECT m.buyer_cents_per_hour FROM market_matches m JOIN sow_invites i ON i.id = m.invite_id
                      WHERE m.order_id = ${orderId} AND i.contract_id = s.top LIMIT 1)`
               : sql`NULL::int`
           } AS cents
    FROM sent s GROUP BY s.top
  `;
  const seconds = rows.reduce((total, r) => total + r.seconds, 0);
  if (seconds === 0) return orderCents;
  return Math.round(rows.reduce((total, r) => total + r.seconds * (r.cents ?? orderCents), 0) / seconds);
}
