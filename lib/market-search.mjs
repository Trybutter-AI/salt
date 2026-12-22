/**
 * Searching the market the way an agent does: by the words on a line (its
 * scenes, countries, region and rig) and by what it pays. The names are the
 * ones the Market page shows, so nobody has to know an id, and every answer
 * says which names the market has, with how much is open under each.
 *
 * The lines are read live, so there is no copy to fall out of date.
 * Nothing server-only here. The seller app's `lib/market-search.ts` has the same rules.
 */

import { typedScenes } from "./market-filter.mjs";
import { ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES } from "./order-terms.mjs";

/**
 * `q` is words that must all be on the line; prices are per hour, in cents, and `minHours` is hours still open.
 * @typedef {{ q?: string, scene?: string, country?: string, region?: string, rig?: string,
 *   minCents?: number, maxCents?: number, minHours?: number }} MarketQuery
 * `payCentsPerHour` is what a buyer pays, which is the price searched here.
 * @typedef {{ scenes: string[], otherScene: string, regions: string[], rigs: string[], hours: number,
 *   payCentsPerHour: number }} Searchable
 * @typedef {{ scenes: string[], countries: string[], regions: string[], rigs: string[] }} LineNames
 * @typedef {{ name: string, lines: number, hours: number }} Choice
 * @typedef {{ scenes: Choice[], countries: Choice[], regions: Choice[], rigs: Choice[] }} Choices
 */

/** Lower case without accents. @param {string} text */
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** @param {string} text @returns {string[]} */
const wordsOf = (text) => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** @param {{ id: string, name: string }[]} options @param {string} id */
const nameOf = (options, id) => options.find((o) => o.id === id)?.name ?? id;

/**
 * A line's scenes, countries, regions and rigs, by name. A region that is not on the list is a country.
 * @param {Searchable} line @returns {LineNames}
 */
export function namesOn(line) {
  const known = (/** @type {string} */ id) => ORDER_REGIONS.some((o) => o.id === id);
  return {
    scenes: [...line.scenes.map((id) => nameOf(ORDER_SCENES, id)), ...typedScenes(line.otherScene)],
    countries: line.regions.filter((id) => !known(id)),
    regions: line.regions.filter(known).map((id) => nameOf(ORDER_REGIONS, id)),
    rigs: line.rigs.map((id) => nameOf(ORDER_RIGS, id)),
  };
}

/** Every word asked for starts a word of the name, so "plumbing" finds "Plumbing and HVAC". @param {string[]} all @param {string} asked */
const names = (all, asked) => {
  const wanted = wordsOf(asked);
  return all.some((name) => {
    const has = wordsOf(name);
    return wanted.every((word) => has.some((h) => h.startsWith(word)));
  });
};

/** The name in full, or the id the filters use. "Niger" is not "Nigeria". @param {string[]} all @param {string[]} ids @param {string} asked */
const is = (all, ids, asked) => [...all, ...ids].some((name) => plain(name) === plain(asked));

/** @param {Searchable} line @param {LineNames} on @param {MarketQuery} query */
function matches(line, on, query) {
  if (query.minCents !== undefined && line.payCentsPerHour < query.minCents) return false;
  if (query.maxCents !== undefined && line.payCentsPerHour > query.maxCents) return false;
  if (query.minHours !== undefined && line.hours < query.minHours) return false;
  if (query.scene && !names(on.scenes, query.scene) && !is([], line.scenes, query.scene)) return false;
  /* As on the page, a line that names no place is for anywhere, and one that names no rig takes any. */
  if (query.country && line.regions.length > 0 && !is(on.countries, [], query.country)) return false;
  if (query.region && line.regions.length > 0 && !is(on.regions, line.regions, query.region)) return false;
  if (query.rig && line.rigs.length > 0 && !names(on.rigs, query.rig) && !is([], line.rigs, query.rig)) return false;
  if (query.q && !names([Object.values(on).flat().join(" ")], query.q)) return false;
  return true;
}

/** @param {{ line: Searchable, on: LineNames }[]} lines @returns {Choices} */
function choicesOf(lines) {
  const count = (/** @type {keyof LineNames} */ key) => {
    /** @type {Map<string, Choice>} */
    const seen = new Map();
    for (const { line, on } of lines) {
      for (const name of new Set(on[key])) {
        const choice = seen.get(name) ?? { name, lines: 0, hours: 0 };
        choice.lines += 1;
        choice.hours = Math.round((choice.hours + line.hours) * 10) / 10;
        seen.set(name, choice);
      }
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  return { scenes: count("scenes"), countries: count("countries"), regions: count("regions"), rigs: count("rigs") };
}

/**
 * The lines that match everything asked for, in the order given, with their
 * hours together. `choices` counts the names on them, or on every line when
 * nothing matched, so whoever asked can see what there is.
 * @template {Searchable} L
 * @param {L[]} lines @param {MarketQuery} query
 * @returns {{ found: { line: L, on: LineNames }[], hours: number, choices: Choices }}
 */
export function searchLines(lines, query) {
  const all = lines.map((line) => ({ line, on: namesOn(line) }));
  const found = all.filter(({ line, on }) => matches(line, on, query));
  return {
    found,
    hours: Math.round(found.reduce((sum, { line }) => sum + line.hours, 0) * 10) / 10,
    choices: choicesOf(found.length > 0 ? found : all),
  };
}

const MAX_LINES = 20;

/**
 * A search as the Get started guide asks it, and what it is told: names and
 * prices, and never a buyer's notes or who anyone is.
 * @param {{ bids: import("./market.mjs").WildLine[], asks: import("./market.mjs").BookLine[] }} book
 * @param {Record<string, unknown>} input
 */
export function searchMarket(book, input) {
  const text = (/** @type {string} */ key) => (typeof input[key] === "string" ? input[key].trim().slice(0, 120) : "") || undefined;
  const cents = (/** @type {string} */ key) => (typeof input[key] === "number" && input[key] > 0 ? Math.round(input[key] * 100) : undefined);
  const wild = input.kind === "wild";
  const lines = wild
    ? book.bids.filter((b) => b.kind === "wild").map((b) => ({ ...b, side: "bid" }))
    : [
        ...book.asks.filter((a) => a.recorded).map((a) => ({ ...a, side: "ask" })),
        ...book.bids.filter((b) => b.kind === "shelf").map((b) => ({ ...b, side: "bid" })),
      ];
  const { found, hours, choices } = searchLines(lines, {
    q: text("words"),
    scene: text("scene"),
    country: text("country"),
    region: text("region"),
    rig: text("rig"),
    minCents: cents("min_price"),
    maxCents: cents("max_price"),
  });
  const short = (/** @type {Choice[]} */ list) => list.map((c) => `${c.name} (${c.lines} open, ${c.hours} h)`);
  return {
    kind: wild ? "in the wild" : "off the shelf",
    matched: found.length,
    hours,
    [found.length > 0 ? "names_on_matches" : "nothing_matched_the_market_has"]: {
      scenes: short(choices.scenes),
      countries: short(choices.countries),
      regions: short(choices.regions),
      rigs: short(choices.rigs),
    },
    shown: found.slice(0, MAX_LINES).map(({ line, on }) => ({
      side: line.side,
      ...on,
      hours: line.hours,
      buyer_pays_usd_per_hour: line.payCentsPerHour / 100,
      expires: line.expiresOn ?? "open",
      this_buyers_own: line.mine,
    })),
  };
}
