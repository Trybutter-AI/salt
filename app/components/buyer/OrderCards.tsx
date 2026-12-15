"use client";

import TaskPixelScene from "../TaskPixelScene";
import {
  ORDER_DEADLINES,
  ORDER_HOURS,
  ORDER_REGIONS,
  ORDER_RIGHTS,
  ORDER_RIGS,
  ORDER_SCENES,
  ORDER_STEPS,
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

/* The cards a buyer answers. The last step only reads the order back. */
const ASKED = ORDER_STEPS.filter((s) => s.id !== "review");

type Pickable = "scenes" | "regions" | "rigs" | "licenses";

/**
 * One step of an in the wild order, drawn in the chat as the agent's turn:
 * a question and the cards that answer it. The steps and their order are
 * fixed; the chat holds what has been picked and decides when to move.
 */
export default function OrderCards({
  order,
  error,
  pending,
  onChange,
  onNext,
  onBack,
  onSend,
  onCancel,
}: {
  order: OpenOrder;
  error: string;
  pending: boolean;
  onChange: (draft: OrderDraft) => void;
  onNext: () => void;
  onBack: () => void;
  onSend: () => void;
  onCancel: () => void;
}) {
  const { draft } = order;
  const at = Math.max(0, ORDER_STEPS.findIndex((s) => s.id === order.step));
  const step = ORDER_STEPS[at];
  const review = step.id === "review";

  const toggle = (field: Pickable, id: string) =>
    onChange({ ...draft, [field]: draft[field].includes(id) ? draft[field].filter((x) => x !== id) : [...draft[field], id] });
  const type = (field: "otherScene" | "rigNote" | "hours" | "dueOn" | "notes") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...draft, [field]: e.target.value });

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
  const choice = (field: "hours" | "dueOn", value: string, name: string) => (
    <label key={name} className="orderCard">
      <input type="radio" name={field} className="wbSrOnly" checked={draft[field] === value} onChange={() => onChange({ ...draft, [field]: value })} />
      <span className="orderCardName">{name}</span>
    </label>
  );

  /* A card that is typed in. No box: a blinking cursor says so. The blank placeholder lets the styles tell when it is empty. */
  const typed = (name: string, field: React.ReactNode, filled: boolean, wide = false) => (
    <label className={wide ? "orderCard orderCardText orderCardWide" : "orderCard orderCardText"} data-filled={filled ? "" : undefined}>
      <span className="orderCardName">{name}</span>
      <span className="orderCardType">{field}</span>
    </label>
  );

  const today = new Date().toISOString().slice(0, 10);
  const deadlines = ORDER_DEADLINES.map((d) => ({ name: d.name, day: monthsFrom(today, d.months) }));
  const ownHours = !ORDER_HOURS.includes(draft.hours);
  const ownDay = draft.dueOn !== "" && !deadlines.some((d) => d.day === draft.dueOn);

  const facts: [string, string][] = [
    ["Scenes", listed(ORDER_SCENES, draft.scenes, draft.otherScene)],
    ["Where", listed(ORDER_REGIONS, draft.regions) || "Anywhere"],
    ["Hardware rig", [listed(ORDER_RIGS, draft.rigs), draft.rigs.includes("own") ? draft.rigNote.trim() : ""].filter(Boolean).join(". ")],
    ["Rights", rightsAsked(draft.licenses)],
    ["Hours", draft.hours],
    ["Needed by", draft.dueOn ? dayName(draft.dueOn) : "No deadline"],
    ["Tasks and notes", draft.notes.trim()],
  ];

  return (
    <form
      className="buyerChatAnswered orderFlow"
      aria-label="In the wild order"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (review) onSend();
        else onNext();
      }}
    >
      <p className="orderFlowStep">
        In the wild order
        {!review && ` · ${at + 1} of ${ASKED.length}`}
      </p>
      <fieldset className="orderFlowAsk">
        <legend>{step.ask}</legend>

        {step.id === "scenes" && (
          <div className="orderCards orderCardsArt">
            {cards("scenes", ORDER_SCENES, true)}
            {typed(
              "Something else",
              <input type="text" value={draft.otherScene} onChange={type("otherScene")} maxLength={160} placeholder=" " aria-label="Something else" autoComplete="off" />,
              Boolean(draft.otherScene.trim())
            )}
          </div>
        )}

        {step.id === "regions" && <div className="orderCards">{cards("regions", ORDER_REGIONS)}</div>}

        {step.id === "rigs" && (
          <div className="orderCards">
            {cards("rigs", ORDER_RIGS)}
            {/* Their own rig is described on a card of its own, which comes up once it is picked. */}
            {draft.rigs.includes("own") &&
              typed(
                "The model, and whether you ship it",
                <input type="text" value={draft.rigNote} onChange={type("rigNote")} maxLength={400} placeholder=" " aria-label="Your rig" autoComplete="off" autoFocus />,
                Boolean(draft.rigNote.trim())
              )}
          </div>
        )}

        {step.id === "licenses" && <div className="orderCards">{cards("licenses", ORDER_RIGHTS)}</div>}

        {step.id === "hours" && (
          <div className="orderCards">
            {ORDER_HOURS.map((h) => choice("hours", h, Number(h).toLocaleString("en-US")))}
            {typed(
              "Another amount",
              <input type="number" min="1" step="0.1" inputMode="decimal" value={ownHours ? draft.hours : ""} onChange={type("hours")} placeholder=" " aria-label="Another amount" />,
              ownHours && draft.hours !== ""
            )}
          </div>
        )}

        {step.id === "due" && (
          <div className="orderCards">
            {choice("dueOn", "", "No deadline")}
            {deadlines.map((d) => choice("dueOn", d.day, d.name))}
            {typed("Another day", <input type="date" min={today} value={ownDay ? draft.dueOn : ""} onChange={type("dueOn")} aria-label="Another day" />, ownDay)}
          </div>
        )}

        {step.id === "notes" && (
          <div className="orderCards">
            {typed(
              "Tasks and notes",
              <textarea rows={3} value={draft.notes} onChange={type("notes")} maxLength={4000} placeholder=" " aria-label="Tasks and notes" autoFocus />,
              Boolean(draft.notes.trim()),
              true
            )}
          </div>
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
        <button type="submit" className="buyerBtn" disabled={pending}>
          {review ? "Send" : "Next"}
        </button>
        {at > 0 && (
          <button type="button" className="formLinkBtn" onClick={onBack} disabled={pending}>
            Back
          </button>
        )}
        <button type="button" className="formLinkBtn" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}
