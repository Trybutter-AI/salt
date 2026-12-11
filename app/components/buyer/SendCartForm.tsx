"use client";

import { useActionState } from "react";
import { sendCartAction, type SendCartState } from "../../actions/cart";

const initialState: SendCartState = { status: "idle" };

export default function SendCartForm() {
  const [state, formAction, pending] = useActionState(sendCartAction, initialState);

  return (
    <form action={formAction} className="formGrid buyerForm" aria-label="Send cart">
      <label className="formField formFieldWide">
        <span className="formLabel">Note</span>
        <textarea name="note" rows={3} maxLength={2000} className="formInput formTextarea" />
      </label>
      <div className="formFooter">
        <button type="submit" className="formBtn" disabled={pending} aria-disabled={pending}>
          Request
          <span className="formArr" aria-hidden>
            →
          </span>
        </button>
        <p className={`formMsg formMsg-${state.status === "error" ? "error" : "success"}`} aria-live="polite">
          {state.status === "error" && state.message}
        </p>
      </div>
    </form>
  );
}
