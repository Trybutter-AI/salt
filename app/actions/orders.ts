"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { canManage } from "../../lib/buyer-roles.mjs";
import { readOrderForm } from "../../lib/order-terms.mjs";
import { acceptOrder, cancelOrder, placeOrder } from "../../lib/orders";

export type OrderFormState = { status: "idle" | "error"; message?: string; errors?: Record<string, string> };

/** Places a work order with its bid and opens it. An owner or admin's goes on the market at once; a member's waits for one of them. */
export async function placeOrderAction(_prev: OrderFormState, formData: FormData): Promise<OrderFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to send." };
  if (buyer.buyerId === null) return { status: "error", message: "Work orders open once Butter has set up your account." };

  const read = readOrderForm(formData, new Date().toISOString().slice(0, 10));
  if (!read.ok) return { status: "error", errors: read.errors };

  const id = await placeOrder({ buyerId: buyer.buyerId, memberId: buyer.memberId, commits: canManage(buyer.role) }, read.order);
  revalidatePath("/orders");
  revalidatePath("/market");
  redirect(`/orders/${id}`);
}

/** Accepts the price on an order a member placed. It commits the account, so only an owner or admin can. */
export async function acceptOrderAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  const id = Number(formData.get("id"));
  if (!buyer) redirect(`/login?next=/orders/${id}`);
  if (buyer.buyerId === null || !canManage(buyer.role) || !Number.isInteger(id)) return;
  await acceptOrder({ buyerId: buyer.buyerId, memberId: buyer.memberId }, id);
  revalidatePath("/orders", "layout");
  revalidatePath("/market");
}

/** Calls off an order nothing has been matched to. */
export async function cancelOrderAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  const id = Number(formData.get("id"));
  if (!buyer) redirect(`/login?next=/orders/${id}`);
  if (buyer.buyerId === null || !canManage(buyer.role) || !Number.isInteger(id)) return;
  await cancelOrder(buyer.buyerId, id);
  revalidatePath("/orders", "layout");
  revalidatePath("/market");
}
