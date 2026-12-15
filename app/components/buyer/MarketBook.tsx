"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES, listed } from "../../../lib/order-terms.mjs";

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

/**
 * The open book, bids down the left and asks down the right, best price at
 * the top of each. A row opens to say more about the bid and the ask on it.
 */
export default function MarketBook({ bids, asks }: { bids: MarketLine[]; asks: MarketLine[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const rows = Array.from({ length: Math.max(bids.length, asks.length) }, (_, i) => i);
  if (rows.length === 0) return <p className="wbEmpty">No open bids or asks.</p>;

  const side = (line: MarketLine | undefined, ask: boolean) =>
    line ? (
      <>
        <td className={`wbNum buyerHours${ask ? " marketAsk" : ""}`}>{usd(line.centsPerHour)}</td>
        <td className="wbNum buyerHours">{line.hours.toLocaleString("en-US")}</td>
        <td>
          {listed(ORDER_SCENES, line.scenes, line.otherScene)}
          {line.mine && <span className="marketMine">Yours</span>}
        </td>
      </>
    ) : (
      <td colSpan={3} className={ask ? "marketAsk" : undefined} />
    );

  const details = (line: MarketLine | undefined, ask: boolean) =>
    line ? (
      <td colSpan={3} className={ask ? "marketAsk" : undefined}>
        <dl className="marketFacts">
          <dt>Posted by</dt>
          <dd>{line.mine ? "Your account" : line.party}</dd>
          <dt>Time frame</dt>
          <dd>{line.timeframe}</dd>
          <dt>Region</dt>
          <dd>{listed(ORDER_REGIONS, line.regions) || "Anywhere"}</dd>
          <dt>Rig</dt>
          <dd>{listed(ORDER_RIGS, line.rigs)}</dd>
          {ask && (
            <>
              <dt>Footage</dt>
              <dd>{line.recorded ? "Recorded" : "To collect"}</dd>
            </>
          )}
        </dl>
        {!ask && line.mine && (
          <Link href={`/orders/${line.id}`} className="portalRowLink">
            Open
          </Link>
        )}
      </td>
    ) : (
      <td colSpan={3} className={ask ? "marketAsk" : undefined} />
    );

  return (
    <table className="wbTable buyerList marketBook">
      <thead>
        <tr>
          <th scope="col" className="buyerHours">
            Bid per hour
          </th>
          <th scope="col" className="buyerHours">
            Hours
          </th>
          <th scope="col">Scenes</th>
          <th scope="col" className="buyerHours marketAsk">
            Ask per hour
          </th>
          <th scope="col" className="buyerHours">
            Hours
          </th>
          <th scope="col">Scenes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((i) => (
          <Fragment key={i}>
            <tr
              className="marketRow"
              tabIndex={0}
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setOpen(open === i ? null : i);
                }
              }}
            >
              {side(bids[i], false)}
              {side(asks[i], true)}
            </tr>
            {open === i && (
              <tr className="marketDetail">
                {details(bids[i], false)}
                {details(asks[i], true)}
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
