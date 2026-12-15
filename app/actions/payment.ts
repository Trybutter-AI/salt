"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { openCheckout, PAYMENT_OPEN } from "../../lib/payments";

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
