"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { revalidatePath } from "next/cache";
import { canManage } from "../../lib/buyer-roles.mjs";
import { openCheckout, openMethodSetup, PAYMENT_OPEN, removeMethod } from "../../lib/payments";

/** This site's own address, for Stripe to send the buyer back to. */
async function origin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (configured && process.env.NODE_ENV === "production") return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}

/** Opens Stripe's Checkout page for one payment the buyer's company owes. */
export async function payAction(formData: FormData): Promise<void> {
  if (!PAYMENT_OPEN) redirect("/start");
  const buyer = await verifyBuyerSession();
  if (!buyer) redirect("/login?next=/payment");
  if (buyer.buyerId === null) redirect("/payment");

  const id = Number(formData.get("id"));
  /* Pay on an order's page comes back to that order. Nothing else is a place to return to. */
  const from = formData.get("back")?.toString() ?? "";
  const back = /^\/orders\/\d+$/.test(from) ? from : "/payment";
  let url: string | null = null;
  try {
    url = await openCheckout({ buyerId: buyer.buyerId, memberId: buyer.memberId, email: buyer.email }, id, await origin(), back);
  } catch (err) {
    console.error("[buyer payment] checkout not opened", err);
    redirect(`${back}?failed=1`);
  }
  /* No address: nothing owed under that id, or it was paid in another tab. */
  redirect(url ?? back);
}

/** Opens Stripe's page for saving the payment method each delivery is charged to. Owners and admins. */
export async function addMethodAction(): Promise<void> {
  if (!PAYMENT_OPEN) redirect("/start");
  const buyer = await verifyBuyerSession();
  if (!buyer) redirect("/login?next=/payment");
  if (buyer.buyerId === null || !canManage(buyer.role)) redirect("/payment");

  let url: string | null = null;
  try {
    url = await openMethodSetup({ buyerId: buyer.buyerId, memberId: buyer.memberId, email: buyer.email, company: buyer.company }, await origin());
  } catch (err) {
    console.error("[buyer payment] method page not opened", err);
  }
  redirect(url ?? "/payment?failed=1");
}

/** Forgets the saved payment method. Owners and admins. */
export async function removeMethodAction(): Promise<void> {
  if (!PAYMENT_OPEN) redirect("/start");
  const buyer = await verifyBuyerSession();
  if (!buyer) redirect("/login?next=/payment");
  if (buyer.buyerId !== null && canManage(buyer.role)) await removeMethod(buyer.buyerId);
  revalidatePath("/payment");
  redirect("/payment");
}
