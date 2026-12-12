"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { inviteAdminAction, renameAction, type AccountFormState } from "../../actions/account";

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

/** Puts a colleague on the company's account. Emptied once they are invited. */
export function InviteAdminForm() {
  const [state, action, pending] = useActionState(inviteAdminAction, idle);
  const formRef = useRef<HTMLFormElement>(null);

  /* Sent by hand: React empties a form after its action runs, and a refused
     address should stay to be corrected. */
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  useEffect(() => {
    if (state.status === "done") formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="formGrid buyerForm" aria-label="Invite an admin">
      <label className="formField">
        <span className="formLabel">Work email</span>
        <input name="email" type="email" required maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} className="formInput" />
      </label>
      <label className="formField">
        <span className="formLabel">Name</span>
        <input name="name" type="text" maxLength={200} autoComplete="off" className="formInput" />
      </label>
      <Footer label="Invite" pending={pending} state={state} />
    </form>
  );
}
