"use server";

import { sql } from "../../lib/db";
import { emailDomain, isWorkEmail } from "../../lib/auth/kyb";
import { captureServerEvent } from "../../lib/posthog-server";

type FieldKey = "name" | "email";

export type BuyerInterestFormState = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Partial<Record<FieldKey, string>>;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function submitBuyerInterest(
  _prev: BuyerInterestFormState,
  formData: FormData
): Promise<BuyerInterestFormState> {
  const name = (formData.get("name")?.toString() ?? "").trim();
  const email = (formData.get("email")?.toString() ?? "").trim().toLowerCase();
  const useCase = (formData.get("useCase")?.toString() ?? "").trim();

  const fieldErrors: BuyerInterestFormState["fieldErrors"] = {};
  if (!name) fieldErrors.name = "Please add your name.";
  if (!email || !EMAIL_RE.test(email)) {
    fieldErrors.email = "Enter a valid email.";
  } else if (!isWorkEmail(email)) {
    fieldErrors.email = "Use your work email — personal/free email domains aren't accepted.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", message: "Some required fields need attention.", fieldErrors };
  }

  if (!sql) {
    return { status: "error", message: "Submission is unavailable right now." };
  }

  /* A request is a note to Butter and nothing more. Accounts are by
     invitation: Butter reads this and adds the address to the invite list,
     which is what lets it sign in. */
  await sql`
    INSERT INTO buyer_interest (name, email, use_case)
    VALUES (${name}, ${email}, ${useCase || null})
  `;

  await captureServerEvent(`buyer:${email}`, "buyer_interest_submitted", {
    email_domain: emailDomain(email),
    $set: { email, name },
  });

  return {
    status: "success",
    message: "Request received. We will email you when your address is invited.",
  };
}
