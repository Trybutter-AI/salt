"use server";

import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { renameSelf } from "../../lib/account";

/* The action finds the member from the session itself: a form field never says whose name it is. */

export type AccountFormState = { status: "idle" | "done" | "error"; message?: string };

export async function renameAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to save." };
  await renameSelf(buyer.memberId, formData.get("name")?.toString() ?? "");
  revalidatePath("/", "layout");
  return { status: "done", message: "Saved." };
}
