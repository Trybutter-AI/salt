"use client";

import { useActionState } from "react";
import { sendCartAction, type SendCartState } from "../../actions/cart";

const initialState: SendCartState = { status: "idle" };

/**
 * `requested` says the room is exactly what Butter was last asked for. The
 * button then rests, with "Requested" beside it, until a sample is saved or
 * removed and there is something new to ask for.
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
