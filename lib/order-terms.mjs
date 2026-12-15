/**
 * What a buyer can ask for on a work order, the check on what they send, and
 * how far along an order is.
 *
 * Kept apart from the queries, with nothing server-only in it, so the form
 * can read the choices and the rules can be tested on their own.
 */

/** Kinds of place, in Butter's own words (the ids `lib/businesses.ts` uses). */
export const ORDER_SCENES = [
  { id: "food", name: "Food" },
  { id: "retail", name: "Retail" },
  { id: "warehouse", name: "Logistics" },
  { id: "garment", name: "Apparel manufacturing" },
  { id: "construction", name: "Construction" },
  { id: "carpentry", name: "Woodwork" },
  { id: "metalwork", name: "Metalwork" },
  { id: "auto", name: "Auto and moto" },
  { id: "electrical", name: "Electrical" },
  { id: "telecom", name: "Telecom and networks" },
  { id: "water", name: "Water production" },
  { id: "cleaning", name: "Cleaning" },
  { id: "school", name: "Vocational school" },
];

/** Broad regions only. A buyer who needs a country names it. */
export const ORDER_REGIONS = [
  { id: "africa", name: "Africa" },
  { id: "latin_america", name: "Latin America" },
  { id: "south_asia", name: "South Asia" },
  { id: "southeast_asia", name: "Southeast Asia" },
  { id: "middle_east", name: "Middle East" },
  { id: "north_america", name: "North America" },
  { id: "europe", name: "Europe" },
];

export const ORDER_RIGS = [
  { id: "head", name: "Head camera" },
  { id: "head_wrist", name: "Head and wrist cameras" },
  { id: "gripper", name: "Handheld gripper" },
  { id: "own", name: "Your own rig" },
];

/** The seller app's legal types a commissioned order can be on. */
export const ORDER_LICENSES = [
  { id: "full", name: "Non-exclusive license" },
  { id: "exclusive", name: "Exclusive license" },
  { id: "assignment", name: "Copyright assignment" },
];

export const MAX_ORDER_HOURS = 1_000_000;
export const MAX_BID_CENTS = 1_000_000;

const names = (/** @type {{id: string, name: string}[]} */ options, /** @type {string[]} */ ids) =>
  ids.map((id) => options.find((o) => o.id === id)?.name ?? id);

/** "Food, Retail, Bakeries": the picked names, then anything typed. */
export function listed(/** @type {{id: string, name: string}[]} */ options, /** @type {string[]} */ ids, other = "") {
  return [...names(options, ids), other.trim()].filter(Boolean).join(", ");
}

/**
 * @typedef {{
 *   title: string, scenes: string[], otherScene: string, regions: string[], countries: string,
 *   rigs: string[], rigNote: string, hours: number, bidCents: number, dueOn: string | null, license: string,
 *   notes: string
 * }} OrderInput
 */

/**
 * What was typed, checked. `today` is YYYY-MM-DD.
 * @param {{ get(name: string): unknown, getAll(name: string): unknown[] }} form
 * @param {string} today
 * @returns {{ ok: true, order: OrderInput } | { ok: false, errors: Record<string, string> }}
 */
export function readOrderForm(form, today) {
  const text = (/** @type {string} */ name, /** @type {number} */ max) => String(form.get(name) ?? "").trim().slice(0, max);
  const picks = (/** @type {string} */ name, /** @type {{id: string}[]} */ options) => [
    ...new Set(form.getAll(name).map(String).filter((id) => options.some((o) => o.id === id))),
  ];
  /** @type {Record<string, string>} */
  const errors = {};

  const scenes = picks("scenes", ORDER_SCENES);
  const otherScene = text("otherScene", 160);
  const regions = picks("regions", ORDER_REGIONS);
  const countries = text("countries", 200);
  const rigs = picks("rigs", ORDER_RIGS);
  const rigNote = text("rigNote", 400);
  const license = text("license", 20);
  const notes = text("notes", 4000);
  const dueOn = text("dueOn", 10);
  const hours = Number(text("hours", 12));
  const bid = Number(text("bid", 12));

  if (scenes.length === 0 && !otherScene) errors.scenes = "Pick a scene, or name one.";
  if (rigs.length === 0) errors.rigs = "Pick a rig.";
  if (rigs.includes("own") && !rigNote) errors.rigNote = "Say what the rig is.";
  if (!Number.isFinite(hours) || hours <= 0) errors.hours = "Enter how many hours.";
  else if (hours > MAX_ORDER_HOURS) errors.hours = "That number is too large.";
  const bidCents = Math.round(bid * 100);
  if (!Number.isFinite(bid) || bidCents <= 0) errors.bid = "Enter your bid per hour.";
  else if (bidCents > MAX_BID_CENTS) errors.bid = "That number is too large.";
  if (dueOn && (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn) || Number.isNaN(Date.parse(dueOn)))) errors.dueOn = "Enter a date.";
  else if (dueOn && dueOn <= today) errors.dueOn = "Pick a later day.";
  if (!ORDER_LICENSES.some((l) => l.id === license)) errors.license = "Pick the rights.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const rounded = Math.round(hours * 10) / 10;
  /* Named from what was asked for, so a list of orders reads without opening each. */
  const title = text("title", 120) || `${listed(ORDER_SCENES, scenes, otherScene)}, ${rounded.toLocaleString("en-US")} hours`.slice(0, 120);
  return {
    ok: true,
    order: { title, scenes, otherScene, regions, countries, rigs, rigNote, hours: rounded, bidCents, dueOn: dueOn || null, license, notes },
  };
}

/**
 * How far an order has got, in the order it happens. The first three are
 * what people decided; collecting and delivering are read off the footage.
 */
export const ORDER_STAGES = [
  { id: "requested", name: "Requested" },
  { id: "quoted", name: "Quoted" },
  { id: "confirmed", name: "Confirmed" },
  { id: "collecting", name: "Collecting" },
  { id: "delivering", name: "Delivering" },
  { id: "complete", name: "Complete" },
];

/**
 * @param {string} status the order's stored status
 * @param {{ linked: boolean, deliveredSeconds: number }} progress
 * @returns {string} a stage id, or "cancelled"
 */
export function orderStage(status, progress) {
  if (status === "cancelled" || status === "complete" || status === "requested" || status === "quoted") return status;
  if (progress.deliveredSeconds > 0) return "delivering";
  return progress.linked ? "collecting" : "confirmed";
}

export function stageName(/** @type {string} */ stage) {
  return stage === "cancelled" ? "Cancelled" : (ORDER_STAGES.find((s) => s.id === stage)?.name ?? stage);
}

/** Seconds as hours to one decimal: 5400 is 1.5. */
export function hoursOf(/** @type {number} */ seconds) {
  return Math.round(seconds / 360) / 10;
}

/** What a number of hours comes to at a price per hour, in cents. */
export function costCents(/** @type {number} */ hours, /** @type {number} */ centsPerHour) {
  return Math.round(hours * centsPerHour);
}

/**
 * The delivered hours nobody has been asked to pay for yet, never more than
 * the order asked for in all.
 * @param {{ orderedHours: number, deliveredSeconds: number, billedHours: number }} o
 */
export function unbilledHours({ orderedHours, deliveredSeconds, billedHours }) {
  const payable = Math.min(hoursOf(deliveredSeconds), orderedHours);
  return Math.max(0, Math.round((payable - billedHours) * 10) / 10);
}
