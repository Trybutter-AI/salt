import Link from "next/link";

export type OrderView = "shelf" | "wild";

/** `?view=` as a page reads it. Off the shelf comes first and is where a page opens. */
export const viewOf = (view: string | string[] | undefined): OrderView => (view === "wild" ? "wild" : "shelf");

const VIEWS: { id: OrderView; name: string; query: string }[] = [
  { id: "shelf", name: "Off the shelf", query: "" },
  { id: "wild", name: "In the wild", query: "?view=wild" },
];

/**
 * The band at the top of Market and Orders: a switch between off the
 * shelf and in the wild. Orders also has New order, which starts an order
 * of the kind on show; Market only looks.
 */
export default function OrderViews({ base, view, canOrder = false }: { base: "/market" | "/orders"; view: OrderView; canOrder?: boolean }) {
  return (
    <div className="orderViews">
      <nav className="orderViewsSwitch" aria-label="Kind">
        {VIEWS.map((v) => (
          <Link key={v.id} href={`${base}${v.query}`} aria-current={v.id === view ? "page" : undefined} scroll={false}>
            {v.name}
          </Link>
        ))}
      </nav>
      {canOrder && (
        <Link href={view === "shelf" ? "/orders/new?kind=shelf" : "/orders/new"} className="buyerBtn">
          New order
        </Link>
      )}
    </div>
  );
}
