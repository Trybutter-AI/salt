"use server";

import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { addToCart, removeFromCart, sendCart } from "../../lib/cart";
import { captureServerEvent } from "../../lib/posthog-server";

/* Each action finds the buyer from the session itself: a form field never says whose cart it is. */

function refresh() {
  revalidatePath("/sample-room", "layout");
  revalidatePath("/cart");
}

export async function addToCartAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return;
  await addToCart(buyer.inviteId, formData.get("ref")?.toString() ?? "");
  refresh();
}

export async function removeFromCartAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return;
  await removeFromCart(buyer.inviteId, formData.get("ref")?.toString() ?? "");
  refresh();
}

export type SendCartState = { status: "idle" | "sent" | "error"; message?: string };

export async function sendCartAction(_prev: SendCartState, formData: FormData): Promise<SendCartState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to send your cart." };
  const sent = await sendCart(buyer.inviteId, formData.get("note")?.toString() ?? "");
  if (!sent) return { status: "error", message: "Your cart is empty." };
  await captureServerEvent(`buyer:${buyer.email}`, "buyer_cart_sent", {});
  refresh();
  return { status: "sent" };
}
