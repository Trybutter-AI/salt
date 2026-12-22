"use server";

import Anthropic from "@anthropic-ai/sdk";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { answer, cleanHistory, type AgentReply, type BuyerState } from "../../lib/agent";
import { cartRefs } from "../../lib/cart";
import { getDelivery } from "../../lib/delivery";
import { listBuyerLicenses } from "../../lib/licenses";
import { countDue, PAYMENT_OPEN } from "../../lib/payments";

export type AskResult = (AgentReply & { saved: string[] }) | { error: string };

/** One turn of the Get started chat. The browser sends the conversation so far; the buyer comes from the session. */
export async function askAction(history: unknown): Promise<AskResult> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { error: "Log in again to continue." };

  const turns = cleanHistory(history);
  if (turns.length === 0) return { error: "Type what data you need." };

  const company = buyer.buyerId;
  const [saved, agreements, delivery, due] = await Promise.all([
    cartRefs(buyer),
    company === null ? [] : listBuyerLicenses(company),
    company === null ? null : getDelivery(company),
    company === null || !PAYMENT_OPEN ? null : countDue(company),
  ]);
  const state: BuyerState = {
    buyerId: company,
    saved: saved.size,
    hasCompany: company !== null,
    agreements: agreements.length,
    deliverySet: delivery !== null,
    paymentsDue: due,
  };

  try {
    return { ...(await answer(turns, state)), saved: [...saved] };
  } catch (err) {
    console.error("[get started] no answer", err);
    if (err instanceof Anthropic.RateLimitError) return { error: "Too many questions at once. Try again in a minute." };
    return { error: "That did not go through. Try again." };
  }
}
