import "server-only";
import { cache } from "react";
import { sql } from "./db";
import type { BuyerSession } from "./buyer-auth";
import { day } from "./format";
import { NDA_VERSION, ndaText } from "./nda-text.mjs";

/**
 * Who has signed the mutual NDA. The sample room, its pages and every file
 * in it, opens to a person only once they have signed the current version.
 */

export type SignedNda = { agreement: string; signedAt: Date };

/** What this person signed, or null. With no database nobody has signed. */
export const signedNda = cache(async (memberId: number): Promise<SignedNda | null> => {
  if (!sql) return null;
  const [row] = await sql<SignedNda[]>`
    SELECT agreement, signed_at AS "signedAt" FROM buyer_nda_signatures
    WHERE member_id = ${memberId} AND version = ${NDA_VERSION}
  `;
  return row ?? null;
});

/** Records a signature. Signing twice keeps the first. */
export async function signNda(
  buyer: Pick<BuyerSession, "memberId" | "buyerId" | "email">,
  signer: { company: string; name: string; title: string; address: string },
  from: { ip: string | null; userAgent: string | null }
): Promise<boolean> {
  if (!sql) return false;
  const now = new Date();
  const agreement = ndaText({ ...signer, email: buyer.email, date: day(now.toISOString()) ?? "" });
  await sql`
    INSERT INTO buyer_nda_signatures
      (member_id, buyer_id, version, email, company, name, title, address, agreement, ip, user_agent, signed_at)
    VALUES (${buyer.memberId}, ${buyer.buyerId}, ${NDA_VERSION}, ${buyer.email}, ${signer.company}, ${signer.name},
            ${signer.title}, ${signer.address}, ${agreement}, ${from.ip}, ${from.userAgent}, ${now})
    ON CONFLICT (member_id, version) DO NOTHING
  `;
  return true;
}
