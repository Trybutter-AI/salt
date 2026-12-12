"use client";

import { useActionState } from "react";
import { sendCartAction, type SendCartState } from "../../actions/cart";

const initialState: SendCartState = { status: "idle" };

export default function SendCartForm() {
  const [state, formAction, pending] = useActionState(sendCartAction, initialState);

  return (
    <form action={formAction} className="formGrid buyerForm" aria-label="Request saved samples">
      <div className="formFooter">
        <button type="submit" className="buyerBtn" disabled={pending} aria-disabled={pending}>
          Request
        </button>
        <p className={`formMsg formMsg-${state.status === "error" ? "error" : "success"}`} aria-live="polite">
          {state.status === "sent" && "Sent."}
          {state.status === "error" && state.message}
        </p>
      </div>
    </form>
  );
}
