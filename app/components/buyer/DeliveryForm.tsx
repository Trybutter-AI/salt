"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { saveDeliveryAction, type DeliveryFormState } from "../../actions/delivery";
import type { DeliveryKind, DeliverySettings } from "../../../lib/delivery";

const initialState: DeliveryFormState = { status: "idle" };

const KINDS: { value: DeliveryKind; label: string }[] = [
  { value: "s3", label: "Amazon S3 or compatible" },
  { value: "azure_blob", label: "Azure Blob Storage" },
];

/**
 * Where the data goes and the keys to write there. The place is filled in
 * from what was saved; the keys never are, so saving again means typing them.
 * With `orderId` it sets that order's own destination, not the account's.
 */
export default function DeliveryForm({ saved, orderId }: { saved: DeliverySettings | null; orderId?: number }) {
  const [state, save, pending] = useActionState(saveDeliveryAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  /* Sent by hand rather than through the form's `action`: React empties a
     form after its action runs, and a refused field would cost the buyer
     everything else they had typed, keys included. */
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => save(data));
  };

  /* Once saved, the keys are gone from the page too. */
  useEffect(() => {
    if (state.status === "saved") formRef.current?.reset();
  }, [state]);
  const [kind, setKind] = useState<DeliveryKind>(saved?.kind ?? "s3");
  const errors = state.errors ?? {};
  const s3 = saved?.kind === "s3" ? saved : null;
  const azure = saved?.kind === "azure_blob" ? saved : null;

  const text = (name: string, label: string, opts: { value?: string; secret?: boolean; optional?: boolean; hint?: string } = {}) => (
    <label className="formField" key={`${kind}-${name}`}>
      <span className="formLabel">{label}</span>
      <input
        name={name}
        type={opts.secret ? "password" : "text"}
        defaultValue={opts.value}
        required={!opts.optional}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        className="formInput"
        aria-invalid={Boolean(errors[name]) || undefined}
      />
      {errors[name] ? (
        <span className="formFieldErr" role="alert">
          {errors[name]}
        </span>
      ) : (
        opts.hint && <span className="formHint">{opts.hint}</span>
      )}
    </label>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} className="formGrid buyerForm" aria-label="Delivery details">
      {orderId !== undefined && <input type="hidden" name="order" value={orderId} />}
      <label className="formField formFieldWide">
        <span className="formLabel">Destination</span>
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as DeliveryKind)} className="formInput formSelect">
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </label>

      {kind === "s3" ? (
        <>
          {text("bucket", "Bucket", { value: s3?.bucket })}
          {text("region", "Region", { value: s3?.region })}
          {text("prefix", "Folder", { value: s3?.prefix, optional: true })}
          {text("endpoint", "Endpoint", { value: s3?.endpoint, optional: true, hint: "Leave empty for Amazon S3." })}
          {text("accessKeyId", "Access key ID", { secret: true })}
          {text("secretAccessKey", "Secret access key", { secret: true, hint: "Needs to write and list in this bucket." })}
        </>
      ) : (
        <>
          {text("account", "Storage account", { value: azure?.account })}
          {text("container", "Container", { value: azure?.container })}
          {text("sasToken", "SAS token", { secret: true, hint: "Needs to write and list in this container." })}
        </>
      )}

      <div className="formFooter">
        <button type="submit" className="buyerBtn" disabled={pending} aria-disabled={pending}>
          Save
        </button>
        <p className={`formMsg formMsg-${state.status === "error" ? "error" : "success"}`} aria-live="polite">
          {state.status === "saved" && "Saved."}
          {state.status === "error" && state.message}
        </p>
      </div>
    </form>
  );
}
