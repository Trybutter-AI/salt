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

/** The rigs Butter fields, and the buyer's own. */
export const ORDER_RIGS = [
  { id: "umi", name: "UMI" },
  { id: "stereo", name: "Stereo" },
  { id: "stereo_slam", name: "Stereo with SLAM" },
  { id: "own", name: "Bring your own rig" },
];

/**
 * The rights a buyer can take an order on, and they can pick both. Exclusive
 * alone means exclusive only; with non-exclusive picked, either will do.
 * The ids are the seller app's legal types.
 */
export const ORDER_RIGHTS = [
  { id: "exclusive", name: "Exclusive" },
  { id: "full", name: "Non-exclusive" },
];

/** Every legal type an order's row can carry, for showing one. */
export const ORDER_LICENSES = [...ORDER_RIGHTS, { id: "assignment", name: "Copyright assignment" }];

/** Amounts offered as cards. Any other number can be typed. */
export const ORDER_HOURS = ["100", "500", "1000", "5000"];

/** How long an off the shelf bid stands, offered as cards, in days from today. Any other day can be picked. */
export const ORDER_EXPIRIES = [
  { days: 0, name: "Today" },
  { days: 7, name: "1 week" },
  { days: 30, name: "1 month" },
];

/** The day `days` after `today`, both YYYY-MM-DD. */
export function daysFrom(/** @type {string} */ today, /** @type {number} */ days) {
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Deadlines offered as cards, in months from today. Any other day can be picked. */
export const ORDER_DEADLINES = [
  { months: 1, name: "In 1 month" },
  { months: 3, name: "In 3 months" },
  { months: 6, name: "In 6 months" },
];

/**
 * How soon footage is delivered, as the market shows it. A workspace's ask
 * says one of these; a bid's is read off its deadline: the tightest one the
 * days left still allow. The ids and days are the seller app's.
 */
export const MARKET_TIMEFRAMES = [
  { id: "asap", name: "ASAP", days: 0 },
  { id: "week", name: "< 1 wk", days: 7 },
  { id: "month", name: "< 1 mo", days: 31 },
  { id: "months", name: "< 3 mo", days: 92 },
];

export const timeframeName = (/** @type {string} */ id) => MARKET_TIMEFRAMES.find((t) => t.id === id)?.name ?? id;

/** The time frame a deadline (YYYY-MM-DD, or none) comes to, as of `today`. */
export function timeframeOf(/** @type {string | null} */ dueOn, /** @type {string} */ today) {
  if (!dueOn) return "Open";
  const days = Math.max(Math.round((Date.parse(dueOn) - Date.parse(today)) / 86_400_000), 0);
  const fits = MARKET_TIMEFRAMES.filter((t) => t.days <= days);
  return fits[fits.length - 1].name;
}

/** The day `months` after `today`, both YYYY-MM-DD. The 31st lands on the month's last day. */
export function monthsFrom(/** @type {string} */ today, /** @type {number} */ months) {
  const [y, m, d] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * The two kinds of order. In the wild is footage recorded for the buyer, a
 * list of its own on the market. Off the shelf is footage already recorded, bought as
 * it stands: always non-exclusive, with no deadline, tasks or rig to ship.
 * It is a bid that stands until the day it expires; a bid and an ask that
 * cross while both stand are a trade.
 */
export const ORDER_KINDS = [
  { id: "wild", name: "In the wild", market: "In the wild" },
  { id: "shelf", name: "Off the shelf", market: "Off the shelf" },
];
export const kindOf = (/** @type {unknown} */ id) => (id === "shelf" ? "shelf" : "wild");
export const kindName = (/** @type {unknown} */ id) => ORDER_KINDS.find((k) => k.id === kindOf(id))?.name ?? "";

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
 *   licenses: string[], notes: string, kind: "wild" | "shelf", expiresOn: string | null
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

  const kind = kindOf(form.get("kind"));
  const shelf = kind === "shelf";
  const scenes = picks("scenes", ORDER_SCENES);
  const otherScene = text("otherScene", 160);
  const regions = picks("regions", ORDER_REGIONS);
  const countries = text("countries", 200);
  /* Footage that is already recorded was not recorded on the buyer's own rig. */
  const rigs = picks("rigs", ORDER_RIGS).filter((id) => !shelf || id !== "own");
  const rigNote = shelf ? "" : text("rigNote", 400);
  /* Off the shelf is always non-exclusive, as soon as it can be sent, with nothing to brief. */
  const licenses = shelf ? ["full"] : picks("licenses", ORDER_RIGHTS);
  /* The one legal type the row is filed under: the looser of what was picked. */
  const license = licenses.includes("full") ? "full" : "exclusive";
  const notes = shelf ? "" : text("notes", 4000);
  const dueOn = shelf ? "" : text("dueOn", 10);
  /* The last day an off the shelf bid stands. Today is a day order. */
  const expiresOn = shelf ? text("expiresOn", 10) : "";
  const hours = Number(text("hours", 12));
  /* The most the account pays per delivered hour. A leading $ or US$ is let through. */
  const bid = Number(text("bid", 12).replace(/^(US)?[$]/i, "").replace(/,/g, "") || NaN);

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
  if (licenses.length === 0) errors.licenses = "Pick the rights.";
  if (shelf && (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || Number.isNaN(Date.parse(expiresOn)))) errors.expiresOn = "Pick when it expires.";
  else if (shelf && expiresOn < today) errors.expiresOn = "Pick today or a later day.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const rounded = Math.round(hours * 10) / 10;
  /* Named from what was asked for, so a list of orders reads without opening each. */
  const title = text("title", 120) || `${listed(ORDER_SCENES, scenes, otherScene)}, ${rounded.toLocaleString("en-US")} hours`.slice(0, 120);
  return {
    ok: true,
    order: { title, scenes, otherScene, regions, countries, rigs, rigNote, hours: rounded, bidCents, dueOn: dueOn || null, license, licenses, notes, kind, expiresOn: expiresOn || null },
  };
}

/**
 * Where an order stands, as the Orders list says it.
 *
 * Off the shelf: Open while it is on the market, Delivered once it has
 * traded, Closed when its day passed with nothing to meet it.
 * In the wild: Open while nobody has taken it, Partly committed while
 * workspaces have taken some of its hours and the rest is still on the
 * market, Committed once all of its hours are taken.
 * An order a member placed that an owner or admin has not accepted is
 * Waiting, and is not on the market yet.
 * @param {{ kind: string, status: string, hours: number, matched: number, expiresOn: string | null }} order
 * @param {string} today YYYY-MM-DD
 */
export function orderStatusName(order, today) {
  if (order.status === "cancelled") return "Cancelled";
  if (order.status === "complete") return order.kind === "shelf" ? "Delivered" : "Complete";
  if (order.status !== "accepted") return "Waiting";
  if (order.kind === "shelf") {
    if (order.matched > 0) return "Delivered";
    return order.expiresOn !== null && order.expiresOn < today ? "Closed" : "Open";
  }
  if (order.matched <= 0) return "Open";
  return order.matched < order.hours ? "Partly committed" : "Committed";
}

/* ── The order, asked one card at a time in the chat ── */

/** The cards, in the order they come up. The last one reads the order back. */
export const ORDER_STEPS = [
  { id: "scenes", name: "Scenes", ask: "Which scenes do you need?" },
  { id: "regions", name: "Where", ask: "Where should it be recorded?" },
  { id: "rigs", name: "Hardware rig", ask: "On which rig?" },
  { id: "licenses", name: "Rights", ask: "On what rights?" },
  { id: "hours", name: "Hours", ask: "How many hours?" },
  { id: "due", name: "Needed by", ask: "By when?" },
  { id: "bid", name: "Bid", ask: "What will you bid per hour?" },
  { id: "notes", name: "Tasks and notes", ask: "Any tasks or notes?" },
  { id: "review", name: "Review", ask: "Send this to Butter?" },
];

/** What an off the shelf order is not asked: it is non-exclusive, with no deadline and nothing to brief. */
const WILD_ONLY = ["licenses", "due", "notes"];
const SHELF_ASKS = /** @type {Record<string, string>} */ ({ regions: "Recorded where?" });

/** Asked of an off the shelf order only, before it is read back. */
const EXPIRES_STEP = { id: "expires", name: "Expires", ask: "Good until when?" };

/**
 * The cards one kind of order is asked, in order.
 * @param {unknown} kind
 */
export function stepsFor(kind) {
  if (kindOf(kind) !== "shelf") return ORDER_STEPS;
  return ORDER_STEPS.filter((s) => !WILD_ONLY.includes(s.id)).flatMap((s) =>
    s.id === "review" ? [EXPIRES_STEP, s] : [{ ...s, ask: SHELF_ASKS[s.id] ?? s.ask }],
  );
}

/**
 * @typedef {{
 *   kind: "wild" | "shelf",
 *   scenes: string[], otherScene: string, regions: string[], rigs: string[], rigNote: string,
 *   licenses: string[], hours: string, dueOn: string, bid: string, notes: string, expiresOn: string
 * }} OrderDraft what has been picked so far, as the cards hold it
 */

/**
 * @param {unknown} [kind]
 * @returns {OrderDraft}
 */
export const emptyDraft = (kind) => ({ kind: kindOf(kind), scenes: [], otherScene: "", regions: [], rigs: [], rigNote: "", licenses: [], hours: "", dueOn: "", bid: "", notes: "", expiresOn: "" });

/**
 * A draft from anywhere (the browser's storage, the agent's tool call) cut
 * down to choices that exist.
 * @param {unknown} raw
 * @returns {OrderDraft}
 */
export function cleanDraft(raw) {
  const from = /** @type {Record<string, unknown>} */ (raw && typeof raw === "object" ? raw : {});
  const text = (/** @type {string} */ name, /** @type {number} */ max) => (typeof from[name] === "string" ? from[name].slice(0, max) : "");
  const picks = (/** @type {string} */ name, /** @type {{id: string}[]} */ options) =>
    Array.isArray(from[name]) ? options.map((o) => o.id).filter((id) => /** @type {unknown[]} */ (from[name]).includes(id)) : [];
  return {
    kind: kindOf(from.kind),
    scenes: picks("scenes", ORDER_SCENES),
    otherScene: text("otherScene", 160),
    regions: picks("regions", ORDER_REGIONS),
    rigs: picks("rigs", ORDER_RIGS),
    rigNote: text("rigNote", 400),
    licenses: picks("licenses", ORDER_RIGHTS),
    hours: text("hours", 12),
    dueOn: text("dueOn", 10),
    bid: text("bid", 12),
    notes: text("notes", 4000),
    expiresOn: text("expiresOn", 10),
  };
}

/** The draft as the fields `readOrderForm` reads. */
export function draftFields(/** @type {OrderDraft} */ draft) {
  return {
    get: (/** @type {string} */ name) => /** @type {Record<string, unknown>} */ (draft)[name] ?? "",
    getAll: (/** @type {string} */ name) => [/** @type {Record<string, unknown>} */ (draft)[name] ?? []].flat(),
  };
}

/** Which of the checked order's fields each card asks for. */
const STEP_FIELDS = {
  scenes: ["scenes"],
  regions: [],
  rigs: ["rigs", "rigNote"],
  licenses: ["licenses"],
  hours: ["hours"],
  due: ["dueOn"],
  bid: ["bid"],
  notes: [],
  expires: ["expiresOn"],
};

/**
 * What is wrong with one card's answer, or "" when it can move on. The same
 * check the whole order gets when it is sent.
 * @param {string} step
 * @param {OrderDraft} draft
 * @param {string} today YYYY-MM-DD
 */
export function stepError(step, draft, today) {
  const read = readOrderForm(draftFields(draft), today);
  if (read.ok) return "";
  const fields = /** @type {Record<string, string[]>} */ (STEP_FIELDS)[step] ?? Object.keys(read.errors);
  return fields.map((f) => read.errors[f]).find(Boolean) ?? "";
}

/**
 * What the chat box takes while a card is up: the answer the cards do not
 * have. Null when the card has nothing to type, and the box is then shut.
 * @param {string} step
 * @param {OrderDraft} draft
 * `ask` is what the box itself says to type; the card adds no line of its own.
 * @returns {{ field: "otherScene" | "rigNote" | "hours" | "dueOn" | "bid" | "notes" | "expiresOn", ask: string, kind: "text" | "decimal" | "date", max: number } | null}
 */
export function stepTyped(step, draft) {
  if (step === "scenes") return { field: "otherScene", ask: "Something else", kind: "text", max: 160 };
  if (step === "rigs" && draft.rigs.includes("own"))
    return { field: "rigNote", ask: "Your rig: the model, and whether you ship it", kind: "text", max: 400 };
  if (step === "hours") return { field: "hours", ask: "Another amount", kind: "decimal", max: 12 };
  if (step === "due") return { field: "dueOn", ask: "Another day", kind: "date", max: 10 };
  if (step === "bid") return { field: "bid", ask: "Your bid per delivered hour, in US$, before Butter's fee", kind: "decimal", max: 12 };
  if (step === "notes") return { field: "notes", ask: "Tasks and notes", kind: "text", max: 4000 };
  if (step === "expires") return { field: "expiresOn", ask: "Another day", kind: "date", max: 10 };
  return null;
}

/**
 * Butter's fee on a market trade: a share of the price per hour, in
 * hundredths of a percent, with a floor per hour.
 * @typedef {{ bps: number, minCents: number }} Fee
 */

/** What a buyer pays for an hour priced at this much: the price and Butter's fee on top. */
export function withFee(/** @type {number} */ cents, /** @type {Fee} */ fee) {
  return cents + Math.max(Math.round((cents * fee.bps) / 10_000), fee.minCents);
}

/**
 * The bid inside the most a buyer pays per hour: that total with the fee
 * taken off, which is the price the market shows and a workspace is paid.
 * The same sum the seller app does, so both show one number. `withFee` of
 * the answer is the total again whenever the total was made by `withFee`.
 */
export function netOfFee(/** @type {number} */ totalCents, /** @type {Fee} */ fee) {
  let bid = Math.min(Math.floor((totalCents * 10_000) / (10_000 + fee.bps)), totalCents - fee.minCents);
  /* Rounding in the fee can leave the first guess a cent out either way. */
  while (bid > 0 && withFee(bid, fee) > totalCents) bid -= 1;
  while (withFee(bid + 1, fee) <= totalCents) bid += 1;
  return Math.max(bid, 0);
}

/** The fee's share as it is said: "20%". */
export function feeName(/** @type {Fee} */ fee) {
  return `${Number((fee.bps / 100).toFixed(2))}%`;
}

const dollarsOf = (/** @type {number} */ dollars) =>
  `US$${dollars.toLocaleString("en-US", { minimumFractionDigits: dollars % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

const typedDollars = (/** @type {string} */ typed) => Number(typed.trim().replace(/^(US)?[$]/i, "").replace(/,/g, "") || NaN);

/**
 * A typed bid as the chat says it back: "US$12.50 per hour". With the fee,
 * what that comes to as well: "US$10 per hour, US$12 with Butter's 20% fee".
 * What was typed, when it is not a price.
 * @param {string} typed
 * @param {Fee} [fee]
 */
export function bidAsked(typed, fee) {
  const dollars = typedDollars(typed);
  if (!Number.isFinite(dollars) || dollars <= 0) return typed.trim();
  if (!fee) return `${dollarsOf(dollars)} per hour`;
  return `${dollarsOf(dollars)} per hour, ${dollarsOf(withFee(Math.round(dollars * 100), fee) / 100)} with Butter's ${feeName(fee)} fee`;
}

/**
 * A typed bid as the three lines a buyer checks before sending: the bid, the
 * fee on top of it, and what they pay. Empty when it is not a price.
 * @param {string} typed
 * @param {Fee} fee
 * @returns {[string, string][]}
 */
export function bidLines(typed, fee) {
  const dollars = typedDollars(typed);
  if (!Number.isFinite(dollars) || dollars <= 0) return [];
  const bid = Math.round(dollars * 100);
  const total = withFee(bid, fee);
  return [
    ["Your bid", `${dollarsOf(bid / 100)} per hour`],
    [`Butter fee (${feeName(fee)})`, `${dollarsOf((total - bid) / 100)} per hour`],
    ["You pay", `${dollarsOf(total / 100)} per hour`],
  ];
}

/**
 * One card's answer as the buyer's side of the chat says it.
 * @param {string} step
 * @param {OrderDraft} draft
 * @param {Fee} [fee] for the bid to be said with what it comes to
 */
export function stepAnswer(step, draft, fee) {
  if (step === "scenes") return listed(ORDER_SCENES, draft.scenes, draft.otherScene);
  if (step === "regions") return listed(ORDER_REGIONS, draft.regions) || "Anywhere";
  if (step === "rigs") return [listed(ORDER_RIGS, draft.rigs), draft.rigs.includes("own") ? draft.rigNote.trim() : ""].filter(Boolean).join(". ");
  if (step === "licenses") return rightsAsked(draft.licenses);
  if (step === "hours") return `${draft.hours} hours`;
  if (step === "due") return draft.dueOn ? `By ${dayName(draft.dueOn)}` : "No deadline";
  if (step === "bid") return bidAsked(draft.bid, fee);
  if (step === "notes") return draft.notes.trim() || "None";
  if (step === "expires") return draft.expiresOn ? `Until ${dayName(draft.expiresOn)}` : "";
  return "";
}

/** "15 Mar 2027" for 2027-03-15, or what was given when it is not a day. */
export function dayName(/** @type {string} */ day) {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "Exclusive only", or "Exclusive or non-exclusive": what a pick of rights asks for. */
export function rightsAsked(/** @type {string[]} */ licenses) {
  const exclusive = licenses.includes("exclusive");
  const open = licenses.includes("full");
  if (exclusive && open) return "Exclusive or non-exclusive";
  if (exclusive) return "Exclusive only";
  if (open) return "Non-exclusive";
  return listed(ORDER_LICENSES, licenses);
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
