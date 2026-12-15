#!/usr/bin/env node
/**
 * Prints one buyer company's delivery details, keys included, for whoever at
 * Butter is setting a delivery up. Run it where DATABASE_URL and
 * BUYER_SECRETS_KEY are set, and treat what it prints as a credential.
 *
 *   node scripts/read-delivery.mjs "Acme Robotics"
 *   node scripts/read-delivery.mjs --order 42     the destination order 42 delivers to:
 *                                                 its own, or else its account's
 */
import postgres from "postgres";
import { open, secretKey } from "../lib/secret-box.mjs";

const byOrder = process.argv[2] === "--order";
const name = byOrder ? process.argv[3] : process.argv[2];
const url = process.env.DATABASE_URL;
const key = secretKey(process.env);
if (!name || !url || !key || (byOrder && !/^\d+$/.test(name))) {
  console.error('Usage: node scripts/read-delivery.mjs "<buyer name>" | --order <id>, with DATABASE_URL and BUYER_SECRETS_KEY set.');
  process.exit(1);
}

const sql = postgres(url, { max: 1, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
try {
  /* An order's own destination comes first; without one it is the account's. */
  const [row] = byOrder
    ? await sql`
        SELECT b.name, o.id AS "order", COALESCE(own.kind, e.kind) AS kind, COALESCE(own.settings, e.settings) AS settings,
               COALESCE(own.secret_sealed, e.secret_sealed) AS secret_sealed, COALESCE(own.updated_at, e.updated_at) AS updated_at,
               own.order_id IS NOT NULL AS own
        FROM buyer_orders o JOIN buyers b ON b.id = o.buyer_id
        LEFT JOIN buyer_order_delivery_endpoints own ON own.order_id = o.id
        LEFT JOIN buyer_delivery_endpoints e ON e.buyer_id = o.buyer_id
        WHERE o.id = ${name} AND COALESCE(own.kind, e.kind) IS NOT NULL
      `
    : await sql`
        SELECT b.name, e.kind, e.settings, e.secret_sealed, e.updated_at
        FROM buyer_delivery_endpoints e JOIN buyers b ON b.id = e.buyer_id
        WHERE lower(b.name) = ${name.toLowerCase()}
      `;
  if (!row) {
    console.error(`No delivery details saved for ${byOrder ? `order ${name}` : name}.`);
    process.exitCode = 1;
  } else {
    const which = byOrder ? { order: Number(row.order), destination: row.own ? "the order's own" : "the account's" } : {};
    console.log(JSON.stringify({ buyer: row.name, ...which, kind: row.kind, ...row.settings, ...open(row.secret_sealed, key), updatedAt: row.updated_at }, null, 2));
  }
} finally {
  await sql.end();
}
