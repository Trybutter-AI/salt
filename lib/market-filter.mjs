/**
 * Narrowing a market list by what its columns say: side, price, hours,
 * scene, region, country, rig and time. Every filter that is set must hold, so they
 * narrow together. Nothing server-only here: the list reads it in the
 * browser. The seller app's `lib/market-filter.ts` is the same rules.
 */

/**
 * `side` is "Bid" or "Ask" on a list that holds both; prices are dollars per
 * hour and hours are hours, as typed; scene, region and rig are one id each
 * (a scene typed on an order is its own words) and country is as a line names it;
 * `time` is one of the names the list gives a line. "" is any.
 * @typedef {{ side: string, minPrice: string, maxPrice: string, minHours: string, maxHours: string,
 *   scene: string, region: string, country: string, rig: string, time: string }} MarketFilters
 * What a filter reads of a line:
 * @typedef {{ centsPerHour: number, hours: number, scenes: string[], otherScene?: string, regions: string[], rigs: string[] }} Filterable
 * `otherScene` is scenes typed in, with commas between; `regions` holds region ids and any countries by name.
 */

/** @type {MarketFilters} */
export const NO_FILTERS = { side: "", minPrice: "", maxPrice: "", minHours: "", maxHours: "", scene: "", region: "", country: "", rig: "", time: "" };

/** A typed amount, or null when the box is empty or holds no number. */
function amount(/** @type {string} */ typed) {
  const text = typed.trim();
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const anyFilter = (/** @type {MarketFilters} */ filters) => Object.values(filters).some((value) => value.trim() !== "");

/**
 * Whether a line passes every filter that is set. A line that names no
 * region is for anywhere, and one that names no rig takes any, so each
 * passes that filter. `shown` is what the list shows for the line: its
 * side, and the time choices it falls under.
 * @param {Filterable} line
 * @param {MarketFilters} filters
 * @param {{ side?: string, times: string[] }} shown
 */
export function passes(line, filters, shown) {
  if (filters.side && shown.side !== filters.side) return false;
  const minPrice = amount(filters.minPrice);
  const maxPrice = amount(filters.maxPrice);
  if (minPrice !== null && line.centsPerHour < Math.round(minPrice * 100)) return false;
  if (maxPrice !== null && line.centsPerHour > Math.round(maxPrice * 100)) return false;
  const minHours = amount(filters.minHours);
  const maxHours = amount(filters.maxHours);
  if (minHours !== null && line.hours < minHours) return false;
  if (maxHours !== null && line.hours > maxHours) return false;
  if (filters.scene && !line.scenes.includes(filters.scene) && !typedScenes(line.otherScene).includes(filters.scene)) return false;
  if (filters.region && line.regions.length > 0 && !line.regions.includes(filters.region)) return false;
  if (filters.country && line.regions.length > 0 && !line.regions.includes(filters.country)) return false;
  if (filters.rig && line.rigs.length > 0 && !line.rigs.includes(filters.rig)) return false;
  if (filters.time && !shown.times.includes(filters.time)) return false;
  return true;
}

/**
 * The choices some line on the list names, in the order they are given.
 * @template {{ id: string }} O
 * @param {O[]} options
 * @param {string[][]} named
 * @returns {O[]}
 */
export function present(options, named) {
  const seen = new Set(named.flat());
  return options.filter((option) => seen.has(option.id));
}

/** "Event venues, Agriculture" as the scenes it names. */
export const typedScenes = (typed = "") => typed.split(",").map((scene) => scene.trim()).filter(Boolean);

/**
 * What lines name that is not one of the options: a typed scene, or a country beside its region. A to Z.
 * @param {{ id: string }[]} options
 * @param {string[][]} named
 */
export function unlisted(options, named) {
  const names = new Set(named.flat().filter((name) => !options.some((option) => option.id === name)));
  return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ id: name, name }));
}

/** How soon an off the shelf line runs out, as choices that widen: today is also within a week. */
export const EXPIRY_TIMES = ["Today", "< 1 wk", "< 1 mo", "Open"];

/** The expiry choices a line falls under. `day` and `today` are YYYY-MM-DD; no day stands until closed. */
export function expiryTimes(/** @type {string | null} */ day, /** @type {string} */ today) {
  if (day === null) return ["Open"];
  const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  /** @type {string[]} */
  const times = [];
  if (days <= 0) times.push("Today");
  if (days < 7) times.push("< 1 wk");
  if (days < 31) times.push("< 1 mo");
  return times;
}
