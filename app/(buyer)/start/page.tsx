import type { Metadata } from "next";
import StartChat from "../../components/buyer/StartChat";
import { requireBuyer } from "../../../lib/buyer-portal";
import { cartRefs } from "../../../lib/cart";

export const metadata: Metadata = { title: "Get started", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The signed-in home: a chat. The buyer says what data they need, and the
 * agent searches the index, shows what fits and says what to do next. An in
 * the wild order is placed here as well, on cards the agent brings up.
 */
export default async function StartPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order } = await searchParams;
  const buyer = await requireBuyer(order === "new" ? "/start?order=new" : "/start");
  const saved = await cartRefs(buyer);
  /* `?order=new` is where New order leads: the chat opens on the first card of an in the wild order. */
  return <StartChat saved={[...saved]} canOrder={buyer.buyerId !== null} startOrder={order === "new"} />;
}
