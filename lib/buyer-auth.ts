import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { sql } from "./db";
import { generateSessionToken, hashToken } from "./auth/tokens";
import { BUYER_COOKIE } from "./auth/cookies";

export { BUYER_COOKIE };

/**
 * Who is signed in to the buyer app.
 *
 * A buyer account is an invitation: a work email on the list Butter keeps.
 * The person proves they own that address, through Google or a code sent to
 * it, and that is the whole sign-in. There are no passwords.
 *
 * `buyerId` is the company the person was invited from, a row the seller app
 * shares, and is null for someone invited before they have any business with
 * Butter. Their SOWs, licenses and delivery details belong to the company;
 * their cart belongs to them.
 */
export type BuyerSession = {
  inviteId: number;
  email: string;
  /** What to call them: the name on the invite, or the address. */
  name: string;
  buyerId: number | null;
  company: string | null;
};

export type BuyerInvite = Omit<BuyerSession, "name"> & { name: string | null };

const SESSION_DAYS = 30;

type SessionRow = { inviteId: string; email: string; name: string | null; buyerId: string | null; company: string | null };

const toSession = (row: SessionRow): BuyerSession => ({
  inviteId: Number(row.inviteId),
  email: row.email,
  name: row.name?.trim() || row.email,
  buyerId: row.buyerId === null ? null : Number(row.buyerId),
  company: row.company,
});

/**
 * The session behind the cookie, or null. The invite list is checked on
 * every read, so taking an address off it ends its sessions at once.
 */
export const verifyBuyerSession = cache(async (): Promise<BuyerSession | null> => {
  if (!sql) return null;

  const cookieStore = await cookies();
  const token = cookieStore.get(BUYER_COOKIE)?.value;
  if (!token) return null;

  const rows = await sql<SessionRow[]>`
    SELECT i.id AS "inviteId", i.email, i.name, i.buyer_id AS "buyerId", b.name AS company
    FROM buyer_sessions s
    JOIN buyer_invites i ON i.id = s.invite_id AND i.revoked_at IS NULL
    LEFT JOIN buyers b ON b.id = i.buyer_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()
    LIMIT 1
  `;
  return rows[0] ? toSession(rows[0]) : null;
});

/** The standing invite for an address, or null. Matched without regard to case. */
export async function findInvite(email: string): Promise<BuyerSession | null> {
  if (!sql) return null;
  const typed = email.trim().toLowerCase();
  if (!typed) return null;

  const rows = await sql<SessionRow[]>`
    SELECT i.id AS "inviteId", i.email, i.name, i.buyer_id AS "buyerId", b.name AS company
    FROM buyer_invites i
    LEFT JOIN buyers b ON b.id = i.buyer_id
    WHERE lower(i.email) = ${typed} AND i.revoked_at IS NULL
    LIMIT 1
  `;
  return rows[0] ? toSession(rows[0]) : null;
}

/** Mints a session row and sets the cookie. The caller has checked the address is the person's. */
export async function startBuyerSession(invite: Pick<BuyerSession, "inviteId" | "buyerId">): Promise<void> {
  if (!sql) throw new Error("startBuyerSession called without a database");

  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await sql`
    INSERT INTO buyer_sessions (invite_id, buyer_id, token_hash, expires_at)
    VALUES (${invite.inviteId}, ${invite.buyerId}, ${hashToken(token)}, ${expiresAt})
  `;
  await sql`UPDATE buyer_invites SET last_login_at = now() WHERE id = ${invite.inviteId}`;

  const cookieStore = await cookies();
  cookieStore.set(BUYER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

/** Deletes the session row as well as the cookie, so the token dies server-side. */
export async function endBuyerSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(BUYER_COOKIE)?.value;

  if (token && sql) {
    await sql`DELETE FROM buyer_sessions WHERE token_hash = ${hashToken(token)}`;
  }
  cookieStore.delete(BUYER_COOKIE);
}
