"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { canManage } from "../../lib/buyer-roles.mjs";
import { readOrderForm } from "../../lib/order-terms.mjs";
import { acceptOrder, cancelOrder, placeOrder } from "../../lib/orders";

export type OrderFormState = { status: "idle" | "error"; message?: string; errors?: Record<string, string> };

/** Places a work order for the account and opens it. Any member can ask. */
export async function placeOrderAction(_prev: OrderFormState, formData: FormData): Promise<OrderFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to send." };
  if (buyer.buyerId === null) return { status: "error", message: "Work orders open once Butter has set up your account." };

  const read = readOrderForm(formData, new Date().toISOString().slice(0, 10));
  if (!read.ok) return { status: "error", errors: read.errors };

  const id = await placeOrder({ buyerId: buyer.buyerId, memberId: buyer.memberId }, read.order);
  revalidatePath("/orders");
  redirect(`/orders/${id}`);
}

/** Accepts Butter's price on an order. It commits the account, so only an owner or admin can. */
export async function acceptOrderAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  const id = Number(formData.get("id"));
  if (!buyer) redirect(`/login?next=/orders/${id}`);
  if (buyer.buyerId === null || !canManage(buyer.role) || !Number.isInteger(id)) return;
  await acceptOrder({ buyerId: buyer.buyerId, memberId: buyer.memberId }, id);
  revalidatePath("/orders", "layout");
}

/** Calls off an order nobody has accepted a price on. */
export async function cancelOrderAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  const id = Number(formData.get("id"));
  if (!buyer) redirect(`/login?next=/orders/${id}`);
  if (buyer.buyerId === null || !canManage(buyer.role) || !Number.isInteger(id)) return;
  await cancelOrder(buyer.buyerId, id);
  revalidatePath("/orders", "layout");
}
