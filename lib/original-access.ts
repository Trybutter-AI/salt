import "server-only";
import { sql } from "./db";
import type { BuyerSession } from "./buyer-auth";

/**
 * Who may download a sample dataset's files as they are stored, unstamped.
 *
 * Nobody, until Butter turns it on for an account and a dataset
 * (`buyer_original_access`). It is given to an account, so a person with no
 * account never has it, and every member of an account that has it does.
 * Looking at a sample in the room is unchanged: pictures there stay stamped.
 */

const REF_RE = /^[A-Z0-9][A-Z0-9-]{1,23}$/;

export async function mayDownloadOriginals(buyer: Pick<BuyerSession, "buyerId">, rawRef: string): Promise<boolean> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || buyer.buyerId === null || !REF_RE.test(ref)) return false;
  const [row] = await sql`
    SELECT 1 FROM buyer_original_access a
    JOIN sample_room_datasets d ON d.ref = a.dataset_ref AND d.removed_at IS NULL
    WHERE a.buyer_id = ${buyer.buyerId} AND a.dataset_ref = ${ref}
  `;
  return Boolean(row);
}

/** Turns it on for an account by the name Butter App gives it. Answers the datasets now open to it. */
export async function setOriginalAccess(input: { company?: unknown; refs?: unknown; revoke?: unknown; note?: unknown }): Promise<
  { company: string; datasets: string[] } | { error: string }
> {
  if (!sql) return { error: "No database." };
  const company = typeof input.company === "string" ? input.company.trim() : "";
  const refs = Array.isArray(input.refs)
    ? [...new Set(input.refs.filter((r): r is string => typeof r === "string").map((r) => r.trim().toUpperCase()))]
    : [];
  if (!company) return { error: "Name the company." };
  if (refs.length === 0 || refs.some((r) => !REF_RE.test(r))) return { error: "List the datasets in refs." };
  const [buyer] = await sql<{ id: string; company: string }[]>`
    SELECT id, company_name AS company FROM buyers WHERE lower(company_name) = lower(${company})
  `;
  if (!buyer) return { error: "No buyer by that name." };
  if (input.revoke === true) {
    await sql`DELETE FROM buyer_original_access WHERE buyer_id = ${buyer.id} AND dataset_ref = ANY(${refs})`;
  } else {
    const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) || null : null;
    await sql`
      INSERT INTO buyer_original_access (buyer_id, dataset_ref, note)
      SELECT ${buyer.id}, d.ref, ${note} FROM sample_room_datasets d WHERE d.ref = ANY(${refs}) AND d.removed_at IS NULL
      ON CONFLICT DO NOTHING
    `;
  }
  const rows = await sql<{ ref: string }[]>`SELECT dataset_ref AS ref FROM buyer_original_access WHERE buyer_id = ${buyer.id} ORDER BY 1`;
  return { company: buyer.company, datasets: rows.map((r) => r.ref) };
}
