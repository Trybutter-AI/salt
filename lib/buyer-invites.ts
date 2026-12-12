import "server-only";
import { sql } from "./db";

/**
 * The invite list: the work emails that may sign in to the buyer app. Butter
 * keeps it through the operator route; nothing a buyer can reach writes here.
 */

export class InviteError extends Error {}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type InviteRecord = {
  email: string;
  name: string | null;
  company: string | null;
  note: string | null;
  invitedAt: Date;
  lastLoginAt: Date | null;
};

function db() {
  if (!sql) throw new InviteError("Database unavailable.");
  return sql;
}

function address(raw: unknown): string {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw new InviteError("That is not an email address.");
  return email;
}

const optional = (raw: unknown, max: number) => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, max) : null);

/**
 * Puts an address on the list, or back on it. `company` names a buyer the
 * seller app already has, exactly as it is written there; leave it out for
 * someone who has no SOW or license with Butter yet.
 */
export async function inviteBuyer(input: {
  email: unknown;
  company?: unknown;
  name?: unknown;
  note?: unknown;
}): Promise<{ email: string; company: string | null }> {
  const email = address(input.email);
  const company = optional(input.company, 200);

  let buyer: { id: string; name: string } | undefined;
  if (company) {
    [buyer] = await db()<{ id: string; name: string }[]>`
      SELECT id, name FROM buyers WHERE lower(name) = ${company.toLowerCase()} LIMIT 1
    `;
    if (!buyer) throw new InviteError(`No buyer named ${company}. Add the company in Butter App first, or leave company out.`);
  }

  await db()`
    INSERT INTO buyer_invites (email, name, buyer_id, note)
    VALUES (${email}, ${optional(input.name, 200)}, ${buyer?.id ?? null}, ${optional(input.note, 500)})
    ON CONFLICT (lower(email)) DO UPDATE SET
      revoked_at = NULL,
      name = COALESCE(EXCLUDED.name, buyer_invites.name),
      buyer_id = COALESCE(EXCLUDED.buyer_id, buyer_invites.buyer_id),
      note = COALESCE(EXCLUDED.note, buyer_invites.note)
  `;
  return { email, company: buyer?.name ?? null };
}

/** Takes an address off the list and ends its sessions. Whether it was on it. */
export async function revokeBuyer(rawEmail: unknown): Promise<boolean> {
  const email = address(rawEmail);
  const gone = await db()<{ id: string }[]>`
    UPDATE buyer_invites SET revoked_at = now()
    WHERE lower(email) = ${email} AND revoked_at IS NULL
    RETURNING id
  `;
  if (gone.length === 0) return false;
  await db()`DELETE FROM buyer_sessions WHERE invite_id = ${gone[0].id}`;
  return true;
}

export async function listInvites(): Promise<InviteRecord[]> {
  return db()<InviteRecord[]>`
    SELECT i.email, i.name, b.name AS company, i.note,
           i.invited_at AS "invitedAt", i.last_login_at AS "lastLoginAt"
    FROM buyer_invites i
    LEFT JOIN buyers b ON b.id = i.buyer_id
    WHERE i.revoked_at IS NULL
    ORDER BY i.invited_at, i.id
  `;
}

export type CartRequestRecord = { id: number; email: string; company: string | null; datasets: string[]; note: string | null; createdAt: Date };

/** Every cart a buyer has sent, newest first, for Butter to act on. */
export async function listCartRequests(): Promise<CartRequestRecord[]> {
  const rows = await db()<(Omit<CartRequestRecord, "id"> & { id: string })[]>`
    SELECT r.id, i.email, b.name AS company, r.dataset_refs AS datasets, r.note, r.created_at AS "createdAt"
    FROM buyer_cart_requests r
    JOIN buyer_invites i ON i.id = r.invite_id
    LEFT JOIN buyers b ON b.id = i.buyer_id
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT 200
  `;
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

export type SavedFor = { people: string[]; datasets: string[] };

/**
 * Puts datasets in a buyer's Sample room for them, so they are there when
 * the buyer logs in. `to` is one invited address or a company's name, and a
 * company means every invited person at it, since a Sample room belongs to
 * a person. The datasets are those whose field contains `field` ("health"
 * finds "Healthcare"), or the refs listed. Saving one twice changes nothing,
 * and the buyer can take any of them out again.
 */
export async function saveForBuyer(input: { email?: unknown; company?: unknown; field?: unknown; refs?: unknown }): Promise<SavedFor> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const company = typeof input.company === "string" ? input.company.trim().toLowerCase() : "";
  const field = typeof input.field === "string" ? input.field.trim() : "";
  const refs = Array.isArray(input.refs) ? input.refs.filter((r): r is string => typeof r === "string").map((r) => r.trim().toUpperCase()) : [];
  if (!email === !company) throw new InviteError("Send email or company, one of them.");
  if (!field === (refs.length === 0)) throw new InviteError("Send field or refs, one of them.");

  const people = await db()<{ id: string; email: string }[]>`
    SELECT i.id, i.email
    FROM buyer_invites i
    LEFT JOIN buyers b ON b.id = i.buyer_id
    WHERE i.revoked_at IS NULL
      AND ${email ? db()`lower(i.email) = ${email}` : db()`lower(b.name) = ${company}`}
    ORDER BY i.id
  `;
  if (people.length === 0) throw new InviteError(email ? "That address is not invited." : "Nobody at that company is invited.");

  const datasets = await db()<{ ref: string }[]>`
    SELECT d.ref FROM sample_room_datasets d
    WHERE d.removed_at IS NULL
      AND ${field ? db()`d.field ILIKE ${`%${field.replace(/[%_\\]/g, "\\$&")}%`}` : db()`d.ref IN ${db()(refs)}`}
    ORDER BY d.position, d.ref
  `;
  if (datasets.length === 0) throw new InviteError("No dataset in the catalog matches.");

  for (const person of people) {
    await db()`
      INSERT INTO buyer_cart_items (invite_id, dataset_ref)
      SELECT ${person.id}, ref FROM unnest(${datasets.map((d) => d.ref)}::text[]) AS ref
      ON CONFLICT DO NOTHING
    `;
  }
  return { people: people.map((p) => p.email), datasets: datasets.map((d) => d.ref) };
}
