"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { MemberError, addColleague, changeColleagueRole, removeColleague } from "../../lib/buyer-members";

/* Each action finds the account from the session itself, and `lib/buyer-members`
   holds every change to that account and to what the member's role allows. */

export type AddPersonState = { status: "idle" | "error"; message?: string };

export async function addPersonAction(_prev: AddPersonState, formData: FormData): Promise<AddPersonState> {
  const buyer = await verifyBuyerSession();
  if (!buyer) return { status: "error", message: "Log in again to add someone." };
  try {
    await addColleague(buyer, {
      email: formData.get("email")?.toString(),
      name: formData.get("name")?.toString(),
      role: formData.get("role")?.toString(),
    });
  } catch (err) {
    if (err instanceof MemberError) return { status: "error", message: err.message };
    throw err;
  }
  revalidatePath("/settings");
  redirect("/settings");
}

const memberId = (formData: FormData) => Number(formData.get("memberId")?.toString() ?? "");

/* A refusal here means the page was stale or the form was forged: the page
   only draws a control the role allows. The list is drawn again either way. */
async function change(run: (buyer: NonNullable<Awaited<ReturnType<typeof verifyBuyerSession>>>) => Promise<void>) {
  const buyer = await verifyBuyerSession();
  if (!buyer) return;
  try {
    await run(buyer);
  } catch (err) {
    if (!(err instanceof MemberError)) throw err;
  }
  revalidatePath("/settings");
}

export async function removePersonAction(formData: FormData): Promise<void> {
  const id = memberId(formData);
  if (!Number.isSafeInteger(id)) return;
  await change((buyer) => removeColleague(buyer, id));
}

export async function changeRoleAction(formData: FormData): Promise<void> {
  const id = memberId(formData);
  if (!Number.isSafeInteger(id)) return;
  await change((buyer) => changeColleagueRole(buyer, id, formData.get("role")?.toString()));
}
