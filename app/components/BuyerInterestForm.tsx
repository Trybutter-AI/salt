"use client";

import { useActionState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { submitBuyerInterest, type BuyerInterestFormState } from "../actions/buyer";

const initialState: BuyerInterestFormState = { status: "idle" };

export default function BuyerInterestForm() {
  const [state, formAction, pending] = useActionState(submitBuyerInterest, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const searchParams = useSearchParams();
  const ask = searchParams.get("ask");

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
    }
  }, [state.status]);

  const fieldErr = state.fieldErrors ?? {};

  return (
    <form
      ref={formRef}
      action={formAction}
      className="formGrid"
      aria-label="Buyer interest"
      id="buyer-interest"
    >
      <label className="formField">
        <span className="formLabel">
          Name <span className="formReq">*</span>
        </span>
        <input
          name="name"
          type="text"
          autoComplete="name"
          required
          className="formInput"
          aria-invalid={Boolean(fieldErr.name) || undefined}
        />
        {fieldErr.name && (
          <span className="formFieldErr" role="alert">
            {fieldErr.name}
          </span>
        )}
      </label>

      <label className="formField">
        <span className="formLabel">
          Work email <span className="formReq">*</span>
        </span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          className="formInput"
          aria-invalid={Boolean(fieldErr.email) || undefined}
        />
        {fieldErr.email && (
          <span className="formFieldErr" role="alert">
            {fieldErr.email}
          </span>
        )}
      </label>

      <label className="formField formFieldWide">
        <span className="formLabel">What data do your models need?</span>
        <textarea
          name="useCase"
          rows={3}
          className="formInput formTextarea"
          placeholder="e.g. kitchen manipulation, 500+ hours of human demonstrations, RGB-D with force-torque"
          defaultValue={ask ? `Interested in: ${ask}` : undefined}
        />
      </label>

      <p className="formHint formFieldWide">
        Individual buyers aren&apos;t supported at this time.
      </p>

      <div className="formFooter">
        <button type="submit" className="formBtn" disabled={pending} aria-disabled={pending}>
          {pending ? "Sending…" : "Request access"}
          <span className="formArr" aria-hidden>
            →
          </span>
        </button>
        <p className={`formMsg formMsg-${state.status}`} aria-live="polite">
          {state.status === "success" && state.message}
          {state.status === "error" && !state.fieldErrors && state.message}
        </p>
      </div>
    </form>
  );
}
