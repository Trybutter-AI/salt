import "server-only";
import { sql } from "./db";

/**
 * A buyer's cart: the datasets from the sample room they want to talk to
 * Butter about. It belongs to the invited person. Sending it records which
 * datasets and what they wrote, and empties the cart; nothing is bought here.
 */

export type CartLine = { ref: string; title: string; field: string; geography: string; format: string; addedAt: Date };
export type SentCart = { id: number; datasets: string[]; note: string | null; createdAt: Date };

const REF_RE = /^[A-Z0-9][A-Z0-9-]{1,23}$/;
const MAX_NOTE = 2000;

/** The cart, leaving out any dataset that has since left the catalog. */
export async function listCart(inviteId: number): Promise<CartLine[]> {
  if (!sql) return [];
  return sql<CartLine[]>`
    SELECT d.ref, d.title, d.field, d.geography, d.format, c.added_at AS "addedAt"
    FROM buyer_cart_items c
    JOIN sample_room_datasets d ON d.ref = c.dataset_ref AND d.removed_at IS NULL
    WHERE c.invite_id = ${inviteId}
    ORDER BY c.added_at, d.ref
  `;
}

export async function cartRefs(inviteId: number): Promise<Set<string>> {
  return new Set((await listCart(inviteId)).map((line) => line.ref));
}

/** Adds a dataset that is in the catalog. Adding it twice changes nothing. */
export async function addToCart(inviteId: number, rawRef: string): Promise<void> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || !REF_RE.test(ref)) return;
  await sql`
    INSERT INTO buyer_cart_items (invite_id, dataset_ref)
    SELECT ${inviteId}, d.ref FROM sample_room_datasets d WHERE d.ref = ${ref} AND d.removed_at IS NULL
    ON CONFLICT DO NOTHING
  `;
}

export async function removeFromCart(inviteId: number, rawRef: string): Promise<void> {
  if (!sql) return;
  await sql`DELETE FROM buyer_cart_items WHERE invite_id = ${inviteId} AND dataset_ref = ${rawRef.trim().toUpperCase()}`;
}

/** Sends the cart to Butter and empties it. Whether there was anything to send. */
export async function sendCart(inviteId: number, rawNote: string): Promise<boolean> {
  if (!sql) return false;
  const refs = (await listCart(inviteId)).map((line) => line.ref);
  if (refs.length === 0) return false;
  const note = rawNote.trim().slice(0, MAX_NOTE) || null;
  await sql.begin(async (tx) => {
    await tx`INSERT INTO buyer_cart_requests (invite_id, dataset_refs, note) VALUES (${inviteId}, ${refs}, ${note})`;
    await tx`DELETE FROM buyer_cart_items WHERE invite_id = ${inviteId}`;
  });
  return true;
}

export async function listSentCarts(inviteId: number): Promise<SentCart[]> {
  if (!sql) return [];
  const rows = await sql<(Omit<SentCart, "id"> & { id: string })[]>`
    SELECT id, dataset_refs AS datasets, note, created_at AS "createdAt"
    FROM buyer_cart_requests
    WHERE invite_id = ${inviteId}
    ORDER BY created_at DESC, id DESC
    LIMIT 50
  `;
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}
