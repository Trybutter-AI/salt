import type { Metadata } from "next";
import StartChat from "../../components/buyer/StartChat";
import { requireBuyer } from "../../../lib/buyer-portal";
import { cartRefs } from "../../../lib/cart";

export const metadata: Metadata = { title: "Get started", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The signed-in home: a chat. The buyer says what data they need, and the
 * agent searches the index, shows what fits and says what to do next.
 */
export default async function StartPage() {
  const buyer = await requireBuyer("/start");
  const saved = await cartRefs(buyer.inviteId);
  return <StartChat saved={[...saved]} />;
}
