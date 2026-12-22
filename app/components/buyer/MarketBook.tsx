"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import type { OrderView } from "./OrderViews";
import { MARKET_TIMEFRAMES, ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES, dayName, listed, rightsAsked } from "../../../lib/order-terms.mjs";
import { EXPIRY_TIMES, NO_FILTERS, anyFilter, expiryTimes, passes, present, typedScenes, unlisted, type MarketFilters } from "../../../lib/market-filter.mjs";

export type MarketLine = {
  id: number;
  scenes: string[];
  otherScene: string;
  regions: string[];
  rigs: string[];
  hours: number;
  /** The bid or the ask, before Butter's fee. */
  centsPerHour: number;
  /** What a buyer pays at that price: it and Butter's fee. */
  payCentsPerHour: number;
  mine: boolean;
  recorded: boolean;
  timeframe: string;
  party: string;
  /** The last day the line stands (YYYY-MM-DD), or null when it stands until it is closed. */
  expiresOn: string | null;
};

/** A buyer's bid, which also carries what its order asked for. */
export type WildLine = MarketLine & {
  kind: "wild" | "shelf";
  licenses: string[];
  dueOn: string | null;
  ordered: number;
  rigNote: string;
  notes: string;
};

/** A line of the two-sided off the shelf list: a buyer's bid or a workspace's ask. */
type Sided = (MarketLine | WildLine) & { side: "Bid" | "Ask" };

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const count = (n: number) => n.toLocaleString("en-US");

type Fact = [name: string, value: string];

/** "Today", "22 Dec 2026", or "Open" for a line that stands until it is closed. */
const expiry = (day: string | null, today: string) => (day === null ? "Open" : day === today ? "Today" : dayName(day));

/**
 * One list: a table that runs to the edges of the pane. A line is hovered
 * and clicked as a whole. On the market it opens underneath to its details,
 * one at a time; given `href` it goes to that page instead. Given `times`
 * it has a band of filters above it, one for each column, that narrow the
 * list together; each offers only what some line on the list names.
 */
function List<L extends MarketLine>({
  price,
  time,
  timeOf,
  timesOf,
  times,
  sideOf,
  empty,
  lines: all,
  facts,
  link,
  href,
  tint = true,
  more = [],
}: {
  price: string;
  time: "Time" | "Expires";
  timeOf: (line: L) => string;
  /** The time choices a line falls under, and every choice in order. With these, the list can be filtered. */
  timesOf?: (line: L) => string[];
  times?: readonly string[];
  /** Says Bid or Ask in a first column, for a list that holds both. */
  sideOf?: (line: L) => string;
  empty: string;
  lines: L[];
  facts?: (line: L) => Fact[];
  link?: (line: L) => ReactNode;
  href?: (line: L) => string;
  tint?: boolean;
  /** Columns after the last, for a list that says more of each line. */
  more?: { name: string; width: string; cell: (line: L) => ReactNode }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const columns = (sideOf ? 7 : 6) + more.length;
  const [filters, setFilters] = useState<MarketFilters>(NO_FILTERS);
  const set = (key: keyof MarketFilters) => (e: { target: { value: string } }) => setFilters({ ...filters, [key]: e.target.value });
  const fallsUnder = (line: L) => timesOf?.(line) ?? [];
  const timesShown = new Set(all.flatMap(fallsUnder));
  const lines = times ? all.filter((line) => passes(line, filters, { side: sideOf?.(line), times: fallsUnder(line) })) : all;
  const pick = (key: "side" | "scene" | "region" | "country" | "rig" | "time", name: string, options: { id: string; name: string }[]) => (
    <select className="formInput formSelect" aria-label={name} value={filters[key]} onChange={set(key)}>
      <option value="">{name}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </select>
  );
  /* Scenes, countries and rigs an order names in its own words are choices too. */
  const scenes = [
    ...present(ORDER_SCENES, all.map((line) => line.scenes)),
    ...unlisted(ORDER_SCENES, all.map((line) => typedScenes(line.otherScene))),
  ];
  const countries = unlisted(ORDER_REGIONS, all.map((line) => line.regions));
  const rigsNamed = all.map((line) => line.rigs);
  const rigs = [...present(ORDER_RIGS, rigsNamed), ...unlisted(ORDER_RIGS, rigsNamed)];
  const typed = (key: "minPrice" | "maxPrice" | "minHours" | "maxHours", name: string) => (
    <input
      className="formInput"
      type="number"
      min={0}
      step={key.endsWith("Price") ? "0.01" : "1"}
      inputMode="decimal"
      placeholder={name}
      aria-label={name}
      value={filters[key]}
      onChange={set(key)}
    />
  );

  return (
    <>
    {times && all.length > 0 && (
      <div className="marketFilters" role="group" aria-label="Filters">
        {sideOf && pick("side", "Side", [{ id: "Bid", name: "Bid" }, { id: "Ask", name: "Ask" }])}
        {typed("minPrice", "Min price")}
        {typed("maxPrice", "Max price")}
        {typed("minHours", "Min hours")}
        {typed("maxHours", "Max hours")}
        {pick("scene", "Scenes", scenes)}
        {pick("region", "Region", present(ORDER_REGIONS, all.map((line) => line.regions)))}
        {countries.length > 0 && pick("country", "Country", countries)}
        {pick("rig", "Rig", rigs)}
        {pick("time", time, times.filter((t) => timesShown.has(t)).map((t) => ({ id: t, name: t })))}
        {anyFilter(filters) && (
          <button type="button" className="formLinkBtn" onClick={() => setFilters(NO_FILTERS)}>
            Clear
          </button>
        )}
      </div>
    )}
    <table className="marketTable">
      <thead>
        <tr>
          {sideOf && (
            <th scope="col" className="marketColSide">
              Side
            </th>
          )}
          <th scope="col" className="marketColPrice" title="Per delivered hour">
            {price}
          </th>
          <th scope="col" className="marketColHours">
            Hours
          </th>
          <th scope="col">Scenes</th>
          <th scope="col" className="marketColShare">
            Region
          </th>
          <th scope="col" className="marketColShare">
            Rig
          </th>
          <th scope="col" className="marketColTime" title={time === "Time" ? "How soon the footage is delivered" : "The last day it stands"}>
            {time}
          </th>
          {more.map((column) => (
            <th key={column.name} scope="col" style={{ width: column.width }}>
              {column.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.length === 0 && (
          <tr className="marketEmpty">
            <td colSpan={columns}>{all.length === 0 ? empty : "No matches"}</td>
          </tr>
        )}
        {lines.map((line) => {
          const key = `${sideOf?.(line) ?? ""}${line.id}`;
          const scenes = listed(ORDER_SCENES, line.scenes, line.otherScene);
          const region = listed(ORDER_REGIONS, line.regions) || "Anywhere";
          const rig = listed(ORDER_RIGS, line.rigs);
          const when = timeOf(line);
          const act = () => (href ? router.push(href(line)) : setOpen(open === key ? null : key));
          return (
            <Fragment key={key}>
              {/* The account's own lines are tinted blue, in place of a tag. */}
              <tr
                className={tint && line.mine ? "marketRow marketRowMine" : "marketRow"}
                tabIndex={0}
                role={href ? "link" : undefined}
                aria-expanded={href ? undefined : open === key}
                onClick={act}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    act();
                  }
                }}
              >
                {sideOf && <td>{sideOf(line)}</td>}
                {/* An order from before bids has no price. */}
                <td className="marketPrice">{line.centsPerHour > 0 ? usd(line.centsPerHour) : "None"}</td>
                <td>{count(line.hours)}</td>
                <td title={scenes}>
                  {tint && line.mine && <span className="wbSrOnly">Yours: </span>}
                  {scenes}
                </td>
                <td title={region}>{region}</td>
                <td title={rig}>{rig}</td>
                <td title={when}>{when}</td>
                {more.map((column) => (
                  <td key={column.name}>{column.cell(line)}</td>
                ))}
              </tr>
              {open === key && facts && (
                <tr className="marketDetail">
                  <td colSpan={columns - 1}>
                    <dl className="marketFacts">
                      {facts(line).map(([name, value]) => (
                        <div key={name}>
                          <dt>{name}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </td>
                  {/* Under the last column, so it lines up with the row above. */}
                  <td>{link?.(line)}</td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
    </>
  );
}

const details = (line: MarketLine) =>
  line.mine && (
    <Link href={`/orders/${line.id}`} className="portalRowLink">
      Details
    </Link>
  );

/** What a line costs a buyer once Butter's fee is on top. Nothing for a line with no price. */
const withFeeFact = (line: MarketLine): Fact[] => (line.payCentsPerHour > 0 ? [["With Butter fee", usd(line.payCentsPerHour)]] : []);

/** The time frames an in the wild line can show, soonest first. */
const WILD_TIMES = [...MARKET_TIMEFRAMES.map((t) => t.name), "Open"];

/** What the row does not already say. The hours in the row are the ones still open. */
const bidFacts = (line: WildLine): Fact[] => {
  const facts: Fact[] = [
    ...withFeeFact(line),
    ["Rights", rightsAsked(line.licenses)],
    ["Needed by", line.dueOn ? dayName(line.dueOn) : "No deadline"],
  ];
  if (line.ordered > line.hours) facts.push(["Committed", `${count(line.ordered - line.hours)} h`]);
  if (line.rigNote) facts.push(["Rig", line.rigNote]);
  if (line.notes) facts.push(["Tasks", line.notes]);
  return facts;
};

/**
 * The market, one list at a time. Off the shelf is two-sided: workspaces'
 * asks for footage already recorded above buyers' bids for it, dearest
 * first, so the two meet in the middle; each stands until the day it
 * expires. In the wild is the open orders buyers have put a price on for
 * footage recorded for them. The switch between them is the page's
 * (`OrderViews`). `today` (YYYY-MM-DD) comes from the server.
 */
export default function MarketBook({
  view,
  asks,
  bids,
  today,
}: {
  view: OrderView;
  /** Workspaces' asks for footage already recorded. */
  asks: MarketLine[];
  /** Buyers' bids of both kinds. */
  bids: WildLine[];
  today: string;
}) {
  if (view === "shelf") {
    const dearest = (a: MarketLine, b: MarketLine) => b.centsPerHour - a.centsPerHour || a.id - b.id;
    const lines: Sided[] = [
      ...asks.map((line) => ({ ...line, side: "Ask" as const })).sort(dearest),
      ...bids.filter((b) => b.kind === "shelf").map((line) => ({ ...line, side: "Bid" as const })).sort(dearest),
    ];
    return (
      <List
        key="shelf"
        price="Price"
        time="Expires"
        timeOf={(line) => expiry(line.expiresOn, today)}
        timesOf={(line) => expiryTimes(line.expiresOn, today)}
        times={EXPIRY_TIMES}
        sideOf={(line) => line.side}
        empty="Nothing off the shelf yet"
        lines={lines}
        facts={(line) => [
          ...withFeeFact(line),
          ["Footage", "Recorded"],
          ["Rights", "Non-exclusive"],
        ]}
        link={(line) => line.side === "Bid" && details(line)}
      />
    );
  }
  return (
    <List
      key="wild"
      price="Bid"
      time="Time"
      timeOf={(line) => line.timeframe}
      timesOf={(line) => [line.timeframe]}
      times={WILD_TIMES}
      empty="Nothing in the wild yet"
      lines={bids.filter((b) => b.kind === "wild")}
      facts={bidFacts}
      link={details}
    />
  );
}

/** One of the account's own orders: a market line, where it stands, and the hours delivered against it. */
export type OwnLine = MarketLine & { status: string; ordered: number; delivered: number };

/**
 * Orders: the account's own orders of one kind, laid out as the market is,
 * with where each stands. An in the wild order also shows the hours
 * delivered against it. A line goes to its order, where it is changed or
 * cancelled.
 */
export function OwnOrders({ view, lines, today }: { view: OrderView; lines: OwnLine[]; today: string }) {
  const status = { name: "Status", width: "10rem", cell: (line: OwnLine) => line.status };
  const delivered = {
    name: "Delivered",
    width: "13rem",
    cell: (line: OwnLine) => (
      <span className="orderDelivered">
        <progress max={line.ordered} value={Math.min(line.delivered, line.ordered)} aria-label="Delivered" />
        {count(line.delivered)} of {count(line.ordered)} h
      </span>
    ),
  };
  return (
    <List
      more={view === "shelf" ? [status] : [status, delivered]}
      price="Bid"
      time={view === "shelf" ? "Expires" : "Time"}
      timeOf={(line) => (view === "shelf" ? expiry(line.expiresOn, today) : line.timeframe)}
      empty={view === "shelf" ? "No off the shelf orders" : "No in the wild orders"}
      lines={lines}
      href={(line) => `/orders/${line.id}`}
      tint={false}
    />
  );
}
