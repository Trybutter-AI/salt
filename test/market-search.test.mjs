/** Searching the market by the names on its lines, as the Get started guide asks. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { searchLines, searchMarket } from "../lib/market-search.mjs";

const line = (over) => ({
  id: 1, scenes: [], otherScene: "", regions: [], rigs: ["Phone"], hours: 100, centsPerHour: 800, payCentsPerHour: 960,
  mine: false, recorded: false, timeframe: "Open", party: "Buyer C7C5", expiresOn: null, kind: "wild", licenses: [],
  dueOn: null, ordered: 100, rigNote: "", notes: "", ...over,
});
const bids = [
  line({ scenes: ["electrical"], otherScene: "Plumbing and HVAC", regions: ["Mexico", "latin_america"], payCentsPerHour: 1200, hours: 2000 }),
  line({ otherScene: "Hair salons", regions: ["Brazil", "latin_america"], hours: 500.5, notes: "Ask for Acme", mine: true }),
  line({ otherScene: "Hair salons", regions: ["Nigeria", "africa"] }),
  line({ scenes: ["food"], rigs: [] }),
  line({ scenes: ["retail"], regions: ["europe"], kind: "shelf" }),
];
const asks = [line({ scenes: ["food"], regions: ["africa"], rigs: ["stereo"], recorded: true, party: "Seller 7F3A" })];
const at = (query) => searchLines(bids, query).found.map((f) => bids.indexOf(f.line));

test("finds scenes, countries and regions by name, typed in or on the list", () => {
  assert.deepEqual(at({ scene: "plumbing" }), [0]);
  assert.deepEqual(at({ scene: "hair SALON" }), [1, 2]);
  assert.deepEqual(at({ country: "brazil" }), [1, 3]);
  assert.deepEqual(at({ country: "Niger" }), [3], "a part of a country's name is another country");
  assert.deepEqual(at({ region: "Latin America" }), [0, 1, 3]);
  assert.deepEqual(at({ q: "hair brazil" }), [1]);
  assert.deepEqual(at({ minCents: 1000 }), [0]);
});

test("tells the guide what matched, and the names there are when nothing did", () => {
  const any = { scene: "", country: "", region: "", rig: "", words: "", min_price: 0, max_price: 0 };
  const salons = searchMarket({ bids, asks }, { ...any, kind: "wild", scene: "Hair salons" });
  assert.equal(salons.matched, 2);
  assert.equal(salons.hours, 600.5);
  assert.deepEqual(salons.names_on_matches.countries, ["Brazil (1 open, 500.5 h)", "Nigeria (1 open, 100 h)"]);
  assert.equal(salons.shown[0].buyer_pays_usd_per_hour, 9.6);
  assert.doesNotMatch(JSON.stringify(salons), /Acme|Buyer C7C5/, "no notes, and nobody's code");

  const none = searchMarket({ bids, asks }, { ...any, kind: "wild", scene: "bakery" });
  assert.equal(none.matched, 0);
  assert.deepEqual(none.nothing_matched_the_market_has.scenes.map((s) => s.split(" (")[0]), ["Electrical", "Food", "Hair salons", "Plumbing and HVAC"]);

  const shelf = searchMarket({ bids, asks }, { ...any, kind: "off_the_shelf" });
  assert.deepEqual(shelf.shown.map((l) => l.side), ["ask", "bid"]);
});
