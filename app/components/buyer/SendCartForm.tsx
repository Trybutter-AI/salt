"use client";

import { useActionState } from "react";
import { sendCartAction, type SendCartState } from "../../actions/cart";

const initialState: SendCartState = { status: "idle" };

/**
 * Asks for a clean copy of every saved sample at once. `requested` says each
 * one has been asked for already. The button then rests, with "Requested"
 * beside it, until a sample is saved that has not been.
 */
export default function SendCartForm({ requested }: { requested: boolean }) {
  const [state, formAction, pending] = useActionState(sendCartAction, initialState);

  return (
    <form action={formAction} className="formGrid buyerForm" aria-label="Request saved samples">
      <div className="formFooter">
        <button type="submit" className="buyerBtn" disabled={pending || requested} aria-disabled={pending || requested}>
          Request
        </button>
        <p className={`formMsg formMsg-${requested ? "success" : "error"}`} aria-live="polite">
          {requested ? "Requested" : state.status === "error" && state.message}
        </p>
      </div>
    </form>
  );
}
