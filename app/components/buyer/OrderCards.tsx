"use client";

import TaskPixelScene from "../TaskPixelScene";
import {
  ORDER_DEADLINES,
  ORDER_EXPIRIES,
  daysFrom,
  ORDER_HOURS,
  ORDER_REGIONS,
  ORDER_RIGHTS,
  ORDER_RIGS,
  ORDER_SCENES,
  kindName,
  stepsFor,
  bidAsked,
  bidLines,
  dayName,
  listed,
  monthsFrom,
  rightsAsked,
  type OrderDraft,
} from "../../../lib/order-terms.mjs";
import type { SceneKey } from "../../../lib/pixel-scenes";

export type OpenOrder = { step: string; draft: OrderDraft };

/** The animation each scene's card plays. */
const SCENE_ART: Record<string, SceneKey> = {
  food: "chop",
  retail: "stock",
  warehouse: "grip",
  garment: "fold",
  construction: "dig",
  carpentry: "saw",
  metalwork: "weld",
  auto: "turn",
  electrical: "light",
  telecom: "signal",
  water: "fill",
  cleaning: "sweep",
  school: "teach",
};

type Pickable = "scenes" | "regions" | "rigs" | "licenses";

/**
 * One step of an order, drawn in the chat as the agent's turn:
 * a question and the cards that answer it. The steps and their order are
 * fixed; the chat holds what has been picked and decides when to move.
 *
 * Nothing is typed here. An answer the cards do not have goes in the chat
 * box, which also carries Next and Send (`stepTyped`, in `StartChat`).
 */
export default function OrderCards({
  order,
  error,
  pending,
  onChange,
  onBack,
  onCancel,
  fee,
}: {
  /** Butter's fee, so the review says what the bid comes to. */
  fee: { bps: number; minCents: number };
  order: OpenOrder;
  error: string;
  pending: boolean;
  onChange: (draft: OrderDraft) => void;
  onBack: () => void;
  onCancel: () => void;
}) {
  const { draft } = order;
  /* An off the shelf order is asked less: it has no rights, deadline or tasks to settle. */
  const shelf = draft.kind === "shelf";
  const steps = stepsFor(draft.kind);
  const at = Math.max(0, steps.findIndex((s) => s.id === order.step));
  const step = steps[at];
  const review = step.id === "review";
  const name = `${kindName(draft.kind)} order`;

  const toggle = (field: Pickable, id: string) =>
    onChange({ ...draft, [field]: draft[field].includes(id) ? draft[field].filter((x) => x !== id) : [...draft[field], id] });
  const cards = (field: Pickable, options: { id: string; name: string }[], art = false) =>
    options.map((o, n) => (
      <label key={o.id} className="orderCard">
        <input type="checkbox" className="wbSrOnly" checked={draft[field].includes(o.id)} onChange={() => toggle(field, o.id)} />
        {art && (
          <span className="orderCardArt">
            <TaskPixelScene scene={SCENE_ART[o.id] ?? "grip"} seed={n} />
          </span>
        )}
        <span className="orderCardName">{o.name}</span>
      </label>
    ));

  /* One answer out of several: a card that sets the field, and is picked while the field says so. */
  const choice = (field: "hours" | "dueOn" | "expiresOn", value: string, name: string) => (
    <label key={name} className="orderCard">
      <input type="radio" name={field} className="wbSrOnly" checked={draft[field] === value} onChange={() => onChange({ ...draft, [field]: value })} />
      <span className="orderCardName">{name}</span>
    </label>
  );

  const today = new Date().toISOString().slice(0, 10);
  const deadlines = ORDER_DEADLINES.map((d) => ({ name: d.name, day: monthsFrom(today, d.months) }));
  const facts: [string, string][] = [
    ["Scenes", listed(ORDER_SCENES, draft.scenes, draft.otherScene)],
    ["Where", listed(ORDER_REGIONS, draft.regions) || "Anywhere"],
    ["Hardware rig", [listed(ORDER_RIGS, draft.rigs), draft.rigs.includes("own") ? draft.rigNote.trim() : ""].filter(Boolean).join(". ")],
    ["Rights", shelf ? "Non-exclusive" : rightsAsked(draft.licenses)],
    ["Hours", draft.hours],
    ["Needed by", shelf ? "" : draft.dueOn ? dayName(draft.dueOn) : "No deadline"],
    /* The bid, the fee on top of it, and what that comes to. */
    ...(bidLines(draft.bid, fee).length > 0 ? bidLines(draft.bid, fee) : ([["Your bid", bidAsked(draft.bid)]] as [string, string][])),
    ["Expires", shelf && draft.expiresOn ? (draft.expiresOn === today ? "Today" : dayName(draft.expiresOn)) : ""],
    ["Tasks and notes", shelf ? "" : draft.notes.trim()],
  ];

  return (
    <div className="buyerChatAnswered orderFlow" role="group" aria-label={name}>
      <p className="orderFlowStep">
        {name}
        {!review && ` · ${at + 1} of ${steps.length - 1}`}
      </p>
      <fieldset className="orderFlowAsk">
        <legend>{step.ask}</legend>

        {step.id === "scenes" && (
          <div className="orderCards orderCardsArt">
            {cards("scenes", ORDER_SCENES, true)}
          </div>
        )}

        {step.id === "regions" && <div className="orderCards">{cards("regions", ORDER_REGIONS)}</div>}

        {step.id === "rigs" && (
          <div className="orderCards">
            {cards("rigs", shelf ? ORDER_RIGS.filter((r) => r.id !== "own") : ORDER_RIGS)}
          </div>
        )}

        {step.id === "licenses" && <div className="orderCards">{cards("licenses", ORDER_RIGHTS)}</div>}

        {step.id === "hours" && (
          <div className="orderCards">
            {ORDER_HOURS.map((h) => choice("hours", h, Number(h).toLocaleString("en-US")))}
          </div>
        )}

        {step.id === "due" && (
          <div className="orderCards">
            {choice("dueOn", "", "No deadline")}
            {deadlines.map((d) => choice("dueOn", d.day, d.name))}
          </div>
        )}

        {step.id === "expires" && (
          <div className="orderCards">{ORDER_EXPIRIES.map((e) => choice("expiresOn", daysFrom(today, e.days), e.name))}</div>
        )}

        {review && (
          <dl className="orderFlowFacts">
            {facts.map(
              ([name, value]) =>
                value && (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                )
            )}
          </dl>
        )}
      </fieldset>

      {error && (
        <p className="formFieldErr" role="alert">
          {error}
        </p>
      )}
      <div className="orderFlowNav">
        {at > 0 && (
          <button type="button" className="formLinkBtn" onClick={onBack} disabled={pending}>
            Back
          </button>
        )}
        <button type="button" className="formLinkBtn" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
    </div>
  );
}
