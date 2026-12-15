"use client";

import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import type { OrderView } from "./OrderViews";
import { ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES, dayName, listed, rightsAsked } from "../../../lib/order-terms.mjs";

export type MarketLine = {
  id: number;
  scenes: string[];
  otherScene: string;
  regions: string[];
  rigs: string[];
  hours: number;
  centsPerHour: number;
  mine: boolean;
  recorded: boolean;
  timeframe: string;
  party: string;
};

/** A bounty is a buyer's open in the wild order, so it also carries what the order asked for. */
export type BountyLine = MarketLine & {
  kind: "wild" | "shelf";
  licenses: string[];
  dueOn: string | null;
  ordered: number;
  rigNote: string;
  notes: string;
};

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const count = (n: number) => n.toLocaleString("en-US");

type Fact = [name: string, value: string];

/**
 * One list of the market: a table that runs to the edges of the pane. A
 * line opens to its details, one at a time.
 */
function List<L extends MarketLine>({
  price,
  empty,
  lines,
  facts,
  link,
}: {
  price: string;
  empty: string;
  lines: L[];
  facts: (line: L) => Fact[];
  link?: (line: L) => ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const toggle = (id: number) => setOpen(open === id ? null : id);

  return (
      <table className="marketTable">
        <thead>
          <tr>
            <th scope="col" title="Per delivered hour">
              {price}
            </th>
            <th scope="col">Hours</th>
            <th scope="col">Scenes</th>
            <th scope="col">Region</th>
            <th scope="col">Rig</th>
            <th scope="col" title="How soon the footage is delivered">
              Time
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 && (
            <tr className="marketEmpty">
              <td colSpan={6}>{empty}</td>
            </tr>
          )}
          {lines.map((line) => {
            const scenes = listed(ORDER_SCENES, line.scenes, line.otherScene);
            const region = listed(ORDER_REGIONS, line.regions) || "Anywhere";
            const rig = listed(ORDER_RIGS, line.rigs);
            return (
              <Fragment key={line.id}>
                {/* The account's own lines are tinted blue, in place of a tag. */}
                <tr
                  className={line.mine ? "marketRow marketRowMine" : "marketRow"}
                  tabIndex={0}
                  aria-expanded={open === line.id}
                  onClick={() => toggle(line.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggle(line.id);
                    }
                  }}
                >
                  <td className="marketPrice">{usd(line.centsPerHour)}</td>
                  <td>{count(line.hours)}</td>
                  <td title={scenes}>
                    {line.mine && <span className="wbSrOnly">Yours: </span>}
                    {scenes}
                  </td>
                  <td title={region}>{region}</td>
                  <td title={rig}>{rig}</td>
                  <td title={line.timeframe}>{line.timeframe}</td>
                </tr>
                {open === line.id && (
                  <tr className="marketDetail">
                    <td colSpan={5}>
                      <dl className="marketFacts">
                        {facts(line).map(([name, value]) => (
                          <div key={name}>
                            <dt>{name}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </td>
                    {/* Under the Time column, so it lines up with the row above. */}
                    <td>{link?.(line)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
  );
}

/**
 * The market, one list at a time: footage that is already recorded and sold
 * off the shelf, or bounties, the open in the wild orders buyers have put a
 * price on. The switch between them is the page's (`OrderViews`).
 */
export default function MarketBook({ view, shelf, bounties }: { view: OrderView; shelf: MarketLine[]; bounties: BountyLine[] }) {
  if (view === "shelf") {
    return (
      <List
        price="Price"
        empty="Nothing off the shelf yet"
        lines={shelf}
        facts={(line) => [
          ["Posted by", line.party],
          ["Footage", "Recorded"],
          ["Rights", "Non-exclusive"],
          ["Hours", count(line.hours)],
        ]}
      />
    );
  }
  return (
    <List
      price="Bid"
      empty="No open bounties"
      lines={bounties}
      facts={(line) => {
        const facts: Fact[] = [
          ["Posted by", line.mine ? "Your account" : line.party],
          ["Rights", rightsAsked(line.licenses)],
          ["Needed by", line.dueOn ? dayName(line.dueOn) : "No deadline"],
          ["Hours", line.hours === line.ordered ? count(line.ordered) : `${count(line.hours)} open of ${count(line.ordered)}`],
        ];
        if (line.rigNote) facts.push(["Rig", line.rigNote]);
        if (line.notes) facts.push(["Tasks", line.notes]);
        return facts;
      }}
      link={(line) =>
        line.mine && (
          <Link href={`/orders/${line.id}`} className="portalRowLink">
            Details
          </Link>
        )
      }
    />
  );
}
