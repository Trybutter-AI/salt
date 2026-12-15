"use server";

import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { canManage } from "../../lib/buyer-roles.mjs";
import {
  canSaveDelivery,
  readDeliveryForm,
  removeDelivery,
  removeOrderDelivery,
  saveDelivery,
  saveOrderDelivery,
  type DeliveryErrors,
} from "../../lib/delivery";

export type DeliveryFormState = { status: "idle" | "saved" | "error"; message?: string; errors?: DeliveryErrors };

export async function saveDeliveryAction(_prev: DeliveryFormState, formData: FormData): Promise<DeliveryFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to save." };
  if (buyer.buyerId === null) return { status: "error", message: "Delivery opens with your first SOW or license." };
  if (!canManage(buyer.role)) return { status: "error", message: "Only an owner or admin can change delivery details." };
  if (!canSaveDelivery()) return { status: "error", message: "Delivery details can't be saved right now. Tell your Butter contact." };

  const read = readDeliveryForm(formData);
  if (!read.ok) return { status: "error", errors: read.errors };

  /* With an order named, the destination is that order's own; otherwise the account's. */
  const order = formData.get("order");
  if (order !== null) {
    const id = Number(order);
    const saved = Number.isInteger(id) && id > 0 && (await saveOrderDelivery(buyer.buyerId, id, buyer.memberId, read.settings, read.secret));
    if (!saved) return { status: "error", message: "That order is not here." };
    revalidatePath(`/orders/${id}`, "layout");
    return { status: "saved" };
  }

  await saveDelivery(buyer.buyerId, buyer.memberId, read.settings, read.secret);
  revalidatePath("/delivery");
  return { status: "saved" };
}

export async function removeDeliveryAction(): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer || buyer.buyerId === null || !canManage(buyer.role)) return;
  await removeDelivery(buyer.buyerId);
  revalidatePath("/delivery");
}

/** Puts an order back on the account's destination. */
export async function removeOrderDeliveryAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  const id = Number(formData.get("order"));
  if (!buyer || buyer.buyerId === null || !canManage(buyer.role) || !Number.isInteger(id)) return;
  await removeOrderDelivery(buyer.buyerId, id);
  revalidatePath(`/orders/${id}`, "layout");
}
