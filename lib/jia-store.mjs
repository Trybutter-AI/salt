/**
 * What Jia keeps and what it is shown: its messages, the price book, and the
 * proposals waiting for a yes. The queries are here, with the database handed
 * in, so the tests run the real ones.
 *
 * Jia itself (the reading and the deciding) is in the agent service; `lib/jia.ts`
 * sends it a message with `readDesk`'s answer and carries out what comes back.
 */
import { readBook, readFee } from "./market.mjs";
import { ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES, readOrderForm } from "./order-terms.mjs";

/** @typedef {import("postgres").Sql} Sql */
/** @typedef {"email" | "whatsapp"} Channel */

const THREAD_TURNS = 20;
const TURN_CHARS = 40_000;

/**
 * Keeps a message that arrived. Null when the provider has delivered it
 * before, which is how a repeated webhook is answered once.
 * @param {Sql} sql
 * @param {{ channel: Channel, sender: string, thread: string, subject: string, body: string, externalId: string | null }} m
 * @returns {Promise<number | null>}
 */
export async function keepInbound(sql, m) {
  const [row] = await sql`
    INSERT INTO jia_messages (channel, sender, thread, direction, subject, body, external_id)
    VALUES (${m.channel}, ${m.sender}, ${m.thread}, 'in', ${m.subject}, ${m.body}, ${m.externalId})
    ON CONFLICT (channel, external_id) WHERE external_id IS NOT NULL DO NOTHING
    RETURNING id
  `;
  return row ? Number(row.id) : null;
}

/**
 * @param {Sql} sql
 * @param {{ channel: Channel, sender: string, thread: string, subject: string, body: string }} m
 */
export async function keepReply(sql, m) {
  await sql`
    INSERT INTO jia_messages (channel, sender, thread, direction, subject, body)
    VALUES (${m.channel}, ${m.sender}, ${m.thread}, 'out', ${m.subject}, ${m.body})
  `;
}

/**
 * The thread so far, oldest first, ending with the newest message.
 * @param {Sql} sql
 * @param {{ channel: Channel, sender: string, thread: string }} of
 * @returns {Promise<{ role: "owner" | "jia", text: string, at: string }[]>}
 */
export async function readThread(sql, of) {
  const rows = await sql`
    SELECT direction, body, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') AS at
    FROM jia_messages
    WHERE channel = ${of.channel} AND sender = ${of.sender} AND thread = ${of.thread}
    ORDER BY id DESC LIMIT ${THREAD_TURNS}
  `;
  return rows.reverse().map((r) => ({
    role: r.direction === "in" ? /** @type {const} */ ("owner") : /** @type {const} */ ("jia"),
    text: String(r.body).slice(0, TURN_CHARS),
    at: r.at,
  }));
}

/** A proposal in a line, for the person to recognise and for Jia to match an answer to. */
export function proposalSummary(/** @type {string} */ kind, /** @type {Record<string, any>} */ p) {
  if (kind === "sample_room") {
    return `let ${p.email} into the sample room${p.company ? ` on ${p.company}'s account` : ""} with ${(p.datasets ?? []).join(", ")}`;
  }
  const dollars = (Number(p.bid_cents_per_hour) / 100).toFixed(2);
  const when = p.kind === "shelf" ? (p.good_until ? `, good until ${p.good_until}` : "") : p.needed_by ? `, needed by ${p.needed_by}` : "";
  return `${p.kind === "shelf" ? "off the shelf" : "in the wild"} order for ${p.buyer}: ${p.hours} hours of ${(p.scenes ?? []).join(", ")} in ${(p.regions ?? []).join(", ")}, bid US$${dollars} per hour${when}`;
}

/**
 * Everything Jia is shown beside the message: the terms an order is written
 * in, Butter's fee, the buyer accounts, the market's open lines, the prices
 * already recorded, the sample room's datasets, and this person's proposals
 * still waiting.
 * @param {Sql} sql
 * @param {string} sender
 */
export async function readDesk(sql, sender) {
  const fee = await readFee(sql);
  const buyers = await sql`
    SELECT b.name, count(m.id)::int AS members,
           COALESCE(array_agg(m.email ORDER BY m.id) FILTER (WHERE m.id IS NOT NULL), '{}') AS emails
    FROM buyers b
    LEFT JOIN buyer_members m ON m.buyer_id = b.id AND m.revoked_at IS NULL
    GROUP BY b.id ORDER BY lower(b.name)
  `;
  const book = await readBook(sql, null);
  const recorded = await sql`
    SELECT party, side, kind, scenes, regions, hours, cents_per_hour, note,
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS at
    FROM jia_prices ORDER BY id DESC LIMIT 40
  `;
  const datasets = await sql`
    SELECT ref, title, field, geography, format, description
    FROM sample_room_datasets WHERE removed_at IS NULL ORDER BY position, ref
  `;
  const proposals = await sql`
    SELECT id, kind, payload FROM jia_proposals WHERE sender = ${sender} AND status = 'open' ORDER BY id
  `;
  const [{ today }] = await sql`SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS today`;

  return {
    today,
    fee_bps: fee.bps,
    scenes: ORDER_SCENES.map(({ id, name }) => ({ id, name })),
    regions: ORDER_REGIONS.map(({ id, name }) => ({ id, name })),
    rigs: ORDER_RIGS.map(({ id, name }) => ({ id, name })),
    buyers: buyers.map((b) => ({ name: b.name, members: b.members, emails: b.emails })),
    book: [
      ...book.bids.map((b) => ({
        side: "bid", kind: b.kind, scenes: b.scenes, regions: b.regions, rigs: b.rigs, hours: b.hours,
        cents_per_hour: b.centsPerHour, until: b.kind === "shelf" ? b.expiresOn : b.dueOn,
      })),
      ...book.asks.map((a) => ({
        side: "ask", kind: a.recorded ? "shelf" : "wild", scenes: a.scenes, regions: a.regions, rigs: a.rigs,
        hours: a.hours, cents_per_hour: a.centsPerHour, until: a.expiresOn,
      })),
    ],
    recorded: recorded.map((r) => ({
      party: r.party, side: r.side, kind: r.kind, scenes: r.scenes, regions: r.regions,
      hours: r.hours === null ? null : Number(r.hours), cents_per_hour: r.cents_per_hour, note: r.note, at: r.at,
    })),
    datasets: datasets.map((d) => ({ ...d })),
    proposals: proposals.map((p) => ({ id: Number(p.id), kind: p.kind, summary: proposalSummary(p.kind, p.payload) })),
  };
}

const list = (/** @type {unknown} */ raw) => (Array.isArray(raw) ? raw.filter((v) => typeof v === "string").slice(0, 40) : []);
const line = (/** @type {unknown} */ raw, /** @type {number} */ max) => (typeof raw === "string" ? raw.trim().slice(0, max) : "");

/**
 * Writes one price into the book. The agent service has checked it; the
 * checks here are what the table itself insists on, so a bad one is refused
 * with a reason rather than a database error.
 * @param {Sql} sql
 * @param {number} messageId
 * @param {Record<string, any>} op
 * @returns {Promise<string | null>} why not, or null when written
 */
export async function recordPrice(sql, messageId, op) {
  const party = line(op.party, 200);
  const cents = Number(op.cents_per_hour);
  const hours = op.hours === null || op.hours === undefined ? null : Number(op.hours);
  if (!party) return "a price with nobody's name on it";
  if (op.side !== "bid" && op.side !== "ask") return "a price that is neither a bid nor an ask";
  if (op.kind !== "wild" && op.kind !== "shelf") return "a price for neither kind of order";
  if (!Number.isInteger(cents) || cents <= 0) return "a price that is not an amount";
  if (hours !== null && !(hours > 0)) return "a price for no hours";
  await sql`
    INSERT INTO jia_prices (message_id, party, contact, side, kind, scenes, regions, rigs, hours, cents_per_hour, note)
    VALUES (${messageId}, ${party}, ${line(op.contact, 254)}, ${op.side}, ${op.kind}, ${list(op.scenes)},
            ${list(op.regions)}, ${list(op.rigs)}, ${hours}, ${cents}, ${line(op.note, 500)})
  `;
  return null;
}

/**
 * Keeps a proposal for the person to answer.
 * @param {Sql} sql
 * @param {{ sender: string, messageId: number, kind: "order" | "sample_room", payload: Record<string, any> }} p
 */
export async function keepProposal(sql, p) {
  const [row] = await sql`
    INSERT INTO jia_proposals (sender, message_id, kind, payload)
    VALUES (${p.sender}, ${p.messageId}, ${p.kind}, ${sql.json(p.payload)})
    RETURNING id
  `;
  return Number(row.id);
}

/**
 * Takes a waiting proposal to carry out or drop, so two answers to it cannot
 * both act. Only the person it was proposed to can take it, and only a
 * proposal made before the message being answered: Jia cannot propose and
 * confirm in one go.
 * @param {Sql} sql
 * @param {{ sender: string, id: number, beforeMessage: number, as: "done" | "dropped" }} take
 * @returns {Promise<{ id: number, kind: "order" | "sample_room", payload: Record<string, any> } | null>}
 */
export async function takeProposal(sql, take) {
  const [row] = await sql`
    UPDATE jia_proposals SET status = ${take.as}, decided_at = now()
    WHERE id = ${take.id} AND sender = ${take.sender} AND status = 'open'
      AND (message_id IS NULL OR message_id < ${take.beforeMessage})
    RETURNING id, kind, payload
  `;
  return row ? { id: Number(row.id), kind: row.kind, payload: row.payload } : null;
}

/**
 * What became of a proposal that was taken.
 * @param {Sql} sql
 * @param {number} id
 * @param {{ failed?: boolean, outcome: string, orderId?: number | null }} result
 */
export async function closeProposal(sql, id, result) {
  await sql`
    UPDATE jia_proposals
    SET status = ${result.failed ? "failed" : "done"}, outcome = ${result.outcome.slice(0, 1000)}, order_id = ${result.orderId ?? null}
    WHERE id = ${id}
  `;
}

/**
 * The account an order is placed on and who on it the order belongs to: its
 * first owner, failing one an admin, failing one whoever joined first.
 * @param {Sql} sql
 * @param {string} name
 * @returns {Promise<{ buyerId: number, memberId: number, name: string } | null>}
 */
export async function orderHolder(sql, name) {
  const [row] = await sql`
    SELECT b.id AS "buyerId", b.name, m.id AS "memberId"
    FROM buyers b JOIN buyer_members m ON m.buyer_id = b.id AND m.revoked_at IS NULL
    WHERE lower(b.name) = ${name.trim().toLowerCase()}
    ORDER BY array_position(ARRAY['owner', 'admin', 'member'], m.role), m.invited_at, m.id
    LIMIT 1
  `;
  return row ? { buyerId: Number(row.buyerId), memberId: Number(row.memberId), name: row.name } : null;
}

/**
 * A proposed order as the order form would have sent it, checked by the same
 * rules a buyer's own order goes through.
 * @param {Record<string, any>} p the proposal's payload
 * @param {string} today YYYY-MM-DD
 */
export function orderFromProposal(p, today) {
  /** @type {Record<string, string | string[]>} */
  const fields = {
    kind: p.kind === "shelf" ? "shelf" : "wild",
    scenes: list(p.scenes),
    regions: list(p.regions),
    rigs: list(p.rigs),
    licenses: [p.exclusive ? "exclusive" : "full"],
    hours: String(p.hours ?? ""),
    bid: (Number(p.bid_cents_per_hour) / 100).toFixed(2),
    dueOn: line(p.needed_by, 10),
    expiresOn: line(p.good_until, 10),
    notes: line(p.tasks, 4000),
  };
  return readOrderForm(
    {
      get: (name) => (Array.isArray(fields[name]) ? fields[name][0] : fields[name]),
      getAll: (name) => (Array.isArray(fields[name]) ? fields[name] : fields[name] === undefined ? [] : [fields[name]]),
    },
    today
  );
}
