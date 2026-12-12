import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "./db";
import type { BuyerSession } from "./buyer-auth";
import { canChangeRole, canRemove, isBuyerRole, rolesToGive, sameEmailDomain, type BuyerRole } from "./buyer-roles.mjs";

/**
 * The members of buyer accounts: the work emails that may sign in to the
 * buyer app, and the role each has on its account.
 *
 * Two hands write here. Butter, through the operator route, adds anyone to
 * any account or to none. An account's own owners and admins add and remove
 * their colleagues from the People page, inside what `lib/buyer-roles.mjs`
 * allows and only at their own email domain, so the list of who may open the
 * sample room stays one Butter chose.
 */

export class MemberError extends Error {}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type MemberRecord = {
  email: string;
  name: string | null;
  company: string | null;
  role: BuyerRole;
  note: string | null;
  invitedAt: Date;
  lastLoginAt: Date | null;
};

function db() {
  if (!sql) throw new MemberError("Database unavailable.");
  return sql;
}

function address(raw: unknown): string {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw new MemberError("That is not an email address.");
  return email;
}

const optional = (raw: unknown, max: number) => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, max) : null);

/**
 * Moves what a person gathered before they had an account onto the account:
 * their cart lines, less any dataset the account's cart already holds, and
 * the carts they sent.
 */
async function adoptCart(tx: TransactionSql, memberId: string | number, buyerId: string | number): Promise<void> {
  await tx`
    UPDATE buyer_cart_items c SET buyer_id = ${buyerId}
    WHERE c.member_id = ${memberId} AND c.buyer_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM buyer_cart_items held WHERE held.buyer_id = ${buyerId} AND held.dataset_ref = c.dataset_ref
      )
  `;
  await tx`DELETE FROM buyer_cart_items WHERE member_id = ${memberId} AND buyer_id IS NULL`;
  await tx`UPDATE buyer_cart_requests SET buyer_id = ${buyerId} WHERE member_id = ${memberId} AND buyer_id IS NULL`;
}

/**
 * Butter adds an address, or puts it back. `company` names a buyer the
 * seller app already has, exactly as it is written there; leave it out for
 * someone who has no SOW or license with Butter yet. `role` is what they may
 * do on that account, a member unless said.
 */
export async function addMember(input: {
  email: unknown;
  company?: unknown;
  name?: unknown;
  note?: unknown;
  role?: unknown;
}): Promise<{ email: string; company: string | null; role: BuyerRole }> {
  const email = address(input.email);
  const company = optional(input.company, 200);
  if (input.role !== undefined && input.role !== null && !isBuyerRole(input.role)) {
    throw new MemberError("role is owner, admin or member.");
  }
  const role: BuyerRole | null = isBuyerRole(input.role) ? input.role : null;

  let buyer: { id: string; name: string } | undefined;
  if (company) {
    [buyer] = await db()<{ id: string; name: string }[]>`
      SELECT id, name FROM buyers WHERE lower(name) = ${company.toLowerCase()} LIMIT 1
    `;
    if (!buyer) throw new MemberError(`No buyer named ${company}. Add the company in Butter App first, or leave company out.`);
  }

  const saved = await db().begin(async (tx) => {
    const [row] = await tx<{ id: string; buyerId: string | null; role: BuyerRole }[]>`
      INSERT INTO buyer_members (email, name, buyer_id, note, role)
      VALUES (${email}, ${optional(input.name, 200)}, ${buyer?.id ?? null}, ${optional(input.note, 500)}, COALESCE(${role}, 'member'))
      ON CONFLICT (lower(email)) DO UPDATE SET
        revoked_at = NULL,
        name = COALESCE(EXCLUDED.name, buyer_members.name),
        buyer_id = COALESCE(EXCLUDED.buyer_id, buyer_members.buyer_id),
        note = COALESCE(EXCLUDED.note, buyer_members.note),
        role = COALESCE(${role}, buyer_members.role)
      RETURNING id, buyer_id AS "buyerId", role
    `;
    if (row.buyerId !== null) await adoptCart(tx, row.id, row.buyerId);
    return row;
  });
  return { email, company: buyer?.name ?? null, role: saved.role };
}

/** Butter removes an address and ends its sessions. Whether it was there. */
export async function removeMember(rawEmail: unknown): Promise<boolean> {
  const email = address(rawEmail);
  const gone = await db()<{ id: string }[]>`
    UPDATE buyer_members SET revoked_at = now()
    WHERE lower(email) = ${email} AND revoked_at IS NULL
    RETURNING id
  `;
  if (gone.length === 0) return false;
  await db()`DELETE FROM buyer_sessions WHERE member_id = ${gone[0].id}`;
  return true;
}

export async function listMembers(): Promise<MemberRecord[]> {
  return db()<MemberRecord[]>`
    SELECT m.email, m.name, b.name AS company, m.role, m.note,
           m.invited_at AS "invitedAt", m.last_login_at AS "lastLoginAt"
    FROM buyer_members m
    LEFT JOIN buyers b ON b.id = m.buyer_id
    WHERE m.revoked_at IS NULL
    ORDER BY m.invited_at, m.id
  `;
}

export type CartRequestRecord = { id: number; email: string; company: string | null; datasets: string[]; note: string | null; createdAt: Date };

/** Every cart sent to Butter, newest first, for Butter to act on. */
export async function listCartRequests(): Promise<CartRequestRecord[]> {
  const rows = await db()<(Omit<CartRequestRecord, "id"> & { id: string })[]>`
    SELECT r.id, m.email, b.name AS company, r.dataset_refs AS datasets, r.note, r.created_at AS "createdAt"
    FROM buyer_cart_requests r
    JOIN buyer_members m ON m.id = r.member_id
    LEFT JOIN buyers b ON b.id = COALESCE(r.buyer_id, m.buyer_id)
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT 200
  `;
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

export type SavedFor = { company: string | null; datasets: string[] };

/**
 * Butter puts datasets in a buyer's Sample room for them, so they are there
 * when the buyer logs in. `company` names the account; `email` names one of
 * its members instead, or a person with no account, whose own room it then
 * is. The datasets are those whose field contains `field` ("health" finds
 * "Healthcare"), or the refs listed. Saving one twice changes nothing, and
 * the buyer can take any of them out again.
 */
export async function saveForBuyer(input: { email?: unknown; company?: unknown; field?: unknown; refs?: unknown }): Promise<SavedFor> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const company = typeof input.company === "string" ? input.company.trim().toLowerCase() : "";
  const field = typeof input.field === "string" ? input.field.trim() : "";
  const refs = Array.isArray(input.refs) ? input.refs.filter((r): r is string => typeof r === "string").map((r) => r.trim().toUpperCase()) : [];
  if (!email === !company) throw new MemberError("Send email or company, one of them.");
  if (!field === (refs.length === 0)) throw new MemberError("Send field or refs, one of them.");

  /* A line keeps the member behind it. For a company that is its first
     owner, or failing one whoever has been on the account longest. */
  const [holder] = await db()<{ memberId: string; buyerId: string | null; company: string | null }[]>`
    SELECT m.id AS "memberId", m.buyer_id AS "buyerId", b.name AS company
    FROM buyer_members m
    LEFT JOIN buyers b ON b.id = m.buyer_id
    WHERE m.revoked_at IS NULL
      AND ${email ? db()`lower(m.email) = ${email}` : db()`lower(b.name) = ${company}`}
    ORDER BY array_position(ARRAY['owner', 'admin', 'member'], m.role), m.invited_at, m.id
    LIMIT 1
  `;
  if (!holder) throw new MemberError(email ? "That address is not a member." : "Nobody is on an account with that name.");

  const datasets = await db()<{ ref: string }[]>`
    SELECT d.ref FROM sample_room_datasets d
    WHERE d.removed_at IS NULL
      AND ${field ? db()`d.field ILIKE ${`%${field.replace(/[%_\\]/g, "\\$&")}%`}` : db()`d.ref IN ${db()(refs)}`}
    ORDER BY d.position, d.ref
  `;
  if (datasets.length === 0) throw new MemberError("No dataset in the catalog matches.");

  await db()`
    INSERT INTO buyer_cart_items (member_id, buyer_id, dataset_ref)
    SELECT ${holder.memberId}, ${holder.buyerId}, ref FROM unnest(${datasets.map((d) => d.ref)}::text[]) AS ref
    ON CONFLICT DO NOTHING
  `;
  return { company: holder.company, datasets: datasets.map((d) => d.ref) };
}

/* What an account's own people do. Every query is held to the actor's
   account, so an id from another account matches nothing. */

export type Colleague = { memberId: number; email: string; name: string | null; role: BuyerRole; lastLoginAt: Date | null };

type Actor = Pick<BuyerSession, "memberId" | "buyerId" | "email" | "role">;

/** Everyone on the account, owners first. */
export async function listColleagues(buyerId: number): Promise<Colleague[]> {
  if (!sql) return [];
  const rows = await sql<(Omit<Colleague, "memberId"> & { memberId: string })[]>`
    SELECT id AS "memberId", email, name, role, last_login_at AS "lastLoginAt"
    FROM buyer_members
    WHERE buyer_id = ${buyerId} AND revoked_at IS NULL
    ORDER BY array_position(ARRAY['owner', 'admin', 'member'], role), lower(email)
  `;
  return rows.map((r) => ({ ...r, memberId: Number(r.memberId) }));
}

async function colleague(actor: Actor, memberId: number): Promise<{ memberId: number; role: BuyerRole }> {
  const [row] = await db()<{ role: BuyerRole }[]>`
    SELECT role FROM buyer_members
    WHERE id = ${memberId} AND buyer_id = ${actor.buyerId} AND revoked_at IS NULL
  `;
  if (!row) throw new MemberError("That person is not on this account.");
  return { memberId, role: row.role };
}

/** An owner or admin adds a colleague at their own email domain. */
export async function addColleague(actor: Actor, input: { email: unknown; name?: unknown; role?: unknown }): Promise<void> {
  if (actor.buyerId === null) throw new MemberError("You are not on an account yet.");
  const buyerId = actor.buyerId;
  const role = isBuyerRole(input.role) ? input.role : "member";
  if (!rolesToGive(actor.role).includes(role)) throw new MemberError("Your role can't add someone with that role.");

  const email = address(input.email);
  if (!sameEmailDomain(actor.email, email)) {
    throw new MemberError(`Use an address at ${actor.email.slice(actor.email.lastIndexOf("@") + 1)}. Ask your Butter contact to add anyone else.`);
  }
  const name = optional(input.name, 200);

  await db().begin(async (tx) => {
    const [existing] = await tx<{ id: string; buyerId: string | null; standing: boolean }[]>`
      SELECT id, buyer_id AS "buyerId", revoked_at IS NULL AS standing
      FROM buyer_members WHERE lower(email) = ${email} FOR UPDATE
    `;
    if (existing?.standing && existing.buyerId !== null) {
      throw new MemberError(
        Number(existing.buyerId) === buyerId ? "That address is already on this account." : "That address is on another account."
      );
    }
    if (existing) {
      await tx`
        UPDATE buyer_members SET
          buyer_id = ${buyerId}, role = ${role}, revoked_at = NULL, added_by = ${actor.memberId},
          name = COALESCE(${name}, name)
        WHERE id = ${existing.id}
      `;
      await adoptCart(tx, existing.id, buyerId);
    } else {
      await tx`
        INSERT INTO buyer_members (email, name, buyer_id, role, added_by)
        VALUES (${email}, ${name}, ${buyerId}, ${role}, ${actor.memberId})
      `;
    }
  });
}

/** Removes a colleague and ends their sessions. */
export async function removeColleague(actor: Actor, memberId: number): Promise<void> {
  const target = await colleague(actor, memberId);
  if (!canRemove(actor, target)) throw new MemberError("Your role can't remove that person.");
  await db().begin(async (tx) => {
    await tx`UPDATE buyer_members SET revoked_at = now() WHERE id = ${memberId} AND buyer_id = ${actor.buyerId}`;
    await tx`DELETE FROM buyer_sessions WHERE member_id = ${memberId}`;
  });
}

export async function changeColleagueRole(actor: Actor, memberId: number, role: unknown): Promise<void> {
  const target = await colleague(actor, memberId);
  if (!isBuyerRole(role) || !canChangeRole(actor, target)) throw new MemberError("Only an owner can change a role.");
  await db()`UPDATE buyer_members SET role = ${role} WHERE id = ${memberId} AND buyer_id = ${actor.buyerId}`;
}
