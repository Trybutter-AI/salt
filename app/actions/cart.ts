"use server";

import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { addToCart, removeFromCart, sendCart } from "../../lib/cart";
import { captureServerEvent } from "../../lib/posthog-server";

/* Each action finds the buyer from the session itself: a form field never says whose cart it is.
   The cart is the account's, so any member of it fills, empties and sends the same one. */

function refresh() {
  /* The sidebar counts what is saved, and it is on every buyer page. */
  revalidatePath("/", "layout");
}

export async function addToCartAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return;
  await addToCart(buyer, formData.get("ref")?.toString() ?? "");
  refresh();
}

export async function removeFromCartAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return;
  await removeFromCart(buyer, formData.get("ref")?.toString() ?? "");
  refresh();
}

/** Asks for a clean copy of one sample. Pressed on a sample not yet saved, it saves it too, so the room shows what was asked for. */
export async function requestSampleAction(formData: FormData): Promise<void> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return;
  const ref = formData.get("ref")?.toString() ?? "";
  await addToCart(buyer, ref);
  if (await sendCart(buyer, "", ref)) await captureServerEvent(`buyer:${buyer.email}`, "buyer_cart_sent", { samples: 1 });
  refresh();
}

export type SendCartState = { status: "idle" | "sent" | "error"; message?: string };

export async function sendCartAction(_prev: SendCartState, formData: FormData): Promise<SendCartState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to send." };
  const sent = await sendCart(buyer, formData.get("note")?.toString() ?? "");
  if (!sent) return { status: "error", message: "Nothing saved." };
  await captureServerEvent(`buyer:${buyer.email}`, "buyer_cart_sent", {});
  refresh();
  return { status: "sent" };
}
