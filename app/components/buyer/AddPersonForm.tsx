"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { addPersonAction, type AddPersonState } from "../../actions/people";
import { ROLE_LABELS, type BuyerRole } from "../../../lib/buyer-roles.mjs";

const initialState: AddPersonState = { status: "idle" };

/** A colleague's work email, and the role they get. `roles` is what the person adding may give. */
export default function AddPersonForm({ roles, domain }: { roles: BuyerRole[]; domain: string }) {
  const [state, add, pending] = useActionState(addPersonAction, initialState);

  /* Sent by hand: React empties a form after its `action` runs, and a
     refused address would have to be typed again from nothing. The `action`
     stays for a click that lands before the page's script has loaded, which
     would otherwise put the address in the URL. */
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => add(data));
  };

  return (
    <form action={add} onSubmit={onSubmit} className="formGrid buyerForm" aria-label="Add a person">
      <label className="formField">
        <span className="formLabel">Work email</span>
        <input name="email" type="email" required autoComplete="off" autoCapitalize="none" spellCheck={false} className="formInput" />
        <span className="formHint">An address at {domain}.</span>
      </label>
      <label className="formField">
        <span className="formLabel">Name</span>
        <input name="name" type="text" maxLength={200} autoComplete="off" className="formInput" />
      </label>
      {roles.length > 1 ? (
        <label className="formField formFieldWide">
          <span className="formLabel">Role</span>
          <select name="role" defaultValue={roles[0]} className="formInput formSelect">
            {roles.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="role" value={roles[0]} />
      )}
      <div className="formFooter">
        <button type="submit" className="formBtn" disabled={pending} aria-disabled={pending}>
          Add
          <span className="formArr" aria-hidden>
            →
          </span>
        </button>
        <Link href="/people" className="formLinkBtn">
          Cancel
        </Link>
        <p className="formMsg formMsg-error" aria-live="polite">
          {state.status === "error" && state.message}
        </p>
      </div>
    </form>
  );
}
