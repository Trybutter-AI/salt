/**
 * The market's filters: the rules that narrow a list by its columns.
 * No database.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_FILTERS, anyFilter, expiryTimes, passes, present, typedScenes, unlisted } from "../lib/market-filter.mjs";

const line = {
centsPerHour: 250,
hours: 100,
scenes: ["food", "retail"],
regions: ["africa"],
rigs: ["umi"],
};
const shown = { side: "Bid", times: ["< 1 mo"] };
const withFilters = (some) => ({ ...NO_FILTERS, ...some });

test("passes every line when nothing is set", () => {
  assert.equal(anyFilter(NO_FILTERS), false);
  assert.equal(passes(line, NO_FILTERS, shown), true);
});

test("holds price and hours between the amounts typed", () => {
  assert.equal(passes(line, withFilters({ minPrice: "2.50" }), shown), true);
  assert.equal(passes(line, withFilters({ minPrice: "2.51" }), shown), false);
  assert.equal(passes(line, withFilters({ maxPrice: "2.49" }), shown), false);
  assert.equal(passes(line, withFilters({ minHours: "100", maxHours: "100" }), shown), true);
  assert.equal(passes(line, withFilters({ maxHours: "99" }), shown), false);
  /* Something that is no amount filters nothing. */
  assert.equal(passes(line, withFilters({ minPrice: "abc" }), shown), true);
});

test("matches a scene, region or rig the line names", () => {
  assert.equal(passes(line, withFilters({ scene: "retail" }), shown), true);
  assert.equal(passes(line, withFilters({ scene: "auto" }), shown), false);
  assert.equal(passes(line, withFilters({ region: "europe" }), shown), false);
  assert.equal(passes(line, withFilters({ rig: "stereo" }), shown), false);
});

test("takes a line with no region or rig as open to any", () => {
  const open = { ...line, regions: [], rigs: [] };
  assert.equal(passes(open, withFilters({ region: "europe", rig: "stereo" }), shown), true);
});

test("narrows by side and time, and all filters together", () => {
  assert.equal(passes(line, withFilters({ side: "Ask" }), shown), false);
  assert.equal(passes(line, withFilters({ time: "ASAP" }), shown), false);
  const all = withFilters({ side: "Bid", time: "< 1 mo", scene: "food", minPrice: "2" });
  assert.equal(anyFilter(all), true);
  assert.equal(passes(line, all, shown), true);
  assert.equal(passes(line, { ...all, rig: "own" }, shown), false);
});

test("offers only the choices some line names", () => {
  const options = [{ id: "food" }, { id: "auto" }, { id: "retail" }];
  assert.deepEqual(present(options, [["retail"], ["food", "other"]]), [{ id: "food" }, { id: "retail" }]);
});

test("matches a typed scene and a country, and offers both", () => {
  const typed = { ...line, scenes: ["food"], otherScene: "Event venues, Hair salons", regions: ["Peru", "latin_america"] };
  assert.equal(passes(typed, withFilters({ scene: "Hair salons", country: "Peru", region: "latin_america" }), shown), true);
  assert.equal(passes(typed, withFilters({ scene: "Agriculture" }), shown), false);
  assert.equal(passes(typed, withFilters({ country: "Chile" }), shown), false);
  assert.equal(passes({ ...line, regions: [] }, withFilters({ country: "Chile" }), shown), true);
  assert.deepEqual(unlisted([{ id: "latin_america" }], [["Peru", "latin_america"], ["Chile"], ["Peru"]]).map((o) => o.name), ["Chile", "Peru"]);
  assert.deepEqual(typedScenes(" Event venues, ,Hair salons"), ["Event venues", "Hair salons"]);
  assert.deepEqual(typedScenes(), []);
});

test("widens expiry choices: today is also within a week and a month", () => {
  assert.deepEqual(expiryTimes(null, "2026-12-16"), ["Open"]);
  assert.deepEqual(expiryTimes("2026-12-16", "2026-12-16"), ["Today", "< 1 wk", "< 1 mo"]);
  assert.deepEqual(expiryTimes("2026-12-20", "2026-12-16"), ["< 1 wk", "< 1 mo"]);
  assert.deepEqual(expiryTimes("2027-01-10", "2026-12-16"), ["< 1 mo"]);
  assert.deepEqual(expiryTimes("2027-03-01", "2026-12-16"), []);
});
