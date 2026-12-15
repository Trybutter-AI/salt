"use client";

import { useActionState } from "react";
import { changeOrderAction, type ChangeOrderState } from "../../actions/orders";

/**
 * Changes an open order: its bid, and for an off the shelf order the day it
 * stands until. Shown while nothing has been matched to the order.
 */
export default function OrderChangeForm({ id, bid, expiresOn, today }: { id: number; bid: string; expiresOn: string | null; today: string }) {
  const [state, action, pending] = useActionState<ChangeOrderState, FormData>(changeOrderAction, {});
  return (
    <form action={action} className="orderChange">
      <input type="hidden" name="id" value={id} />
      <label>
        Bid, US$ per hour
        <input name="bid" className="formInput" inputMode="decimal" defaultValue={bid} required maxLength={12} />
      </label>
      {expiresOn !== null && (
        <label>
          Expires
          <input name="expiresOn" type="date" className="formInput" defaultValue={expiresOn} min={today} required />
        </label>
      )}
      <button type="submit" className="buyerBtn" disabled={pending}>
        Save
      </button>
      {state.error && (
        <p className="formFieldErr" role="alert">
          {state.error}
        </p>
      )}
      {state.saved && <p role="status">Saved</p>}
    </form>
  );
}
