"use server";

import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { inviteAdmin, renameSelf } from "../../lib/account";
import { sendAdminInvite } from "../../lib/invite-email";
import { captureServerEvent } from "../../lib/posthog-server";

/* Each action finds the buyer from the session itself: a form field never says whose account it is. */

export type AccountFormState = { status: "idle" | "done" | "error"; message?: string };

export async function renameAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to save." };
  await renameSelf(buyer.inviteId, formData.get("name")?.toString() ?? "");
  revalidatePath("/", "layout");
  return { status: "done", message: "Saved." };
}

export async function inviteAdminAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to invite." };
  if (buyer.buyerId === null || buyer.company === null) {
    return { status: "error", message: "Inviting opens with your first SOW or license." };
  }

  const result = await inviteAdmin(
    { inviteId: buyer.inviteId, buyerId: buyer.buyerId },
    formData.get("email")?.toString() ?? "",
    formData.get("name")?.toString() ?? ""
  );
  if (!result.ok) {
    const message = {
      email: "That is not an email address.",
      already: "That address is already on this account.",
      refused: "That address can't be invited here. Tell your Butter contact.",
    }[result.reason];
    return { status: "error", message };
  }

  const emailed = await sendAdminInvite(result.email, buyer.name, buyer.company);
  await captureServerEvent(`buyer:${buyer.email}`, "buyer_admin_invited", {});
  revalidatePath("/settings");
  return {
    status: "done",
    message: emailed ? `Invited ${result.email}.` : `Invited ${result.email}. No email was sent: tell them to log in with that address.`,
  };
}
