import "server-only";
import { sql } from "./db";
import type { BuyerSession } from "./buyer-auth";

/**
 * A buyer's cart: the datasets from the sample room they want to talk to
 * Butter about. It belongs to the account, so everyone on it fills and sends
 * the same one; each line and each request keeps the member behind it.
 * Someone with no account yet has a cart of their own. Sending it records
 * which datasets and what they wrote, and empties the cart; nothing is
 * bought here.
 */

export type CartLine = { ref: string; title: string; field: string; geography: string; format: string; addedAt: Date };
export type SentCart = { id: number; datasets: string[]; note: string | null; createdAt: Date; sentBy: string };

/** Whose cart: the account's, or the person's where there is no account. */
export type CartHolder = Pick<BuyerSession, "memberId" | "buyerId">;

const REF_RE = /^[A-Z0-9][A-Z0-9-]{1,23}$/;
const MAX_NOTE = 2000;

/** The rows of `c` that are this holder's. */
function held(holder: CartHolder) {
  return holder.buyerId === null
    ? sql!`c.buyer_id IS NULL AND c.member_id = ${holder.memberId}`
    : sql!`c.buyer_id = ${holder.buyerId}`;
}

/** The cart, leaving out any dataset that has since left the catalog. */
export async function listCart(holder: CartHolder): Promise<CartLine[]> {
  if (!sql) return [];
  return sql<CartLine[]>`
    SELECT d.ref, d.title, d.field, d.geography, d.format, c.added_at AS "addedAt"
    FROM buyer_cart_items c
    JOIN sample_room_datasets d ON d.ref = c.dataset_ref AND d.removed_at IS NULL
    WHERE ${held(holder)}
    ORDER BY c.added_at, d.ref
  `;
}

export async function cartRefs(holder: CartHolder): Promise<Set<string>> {
  return new Set((await listCart(holder)).map((line) => line.ref));
}

/** Adds a dataset that is in the catalog. Adding it twice, by anyone on the account, changes nothing. */
export async function addToCart(holder: CartHolder, rawRef: string): Promise<void> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || !REF_RE.test(ref)) return;
  await sql`
    INSERT INTO buyer_cart_items (member_id, buyer_id, dataset_ref)
    SELECT ${holder.memberId}, ${holder.buyerId}, d.ref FROM sample_room_datasets d WHERE d.ref = ${ref} AND d.removed_at IS NULL
    ON CONFLICT DO NOTHING
  `;
}

export async function removeFromCart(holder: CartHolder, rawRef: string): Promise<void> {
  if (!sql) return;
  await sql`DELETE FROM buyer_cart_items c WHERE ${held(holder)} AND c.dataset_ref = ${rawRef.trim().toUpperCase()}`;
}

/** Every dataset this holder has asked Butter for a clean copy of, in any request. */
export async function requestedRefs(holder: CartHolder): Promise<Set<string>> {
  if (!sql) return new Set();
  const rows = await sql<{ ref: string }[]>`
    SELECT DISTINCT unnest(c.dataset_refs) AS ref FROM buyer_cart_requests c WHERE ${held(holder)}
  `;
  return new Set(rows.map((r) => r.ref));
}

/**
 * Asks Butter for a clean copy of what is saved in the Sample room: the
 * samples there are stamped with the viewer's address, and this is how a
 * buyer asks for the files without it. `only` asks for that one sample;
 * left out, it is every saved sample. The room is left as it is: a request
 * is a message to Butter, and the samples are still the buyer's to look at.
 * A sample already asked for is not asked for again, so pressing twice
 * records one request. Whether there was anything saved to ask for.
 */
export async function sendCart(holder: CartHolder, rawNote: string, only?: string): Promise<boolean> {
  if (!sql) return false;
  const one = only?.trim().toUpperCase();
  const saved = (await listCart(holder)).map((line) => line.ref).filter((ref) => !one || ref === one);
  if (saved.length === 0) return false;
  const note = rawNote.trim().slice(0, MAX_NOTE) || null;
  const before = await requestedRefs(holder);
  const refs = saved.filter((ref) => !before.has(ref));
  if (refs.length === 0) return true;
  await sql`
    INSERT INTO buyer_cart_requests (member_id, buyer_id, dataset_refs, note)
    VALUES (${holder.memberId}, ${holder.buyerId}, ${refs}, ${note})
  `;
  return true;
}

export async function listSentCarts(holder: CartHolder): Promise<SentCart[]> {
  if (!sql) return [];
  const rows = await sql<(Omit<SentCart, "id"> & { id: string })[]>`
    SELECT c.id, c.dataset_refs AS datasets, c.note, c.created_at AS "createdAt",
           COALESCE(NULLIF(btrim(m.name), ''), m.email) AS "sentBy"
    FROM buyer_cart_requests c
    JOIN buyer_members m ON m.id = c.member_id
    WHERE ${held(holder)}
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT 50
  `;
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}
