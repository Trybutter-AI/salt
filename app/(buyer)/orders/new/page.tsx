import { redirect } from "next/navigation";
import { requireBuyer } from "../../../../lib/buyer-portal";

export const dynamic = "force-dynamic";

/**
 * A new order is placed in the chat, on cards the agent brings up one step at
 * a time. `?kind=shelf` is an off the shelf order; anything else is in the wild.
 */
export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  const { kind } = await searchParams;
  const shelf = kind === "shelf";
  const buyer = await requireBuyer(shelf ? "/orders/new?kind=shelf" : "/orders/new");
  redirect(buyer.buyerId === null ? "/orders" : shelf ? "/start?order=shelf" : "/start?order=new");
}
