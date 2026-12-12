import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { sql } from "./db";
import { generateSessionToken, hashToken } from "./auth/tokens";
import { BUYER_COOKIE } from "./auth/cookies";
import type { BuyerRole } from "./buyer-roles.mjs";

export { BUYER_COOKIE };

/**
 * Who is signed in to the buyer app.
 *
 * A buyer is an account, a row the seller app shares, and the people on it
 * are its members: a work email each, with a role. A member proves they own
 * their address, through Google or a code sent to it, and that is the whole
 * sign-in. There are no passwords.
 *
 * `buyerId` is the account, and is null for someone Butter added before they
 * have any business with it. The SOWs, licenses, delivery details and cart
 * belong to the account; `role` says what this member may change there.
 */
export type BuyerSession = {
  memberId: number;
  email: string;
  /** What to call them: their name, or the address. */
  name: string;
  buyerId: number | null;
  company: string | null;
  role: BuyerRole;
};

const SESSION_DAYS = 30;

type SessionRow = { memberId: string; email: string; name: string | null; buyerId: string | null; company: string | null; role: BuyerRole };

const toSession = (row: SessionRow): BuyerSession => ({
  memberId: Number(row.memberId),
  email: row.email,
  name: row.name?.trim() || row.email,
  buyerId: row.buyerId === null ? null : Number(row.buyerId),
  company: row.company,
  role: row.role,
});

/**
 * The session behind the cookie, or null. The member is checked on every
 * read, so removing one ends their sessions at once.
 */
export const verifyBuyerSession = cache(async (): Promise<BuyerSession | null> => {
  if (!sql) return null;

  const cookieStore = await cookies();
  const token = cookieStore.get(BUYER_COOKIE)?.value;
  if (!token) return null;

  const rows = await sql<SessionRow[]>`
    SELECT m.id AS "memberId", m.email, m.name, m.buyer_id AS "buyerId", b.name AS company, m.role
    FROM buyer_sessions s
    JOIN buyer_members m ON m.id = s.member_id AND m.revoked_at IS NULL
    LEFT JOIN buyers b ON b.id = m.buyer_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()
    LIMIT 1
  `;
  return rows[0] ? toSession(rows[0]) : null;
});

/** The member with this address, or null. Matched without regard to case. */
export async function findMember(email: string): Promise<BuyerSession | null> {
  if (!sql) return null;
  const typed = email.trim().toLowerCase();
  if (!typed) return null;

  const rows = await sql<SessionRow[]>`
    SELECT m.id AS "memberId", m.email, m.name, m.buyer_id AS "buyerId", b.name AS company, m.role
    FROM buyer_members m
    LEFT JOIN buyers b ON b.id = m.buyer_id
    WHERE lower(m.email) = ${typed} AND m.revoked_at IS NULL
    LIMIT 1
  `;
  return rows[0] ? toSession(rows[0]) : null;
}

/** Mints a session row and sets the cookie. The caller has checked the address is the person's. */
export async function startBuyerSession(member: Pick<BuyerSession, "memberId" | "buyerId">): Promise<void> {
  if (!sql) throw new Error("startBuyerSession called without a database");

  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await sql`
    INSERT INTO buyer_sessions (member_id, buyer_id, token_hash, expires_at)
    VALUES (${member.memberId}, ${member.buyerId}, ${hashToken(token)}, ${expiresAt})
  `;
  await sql`UPDATE buyer_members SET last_login_at = now() WHERE id = ${member.memberId}`;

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
