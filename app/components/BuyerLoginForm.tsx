"use client";

import { useActionState } from "react";
import { signInBuyer, type BuyerSignInState } from "../actions/buyer-auth";

const initialState: BuyerSignInState = { step: "email", email: "" };

/** The work email, then the code sent to it. */
export default function BuyerLoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(signInBuyer, initialState);

  return (
    <form action={formAction} className="formGrid" aria-label="Buyer log in">
      {next ? <input type="hidden" name="next" value={next} /> : null}

      {state.step === "email" ? (
        <label className="formField formFieldWide">
          <span className="formLabel">Work email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            className="formInput"
            aria-invalid={Boolean(state.error) || undefined}
          />
        </label>
      ) : (
        <>
          <p className="formHint formFieldWide">
            If {state.email} is invited, a six digit code is on its way there.
          </p>
          {state.devCode && (
            <p className="formHint formFieldWide">Development code: {state.devCode}</p>
          )}
          <label className="formField formFieldWide">
            <span className="formLabel">Code</span>
            <input
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              autoFocus
              className="formInput"
              aria-invalid={Boolean(state.error) || undefined}
            />
          </label>
        </>
      )}

      <div className="formFooter">
        <button type="submit" className="formBtn" disabled={pending} aria-disabled={pending}>
          {state.step === "email" ? "Send code" : "Log in"}
          <span className="formArr" aria-hidden>
            →
          </span>
        </button>
        {state.step === "code" && (
          <>
            <button type="submit" name="intent" value="resend" className="formLinkBtn" disabled={pending} formNoValidate>
              Resend
            </button>
            <button type="submit" name="intent" value="restart" className="formLinkBtn" disabled={pending} formNoValidate>
              Change email
            </button>
          </>
        )}
        <p className="formMsg formMsg-error" aria-live="polite">
          {state.error}
        </p>
      </div>
    </form>
  );
}
