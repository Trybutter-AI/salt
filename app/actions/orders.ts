"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { canManage } from "../../lib/buyer-roles.mjs";
import { cleanDraft, draftFields, readOrderChange, readOrderForm } from "../../lib/order-terms.mjs";
import { acceptOrder, cancelOrder, changeOrder, getOrder, placeOrder } from "../../lib/orders";

export type SendOrderResult = { id: number } | { error: string };

/**
 * Places an order of either kind, with its bid, from the chat's cards and says
 * which one it is. An owner or admin's goes on the market at once; a member's
 * waits for one of them. The picks are checked again here, whatever the cards
 * let through.
 */
export async function sendOrderAction(draft: unknown): Promise<SendOrderResult> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { error: "Log in again to send." };
  if (buyer.buyerId === null) return { error: "Orders open once Butter has set up your account." };

  const read = readOrderForm(draftFields(cleanDraft(draft)), new Date().toISOString().slice(0, 10));
  if (!read.ok) return { error: Object.values(read.errors)[0] };

  const id = await placeOrder({ buyerId: buyer.buyerId, memberId: buyer.memberId, commits: canManage(buyer.role) }, read.order);
  revalidatePath("/orders", "layout");
  revalidatePath("/market");
  return { id };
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

export type ChangeOrderState = { error?: string; saved?: boolean };

/** Changes the bid, and an off the shelf order's expiry, while nothing is matched to the order. It commits the account, so only an owner or admin can. */
export async function changeOrderAction(_prev: ChangeOrderState, formData: FormData): Promise<ChangeOrderState> {
  const buyer = await verifyBuyerSession();
  const id = Number(formData.get("id"));
  if (!buyer) redirect(`/login?next=/orders/${id}`);
  if (buyer.buyerId === null || !canManage(buyer.role) || !Number.isInteger(id)) return { error: "An owner or admin changes an order." };
  const order = await getOrder(buyer.buyerId, id);
  if (!order) return { error: "That order is not here." };
  const read = readOrderChange(formData, order.kind, new Date().toISOString().slice(0, 10));
  if (!read.ok) return { error: read.error };
  const changed = await changeOrder(buyer.buyerId, id, read);
  if (!changed) return { error: "This order has been matched, so it can no longer be changed." };
  revalidatePath("/orders", "layout");
  revalidatePath("/market");
  return { saved: true };
}
