import "server-only";
import { redirect } from "next/navigation";
import { verifyBuyerSession, type BuyerSession } from "./buyer-auth";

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
