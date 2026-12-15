/**
 * The market's open book: what buyers bid and what workspaces ask.
 *
 * A bid is a work order whose account has committed to its price. An ask is
 * a workspace's offer in the seller app (`market_asks` there): work it will
 * collect, or a listing of footage it has already recorded, which is licensed
 * as it stands and so is never used up. The Butter
 * Market service pairs them and records each pairing in `market_matches`
 * beside the SOW invite it sent the workspace; hours count as taken while
 * that invite is pending or accepted, and come back when it is declined.
 *
 * Read without names: a buyer never sees which workspace asked, or the
 * country it is in, and nobody sees which account bid. The seller app's
 * tables may not be there yet (a fresh database), and then there are no asks.
 *
 * Plain SQL over a connection that is passed in, so the tests run these very
 * queries. Nothing here writes.
 */

const LIVE = `i.status IN ('pending', 'accepted')`;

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
 *   hours: number, centsPerHour: number, mine: boolean, recorded: boolean }} BookLine
 */

/**
 * Bids dearest first, asks cheapest first, each with the hours nobody has taken.
 * @param {import("postgres").Sql} sql
 * @param {number | null} buyerId whose bids to mark as theirs
 * @returns {Promise<{ bids: BookLine[], asks: BookLine[] }>}
 */
export async function readBook(sql, buyerId) {
  const market = await hasMarket(sql);
  const taken = (/** @type {string} */ column) =>
    market
      ? sql`COALESCE((SELECT sum(m.hours) FROM market_matches m JOIN sow_invites i ON i.id = m.invite_id
                      WHERE ${sql.unsafe(column)} AND ${sql.unsafe(LIVE)}), 0)`
      : sql`0`;

  const bids = await sql`
    SELECT o.id, o.scenes, o.other_scene AS other, o.regions, o.rigs, o.rate_cents_per_hour AS cents,
           o.buyer_id AS buyer, o.hours - ${taken("m.order_id = o.id")} AS open
    FROM buyer_orders o
    WHERE o.status = 'accepted' AND o.rate_cents_per_hour IS NOT NULL
    ORDER BY o.rate_cents_per_hour DESC, o.id
  `;
  const asks = market
    ? await sql`
        SELECT a.id, a.scenes, a.region, a.rigs, a.ask_cents_per_hour AS cents,
               a.listing_id IS NOT NULL AS recorded,
               CASE WHEN a.listing_id IS NOT NULL THEN a.hours
                    ELSE a.hours - ${taken("m.ask_id = a.id")} END AS open
        FROM market_asks a LEFT JOIN listings l ON l.id = a.listing_id
        WHERE a.status = 'open' AND (a.listing_id IS NULL OR l.status = 'approved')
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
        centsPerHour: b.cents,
        mine: buyerId !== null && Number(b.buyer) === buyerId,
        recorded: false,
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
        mine: false,
        recorded: a.recorded,
      })),
  };
}
