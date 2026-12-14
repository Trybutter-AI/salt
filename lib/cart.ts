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

/** Whether two lists name the same datasets, in any order. */
export function sameDatasets(a: string[], b: string[]): boolean {
  const seen = new Set(a);
  return seen.size === new Set(b).size && b.every((ref) => seen.has(ref));
}

/**
 * Asks Butter for everything saved in the Sample room. The room is left as
 * it is: a request is a message to Butter, and the samples a buyer saved are
 * still theirs to look at afterwards. Asking again for exactly what the last
 * request named records nothing new: the room has not changed, so there is
 * nothing more to tell Butter. Whether there was anything to send.
 */
export async function sendCart(holder: CartHolder, rawNote: string): Promise<boolean> {
  if (!sql) return false;
  const refs = (await listCart(holder)).map((line) => line.ref);
  if (refs.length === 0) return false;
  const note = rawNote.trim().slice(0, MAX_NOTE) || null;
  const [last] = await sql<{ datasets: string[] }[]>`
    SELECT c.dataset_refs AS datasets FROM buyer_cart_requests c
    WHERE ${held(holder)} ORDER BY c.created_at DESC, c.id DESC LIMIT 1
  `;
  if (last && !note && sameDatasets(last.datasets, refs)) return true;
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
