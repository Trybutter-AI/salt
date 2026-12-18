"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { emailDomain } from "../../lib/auth/kyb";
import { clientAddress } from "../../lib/auth/login-limit.mjs";
import { signNda } from "../../lib/nda";
import { NDA_VERSION, readSigner } from "../../lib/nda-text.mjs";
import { captureServerEvent } from "../../lib/posthog-server";
import { localPath } from "../../lib/urls";

export type NdaFormState = {
  error?: string;
  /** What was typed, so a refused form comes back filled in. */
  typed?: { company: string; name: string; title: string; address: string };
};

/* Who is signing comes from the session, never from the form. */
export async function signNdaAction(_prev: NdaFormState, formData: FormData): Promise<NdaFormState> {
  const { typed, complete } = readSigner(formData);
  const buyer = await verifyBuyerSession();
  if (!buyer) return { error: "Log in again to sign.", typed };
  /* A page left open over a change of wording shows text that is no longer the agreement. */
  if (formData.get("version") !== NDA_VERSION) return { error: "The agreement changed. Reload to read it.", typed };
  if (!complete) return { error: "Fill in every field and tick the box.", typed };

  const sent = await headers();
  const signed = await signNda(buyer, typed, {
    ip: clientAddress(sent),
    userAgent: sent.get("user-agent")?.slice(0, 500) ?? null,
  });
  if (!signed) return { error: "Signing is unavailable right now.", typed };
  await captureServerEvent(`buyer:${buyer.email}`, "buyer_nda_signed", {
    version: NDA_VERSION,
    email_domain: emailDomain(buyer.email),
  });

  revalidatePath("/", "layout");
  redirect(localPath(formData.get("next")?.toString(), "/samples"));
}
