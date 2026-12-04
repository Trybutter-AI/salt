"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AUDIO,
  MODALITIES,
  RIGS,
  SENSORS,
  SITE_TYPES,
  TIMELINES,
  dataRequestSchema,
  episodeHours,
  suggestedUnit,
  summarize,
  type DataRequest,
  type Unit,
} from "../../../lib/data-request-fields";
import { sendDataRequest, type DataRequestState } from "../../../lib/send-data-request";
import { HumanFields, useHumanSubmit } from "./HumanCheck";
import styles from "./data-request.module.css";

const STEPS = ["Contact", "Your data", "Specs", "Volume", "Review"] as const;
const REVIEW = STEPS.length - 1;

type Values = {
  name: string;
  email: string;
  brief: string;
  modalities: string[];
  audio: string;
  rig: string;
  rigName: string;
  sensors: string[];
  siteTypes: string[];
  otherSite: string;
  /** Empty until the buyer picks, so the modality can suggest one. */
  unit: Unit | "";
  quantity: string;
  episodeSeconds: string;
  timeline: string;
};

const EMPTY: Values = {
  name: "",
  email: "",
  brief: "",
  modalities: [],
  audio: "",
  rig: "No requirement",
  rigName: "",
  sensors: [],
  siteTypes: [],
  otherSite: "",
  unit: "",
  quantity: "",
  episodeSeconds: "",
  timeline: "",
};

type ListKey = "modalities" | "sensors" | "siteTypes";
type TextKey = Exclude<keyof Values, ListKey>;

export default function DataRequestForm({ start }: { start?: Pick<Values, "brief" | "siteTypes" | "otherSite"> }) {
  const [values, setValues] = useState<Values>({ ...EMPTY, ...start });
  const [step, setStep] = useState(0);
  const [problem, setProblem] = useState("");
  const [state, dispatch, pending] = useActionState<DataRequestState, FormData>(sendDataRequest, {
    status: "idle",
  });
  const human = useHumanSubmit(dispatch);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    /* Each step starts at the top of the page; focusing alone would park the
       heading under the sticky bar. */
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step, state.status]);

  const unit: Unit = values.unit || suggestedUnit(values.modalities);
  const payload = { ...values, unit, episodeSeconds: values.episodeSeconds || 0 };

  function set(key: TextKey, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
    setProblem("");
  }

  function toggle(key: ListKey, option: string) {
    setValues((v) => ({
      ...v,
      [key]: v[key].includes(option) ? v[key].filter((o) => o !== option) : [...v[key], option],
    }));
    setProblem("");
  }

  function go(next: number) {
    moved.current = true;
    setProblem("");
    setStep(next);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (step === REVIEW) return human.onSubmit(event);
    /* The browser has already checked the fields on screen. The one thing it
       can't check is that a group of chips has a choice in it. */
    event.preventDefault();
    if (step === 2 && values.modalities.length === 0) return setProblem("Choose at least one data type.");
    go(step + 1);
  }

  if (state.status === "sent") {
    return (
      <div role="status">
        <h2 ref={heading} tabIndex={-1} className={styles.stepTitle}>
          Request sent
        </h2>
        <p>We&apos;ll reply to {values.email}.</p>
      </div>
    );
  }

  const text = (key: TextKey, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="formField">
      <span className="formLabel">{label}</span>
      <input
        className="formInput"
        name={key}
        value={values[key] as string}
        onChange={(e) => set(key, e.target.value)}
        maxLength={160}
        {...props}
      />
    </label>
  );

  const choices = (
    label: string,
    options: readonly string[],
    chosen: readonly string[],
    onPick: (option: string) => void,
    type: "checkbox" | "radio" = "checkbox",
    group = label
  ) => (
    <fieldset className={`${styles.group} formFieldWide`}>
      <legend className="formLabel">{label}</legend>
      <div className={styles.chips}>
        {options.map((option) => (
          <label key={option} className={styles.chip}>
            <input type={type} name={group} checked={chosen.includes(option)} onChange={() => onPick(option)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  const review = step === REVIEW ? dataRequestSchema.safeParse(payload) : null;
  const hours = episodeHours(Number(values.quantity) || 0, Number(values.episodeSeconds) || 0);

  return (
    <form action={dispatch} onSubmit={onSubmit}>
      <HumanFields />
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />

      <ol className={styles.steps}>
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} data-done={i < step || undefined}>
            <button type="button" disabled={i >= step} onClick={() => go(i)}>
              {name}
            </button>
          </li>
        ))}
      </ol>

      <h2 ref={heading} tabIndex={-1} className={styles.stepTitle}>
        {["Who should we reply to?", "What do you need?", "Specs", "How much?", "Review"][step]}
      </h2>

      <div className="formGrid">
        {step === 0 && (
          <>
            {text("name", "Name", { required: true, autoComplete: "name", maxLength: 120 })}
            {text("email", "Work email", { required: true, type: "email", autoComplete: "email", maxLength: 200 })}
          </>
        )}

        {step === 1 && (
          <label className="formField formFieldWide">
            <span className="formLabel">In your own words</span>
            <textarea
              className="formInput formTextarea"
              required
              rows={9}
              maxLength={4000}
              placeholder="The tasks, the robot or model it's for, and what good data looks like to you."
              value={values.brief}
              onChange={(e) => set("brief", e.target.value)}
            />
          </label>
        )}

        {step === 2 && (
          <>
            {choices("Data type", MODALITIES, values.modalities, (o) => toggle("modalities", o))}
            {choices("Audio too?", AUDIO, [values.audio], (o) => set("audio", o), "radio")}
            {choices("Hardware rig", RIGS, [values.rig], (o) => set("rig", o), "radio")}
            {values.rig === "Specific rig" && (
              <div className="formFieldWide">{text("rigName", "Which rig?", { required: true })}</div>
            )}
            {choices("Sensor data", SENSORS, values.sensors, (o) => toggle("sensors", o))}
            {choices("Site type", SITE_TYPES, values.siteTypes, (o) => toggle("siteTypes", o))}
            <div className="formFieldWide">{text("otherSite", "Other site (optional)")}</div>
          </>
        )}

        {step === 3 && (
          <>
            {choices(
              "Count in",
              ["Hours", "Episodes"],
              [unit === "hours" ? "Hours" : "Episodes"],
              (o) => set("unit", o.toLowerCase()),
              "radio"
            )}
            {text("quantity", unit === "hours" ? "Hours needed" : "Episodes needed", {
              required: true,
              type: "number",
              inputMode: "numeric",
              min: 1,
              max: 100_000_000,
              step: 1,
            })}
            {unit === "episodes" &&
              text("episodeSeconds", "Seconds per episode (optional)", {
                type: "number",
                inputMode: "numeric",
                min: 1,
                max: 86_400,
                step: 1,
              })}
            {unit === "episodes" && hours > 0 && (
              <p className={`${styles.note} formFieldWide`}>About {hours.toLocaleString("en-US")} hours</p>
            )}
            {choices("Timeline", TIMELINES, [values.timeline], (o) => set("timeline", o), "radio")}
          </>
        )}

        {review?.success && (
          <dl className={`${styles.review} formFieldWide`}>
            {summarize(review.data as DataRequest).map((row) => (
              <div key={row.label}>
                <dt className="formLabel">{row.label}</dt>
                <dd>{row.value}</dd>
                <button type="button" onClick={() => go(row.step)} aria-label={`Edit ${row.label}`}>
                  Edit
                </button>
              </div>
            ))}
          </dl>
        )}
        {review && !review.success && (
          <p className={`${styles.error} formFieldWide`} role="alert">
            {review.error.issues[0]?.message}
          </p>
        )}

        {(problem || (step === REVIEW && state.status === "error")) && (
          <p className={`${styles.error} formFieldWide`} role="alert">
            {problem || state.message}
          </p>
        )}

        <div className={`${styles.actions} formFieldWide`}>
          {step > 0 ? (
            <button type="button" className={styles.back} onClick={() => go(step - 1)}>
              Back
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            className={styles.next}
            disabled={pending || human.preparing || (review !== null && !review.success)}
          >
            {step < REVIEW ? "Next" : pending || human.preparing ? "Sending" : "Send"}
          </button>
        </div>
      </div>
    </form>
  );
}
