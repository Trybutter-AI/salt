"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql } from "../../lib/db";
import { endBuyerSession, findMember, startBuyerSession } from "../../lib/buyer-auth";
import { checkEmailCode, sendEmailCode } from "../../lib/auth/email-code";
import { LOGIN_CODE_COOKIE } from "../../lib/auth/cookies";
import { CODE_MINUTES } from "../../lib/auth/code-token.mjs";
import { emailDomain } from "../../lib/auth/kyb";
import { captureServerEvent } from "../../lib/posthog-server";
import { localPath } from "../../lib/urls";
import { clientAddress, loginAllowed, loginFailed, loginSucceeded } from "../../lib/auth/login-limit.mjs";

export type BuyerSignInState = {
  step: "email" | "code";
  email: string;
  error?: string;
  /** Development only, with no email set up: the code, to show on screen. */
  devCode?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function waitMessage(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Too many tries. Wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`;
}

/**
 * One form, two steps: the work email, then the code sent to it.
 *
 * An address that is not invited is answered the same way as one that is, and
 * sent nothing, so the form cannot be used to find out who is on the list.
 * Every code asked for and every wrong code counts against the address and
 * against where the request came from.
 */
export async function signInBuyer(prev: BuyerSignInState, formData: FormData): Promise<BuyerSignInState> {
  const intent = formData.get("intent")?.toString();
  if (intent === "restart") return { step: "email", email: "" };

  if (!sql) return { ...prev, error: "Sign-in is unavailable right now." };
  const from = clientAddress(await headers());

  if (prev.step === "email" || intent === "resend") {
    const typed = prev.step === "code" ? prev.email : (formData.get("email")?.toString() ?? "");
    const email = typed.trim().toLowerCase();
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return { step: "email", email: "", error: "Check your email address." };
    }
    const wait = loginAllowed(email, from);
    if (wait !== null) return { ...prev, email, error: waitMessage(wait) };
    loginFailed(email, from);

    const invite = await findMember(email);
    if (!invite) return { step: "code", email };

    const sent = await sendEmailCode(invite.email.toLowerCase());
    if (!sent.ok) return { step: "email", email: "", error: sent.reason };
    (await cookies()).set(LOGIN_CODE_COOKIE, sent.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: CODE_MINUTES * 60,
    });
    return { step: "code", email, devCode: sent.devCode };
  }

  const email = prev.email;
  const wait = loginAllowed(email, from);
  if (wait !== null) return { ...prev, error: waitMessage(wait) };

  const code = (formData.get("code")?.toString() ?? "").replace(/\D/g, "");
  const invite = await findMember(email);
  const jar = await cookies();
  if (!invite || !checkEmailCode(invite.email.toLowerCase(), code, jar.get(LOGIN_CODE_COOKIE)?.value)) {
    loginFailed(email, from);
    return { ...prev, error: "That code did not work. Check it, or ask for a new one." };
  }
  jar.delete(LOGIN_CODE_COOKIE);
  loginSucceeded(email);

  await startBuyerSession(invite);
  await captureServerEvent(`buyer:${invite.email}`, "buyer_logged_in", {
    method: "email_code",
    email_domain: emailDomain(invite.email),
  });

  revalidatePath("/", "layout");
  redirect(localPath(formData.get("next")?.toString(), "/samples"));
}

export async function logOutBuyer(): Promise<void> {
  await endBuyerSession();
  revalidatePath("/", "layout");
  redirect("/");
}
