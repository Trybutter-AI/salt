"use client";

import { useActionState } from "react";
import { renameAction, type AccountFormState } from "../../actions/account";

const idle: AccountFormState = { status: "idle" };

function Footer({ label, pending, state }: { label: string; pending: boolean; state: AccountFormState }) {
  return (
    <div className="formFooter">
      <button type="submit" className="buyerBtn" disabled={pending} aria-disabled={pending}>
        {label}
      </button>
      <p className={`formMsg formMsg-${state.status === "error" ? "error" : "success"}`} aria-live="polite">
        {state.message}
      </p>
    </div>
  );
}

/** The name the buyer goes by. Kept filled in after saving. */
export function NameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(renameAction, idle);
  return (
    <form action={action} className="formGrid buyerForm" aria-label="Name">
      <label className="formField formFieldWide">
        <span className="formLabel">Name</span>
        <input name="name" type="text" defaultValue={name} key={name} maxLength={200} autoComplete="name" className="formInput" />
      </label>
      <Footer label="Save" pending={pending} state={state} />
    </form>
  );
}
