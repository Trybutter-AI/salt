import "server-only";
import { redirect } from "next/navigation";
import { verifyBuyerSession, type BuyerSession } from "./buyer-auth";
import { roomOpen } from "./nda";

/**
 * The session every buyer app page starts from, or a trip to the sign-in form.
 *
 * `next` carries the page that was asked for, so a bookmarked page still
 * opens after signing in rather than landing on the index.
 */
export async function requireBuyer(path: string): Promise<BuyerSession> {
  const buyer = await verifyBuyerSession();
  if (!buyer) redirect(`/login?next=${encodeURIComponent(path)}`);
  return buyer;
}

/** The session a sample room page starts from: signed in, and the mutual NDA signed or on file, or a trip to whichever is missing. */
export async function requireRoom(path: string): Promise<BuyerSession> {
  const buyer = await requireBuyer(path);
  if (!(await roomOpen(buyer.memberId, buyer.buyerId))) redirect(`/samples/nda?next=${encodeURIComponent(path)}`);
  return buyer;
}
