"use client";

import { useActionState } from "react";
import { signNdaAction, type NdaFormState } from "../../actions/nda";

/** The other party's side of the mutual NDA. Signing opens the page that was asked for. */
export default function NdaForm({ version, next, company, name }: { version: string; next: string; company: string; name: string }) {
  const [state, action, pending] = useActionState<NdaFormState, FormData>(signNdaAction, {});
  const typed = state.typed ?? { company, name, title: "", address: "" };
  const field = (key: keyof typeof typed, label: string, max: number, autoComplete: string) => (
    <label className="formField">
      <span className="formLabel">{label}</span>
      <input name={key} type="text" required maxLength={max} defaultValue={typed[key]} autoComplete={autoComplete} className="formInput" />
    </label>
  );
  return (
    <form action={action} className="formGrid buyerForm" aria-label="Sign">
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="next" value={next} />
      {field("company", "Company legal name", 200, "organization")}
      {field("address", "Company address", 500, "street-address")}
      {field("name", "Full name", 200, "name")}
      {field("title", "Title", 200, "organization-title")}
      <label className="formCheckbox formFieldWide">
        <input name="agree" type="checkbox" required />
        <span>I agree to this Mutual Nondisclosure Agreement, sign it electronically, and have authority to sign for the company.</span>
      </label>
      <div className="formFooter">
        <button type="submit" className="buyerBtn" disabled={pending} aria-disabled={pending}>
          Sign
        </button>
        <p className="formMsg formMsg-error" aria-live="polite">
          {state.error}
        </p>
      </div>
    </form>
  );
}
