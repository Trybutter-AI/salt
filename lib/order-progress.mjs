/**
 * How far a work order has got, counted from the seller app's tables.
 *
 * Butter links the seller app's work orders (`contracts`) that collect for
 * a buyer's order in `buyer_order_work`. From there the chain is contract →
 * assignment → recording, and a recording is recorded, then staged (checked
 * and waiting to be sent), then delivered (in a batch that has finished).
 *
 * A recording counts for its longest file, the seller app's own measure.
 * One that was delivered counts for the length written down when it was
 * sent, since its files may be gone by now, and once only however many
 * batches carried it. An order handed down to another workspace is counted
 * with the one it came from.
 *
 * Plain SQL over a connection that is passed in, so the tests run these
 * very queries. Nothing here writes.
 */

/**
 * @typedef {{ orderId: number, linked: boolean, recordings: number, recordedSeconds: number,
 *   stagedSeconds: number, deliveredSeconds: number, lastDeliveredAt: Date | null }} ProgressRow
 * @typedef {{ day: string, recordings: number, seconds: number }} DayRow
 */

/**
 * One row for each order that has work linked; an order with none is absent.
 * @param {import("postgres").Sql} sql
 * @param {number[]} orderIds
 * @returns {Promise<ProgressRow[]>}
 */
export async function readProgress(sql, orderIds) {
  const rows = await sql`
    WITH work AS (
      SELECT w.order_id, c.id AS contract_id
      FROM buyer_order_work w
      JOIN contracts c ON c.id = w.contract_id OR c.parent_contract_id = w.contract_id
      WHERE w.order_id = ANY(${orderIds})
    ),
    recordings AS (
      SELECT DISTINCT ON (e.id) work.order_id, e.id,
             e.ready_for_delivery_at IS NOT NULL AS ready,
             sent.seconds AS sent_seconds, sent.at AS sent_at,
             COALESCE((SELECT max(f.duration_seconds) FROM data_files f WHERE f.episode_id = e.id), 0) AS seconds
      FROM work
      JOIN assignments a ON a.contract_id = work.contract_id
      JOIN data_episodes e ON e.assignment_id = a.id
      LEFT JOIN LATERAL (
        SELECT de.duration_seconds AS seconds, COALESCE(d.finished_at, d.created_at) AS at
        FROM buyer_delivery_episodes de JOIN buyer_deliveries d ON d.id = de.delivery_id
        WHERE de.episode_id = e.id AND d.status = 'done'
        ORDER BY d.created_at, d.id LIMIT 1
      ) sent ON true
      ORDER BY e.id
    )
    SELECT w.order_id AS "orderId",
           count(r.id)::int AS recordings,
           COALESCE(sum(COALESCE(r.sent_seconds, r.seconds)), 0)::int AS "recordedSeconds",
           COALESCE(sum(r.seconds) FILTER (WHERE r.ready AND r.sent_at IS NULL), 0)::int AS "stagedSeconds",
           COALESCE(sum(COALESCE(r.sent_seconds, r.seconds)) FILTER (WHERE r.sent_at IS NOT NULL), 0)::int AS "deliveredSeconds",
           max(r.sent_at) AS "lastDeliveredAt"
    FROM (SELECT DISTINCT order_id FROM work) w
    LEFT JOIN recordings r ON r.order_id = w.order_id
    GROUP BY w.order_id
  `;
  return rows.map((r) => ({
    orderId: Number(r.orderId),
    linked: true,
    recordings: r.recordings,
    recordedSeconds: r.recordedSeconds,
    stagedSeconds: r.stagedSeconds,
    deliveredSeconds: r.deliveredSeconds,
    lastDeliveredAt: r.lastDeliveredAt,
  }));
}

/**
 * What has been delivered for one order: a line for each day it landed, newest first.
 * @param {import("postgres").Sql} sql
 * @param {number} orderId
 * @returns {Promise<DayRow[]>}
 */
export async function readDeliveries(sql, orderId) {
  const rows = await sql`
    WITH work AS (
      SELECT c.id AS contract_id
      FROM buyer_order_work w
      JOIN contracts c ON c.id = w.contract_id OR c.parent_contract_id = w.contract_id
      WHERE w.order_id = ${orderId}
    ),
    sent AS (
      SELECT DISTINCT ON (de.episode_id) de.episode_id, COALESCE(de.duration_seconds, 0) AS seconds,
             COALESCE(d.finished_at, d.created_at) AS at
      FROM work
      JOIN assignments a ON a.contract_id = work.contract_id
      JOIN buyer_delivery_episodes de ON de.assignment_id = a.id
      JOIN buyer_deliveries d ON d.id = de.delivery_id AND d.status = 'done'
      ORDER BY de.episode_id, d.created_at, d.id
    )
    SELECT to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::int AS recordings,
           sum(seconds)::int AS seconds
    FROM sent GROUP BY 1 ORDER BY 1 DESC
  `;
  return rows.map((r) => ({ day: r.day, recordings: r.recordings, seconds: r.seconds }));
}
