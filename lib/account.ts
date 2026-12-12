import "server-only";
import { sql } from "./db";

/**
 * What a buyer can change about their own account: the name they go by, and
 * who else from their company is on it.
 *
 * Everyone on a company's account is an admin of it: they see the same SOWs,
 * delivery details and payments, and any of them can invite another. An
 * invite made here joins the inviter's company and no other.
 *
 * A buyer cannot bring back an address Butter took off the list, or move one
 * that is on another company's account: any address the list has ever held
 * is refused, with one answer for all of them so the form does not say why.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Admin = { email: string; name: string | null; lastLoginAt: Date | null; you: boolean };

/** Sets the name on the buyer's own invite. An empty name falls back to the address. */
export async function renameSelf(inviteId: number, rawName: string): Promise<void> {
  if (!sql) return;
  const name = rawName.trim().slice(0, 200) || null;
  await sql`UPDATE buyer_invites SET name = ${name} WHERE id = ${inviteId}`;
}

/** The name as stored, which is null when the header is showing the address. */
export async function storedName(inviteId: number): Promise<string> {
  if (!sql) return "";
  const [row] = await sql<{ name: string | null }[]>`SELECT name FROM buyer_invites WHERE id = ${inviteId}`;
  return row?.name ?? "";
}

export async function listAdmins(buyerId: number, inviteId: number): Promise<Admin[]> {
  if (!sql) return [];
  return sql<Admin[]>`
    SELECT email, name, last_login_at AS "lastLoginAt", id = ${inviteId} AS you
    FROM buyer_invites
    WHERE buyer_id = ${buyerId} AND revoked_at IS NULL
    ORDER BY invited_at, id
  `;
}

export type InviteAdminResult = { ok: true; email: string } | { ok: false; reason: "email" | "already" | "refused" };

export async function inviteAdmin(
  inviter: { inviteId: number; buyerId: number },
  rawEmail: string,
  rawName: string
): Promise<InviteAdminResult> {
  if (!sql) return { ok: false, reason: "refused" };
  const email = rawEmail.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return { ok: false, reason: "email" };

  const inserted = await sql`
    INSERT INTO buyer_invites (email, name, buyer_id, invited_by)
    VALUES (${email}, ${rawName.trim().slice(0, 200) || null}, ${inviter.buyerId}, ${inviter.inviteId})
    ON CONFLICT (lower(email)) DO NOTHING
    RETURNING id
  `;
  if (inserted.length > 0) return { ok: true, email };

  const [here] = await sql`
    SELECT 1 FROM buyer_invites WHERE lower(email) = ${email} AND buyer_id = ${inviter.buyerId} AND revoked_at IS NULL
  `;
  return { ok: false, reason: here ? "already" : "refused" };
}
