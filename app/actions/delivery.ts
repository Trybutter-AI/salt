"use server";

import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { canSaveDelivery, readDeliveryForm, removeDelivery, saveDelivery, type DeliveryErrors } from "../../lib/delivery";

export type DeliveryFormState = { status: "idle" | "saved" | "error"; message?: string; errors?: DeliveryErrors };

export async function saveDeliveryAction(_prev: DeliveryFormState, formData: FormData): Promise<DeliveryFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to save." };
  if (buyer.buyerId === null) return { status: "error", message: "Delivery opens with your first SOW or license." };
  if (!canSaveDelivery()) return { status: "error", message: "Delivery details can't be saved right now. Tell your Butter contact." };

  const read = readDeliveryForm(formData);
  if (!read.ok) return { status: "error", errors: read.errors };

  await saveDelivery(buyer.buyerId, buyer.inviteId, read.settings, read.secret);
  revalidatePath("/delivery");
  return { status: "saved" };
}

export async function removeDeliveryAction(): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer || buyer.buyerId === null) return;
  await removeDelivery(buyer.buyerId);
  revalidatePath("/delivery");
}
