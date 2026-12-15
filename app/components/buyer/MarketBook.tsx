"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import {
  ORDER_REGIONS,
  ORDER_RIGS,
  ORDER_SCENES,
  listed,
} from "../../../lib/order-terms.mjs";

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

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** One side of the book. A line opens to say more about that bid or ask alone. */
function Side({ lines, ask }: { lines: MarketLine[]; ask: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const toggle = (id: number) => setOpen(open === id ? null : id);

  return (
    <div>
      <table className="marketTable">
        <thead>
          <tr>
            <th scope="col" title="Per delivered hour">
              {ask ? "Ask" : "Bid"}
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
              <td colSpan={6}>{ask ? "No open asks" : "No open bids"}</td>
            </tr>
          )}
          {lines.map((line) => {
            const scenes = listed(ORDER_SCENES, line.scenes, line.otherScene);
            const region = listed(ORDER_REGIONS, line.regions) || "Anywhere";
            const rig = listed(ORDER_RIGS, line.rigs);
            return (
              <Fragment key={line.id}>
                <tr
                  className={
                    line.mine ? "marketRow marketRow-mine" : "marketRow"
                  }
                  title={line.mine ? "Yours" : undefined}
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
                  <td>{line.hours.toLocaleString("en-US")}</td>
                  <td title={scenes}>
                    {line.mine && <span className="marketMine">Yours</span>}
                    {scenes}
                  </td>
                  <td title={region}>{region}</td>
                  <td title={rig}>{rig}</td>
                  <td title={line.timeframe}>{line.timeframe}</td>
                </tr>
                {open === line.id && (
                  <tr className="marketDetail">
                    <td colSpan={6}>
                      <div className="marketDetailRow">
                        <dl className="marketFacts">
                          <div>
                            <dt>Posted by</dt>
                            <dd>{line.mine ? "Your account" : line.party}</dd>
                          </div>
                          {ask && (
                            <div>
                              <dt>Footage</dt>
                              <dd>
                                {line.recorded ? "Recorded" : "To collect"}
                              </dd>
                            </div>
                          )}
                        </dl>
                        {!ask && line.mine && (
                          <Link
                            href={`/orders/${line.id}`}
                            className="portalRowLink"
                          >
                            Open
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The open book in two equal halves that run to the edges of the pane: bids
 * on the left, asks on the right, best price at the top of each.
 */
export default function MarketBook({
  bids,
  asks,
}: {
  bids: MarketLine[];
  asks: MarketLine[];
}) {
  return (
    <div className="marketBook">
      <Side lines={bids} ask={false} />
      <Side lines={asks} ask />
    </div>
  );
}
