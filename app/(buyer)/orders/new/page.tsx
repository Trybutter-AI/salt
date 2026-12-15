import { redirect } from "next/navigation";
import { requireBuyer } from "../../../../lib/buyer-portal";

export const dynamic = "force-dynamic";

/** A new in the wild order is placed in the chat, on cards the agent brings up one step at a time. */
export default async function NewOrderPage() {
  const buyer = await requireBuyer("/orders/new");
  redirect(buyer.buyerId === null ? "/orders" : "/start?order=new");
}
