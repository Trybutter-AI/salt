import type { Metadata } from "next";
import { redirect } from "next/navigation";
import OrderForm from "../../../components/buyer/OrderForm";
import { requireBuyer } from "../../../../lib/buyer-portal";

export const metadata: Metadata = { title: "New order", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Commission footage: what to record, where, on what rig, how much. */
export default async function NewOrderPage() {
  const buyer = await requireBuyer("/orders/new");
  if (buyer.buyerId === null) redirect("/orders");

  return (
    <main className="buyerPage">
      <h1 className="buyerH2 buyerH2First">New order</h1>
      <OrderForm />
    </main>
  );
}
