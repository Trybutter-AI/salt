#!/usr/bin/env node
/**
 * Prints one buyer company's delivery details, keys included, for whoever at
 * Butter is setting a delivery up. Run it where DATABASE_URL and
 * BUYER_SECRETS_KEY are set, and treat what it prints as a credential.
 *
 *   node scripts/read-delivery.mjs "Acme Robotics"
 */
import postgres from "postgres";
import { open, secretKey } from "../lib/secret-box.mjs";

const name = process.argv[2];
const url = process.env.DATABASE_URL;
const key = secretKey(process.env);
if (!name || !url || !key) {
  console.error('Usage: node scripts/read-delivery.mjs "<buyer name>", with DATABASE_URL and BUYER_SECRETS_KEY set.');
  process.exit(1);
}

const sql = postgres(url, { max: 1, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
try {
  const [row] = await sql`
    SELECT b.name, e.kind, e.settings, e.secret_sealed, e.updated_at
    FROM buyer_delivery_endpoints e JOIN buyers b ON b.id = e.buyer_id
    WHERE lower(b.name) = ${name.toLowerCase()}
  `;
  if (!row) {
    console.error(`No delivery details saved for ${name}.`);
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({ buyer: row.name, kind: row.kind, ...row.settings, ...open(row.secret_sealed, key), updatedAt: row.updated_at }, null, 2));
  }
} finally {
  await sql.end();
}
