"use client";

import { startTransition, useActionState, useState } from "react";
import { placeOrderAction, type OrderFormState } from "../../actions/orders";
import { ORDER_LICENSES, ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES } from "../../../lib/order-terms.mjs";

const initialState: OrderFormState = { status: "idle" };

/** What the buyer wants recorded: scenes, where, the rig, how much, by when, on what rights. */
export default function OrderForm() {
  const [state, place, pending] = useActionState(placeOrderAction, initialState);
  const [rigs, setRigs] = useState<string[]>([]);
  const errors = state.errors ?? {};

  /* Sent by hand: React empties a form after its action runs, and one refused
     field would cost the buyer everything else they had picked. */
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => place(data));
  };

  const error = (name: string) =>
    errors[name] && (
      <span className="formFieldErr" role="alert">
        {errors[name]}
      </span>
    );

  const picks = (name: string, legend: string, options: { id: string; name: string }[], onChange?: (ids: string[]) => void) => (
    <fieldset className="formField formFieldWide orderPicks">
      <legend className="formLabel">{legend}</legend>
      <div className="formCheckboxRow">
        {options.map((o) => (
          <label key={o.id} className="formCheckbox">
            <input
              type="checkbox"
              name={name}
              value={o.id}
              onChange={
                onChange &&
                ((e) => {
                  const boxes = e.currentTarget.form?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`);
                  onChange([...(boxes ?? [])].map((b) => b.value));
                })
              }
            />
            {o.name}
          </label>
        ))}
      </div>
      {error(name)}
    </fieldset>
  );

  return (
    <form onSubmit={onSubmit} className="formGrid buyerForm" aria-label="New order" noValidate>
      {picks("scenes", "Scenes", ORDER_SCENES)}
      <label className="formField formFieldWide">
        <span className="formLabel">Other scene</span>
        <input name="otherScene" type="text" maxLength={160} className="formInput" />
      </label>

      {picks("regions", "Where", ORDER_REGIONS)}
      <label className="formField formFieldWide">
        <span className="formLabel">Countries</span>
        <input name="countries" type="text" maxLength={200} className="formInput" />
        <span className="formHint">Leave both empty for anywhere.</span>
      </label>

      {picks("rigs", "Hardware rig", ORDER_RIGS, setRigs)}
      <label className="formField formFieldWide">
        <span className="formLabel">Rig details</span>
        <input name="rigNote" type="text" maxLength={400} className="formInput" aria-invalid={Boolean(errors.rigNote) || undefined} required={rigs.includes("own")} />
        {error("rigNote") || (rigs.includes("own") && <span className="formHint">The model, and whether you ship it.</span>)}
      </label>

      <label className="formField">
        <span className="formLabel">Hours</span>
        <input name="hours" type="number" min="1" step="0.1" inputMode="decimal" className="formInput" aria-invalid={Boolean(errors.hours) || undefined} required />
        {error("hours")}
      </label>
      <label className="formField">
        <span className="formLabel">Bid, US$ per hour</span>
        <input name="bid" type="number" min="0.01" step="0.01" inputMode="decimal" className="formInput" aria-invalid={Boolean(errors.bid) || undefined} required />
        {error("bid") || <span className="formHint">The most you pay for a delivered hour.</span>}
      </label>
      <label className="formField">
        <span className="formLabel">Needed by</span>
        <input name="dueOn" type="date" className="formInput" aria-invalid={Boolean(errors.dueOn) || undefined} />
        {error("dueOn")}
      </label>

      <label className="formField formFieldWide">
        <span className="formLabel">Rights</span>
        <select name="license" defaultValue="full" className="formInput formSelect">
          {ORDER_LICENSES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        {error("license")}
      </label>

      <label className="formField formFieldWide">
        <span className="formLabel">Tasks and notes</span>
        <textarea name="notes" rows={4} maxLength={4000} className="formInput formTextarea" />
      </label>

      <div className="formFooter">
        <button type="submit" className="buyerBtn" disabled={pending} aria-disabled={pending}>
          Send
        </button>
        <p className="formMsg formMsg-error" aria-live="polite">
          {state.status === "error" && (state.message ?? "Check the marked fields.")}
        </p>
      </div>
    </form>
  );
}
