"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The buyer app's sections, down the left of each of its pages. */
/** `due` is null while the Payment page is hidden. `market` is false with no company account. */
export default function BuyerSidebar({ saved, quoted, due, market }: { saved: number; quoted: number; due: number | null; market: boolean }) {
  const pathname = usePathname();
  const items = [
    { href: "/start", label: "Get started", count: 0 },
    { href: "/samples", label: "Sample room", count: saved },
    { href: "/orders", label: "Orders", count: quoted },
    ...(market ? [{ href: "/market", label: "Market", count: 0 }] : []),
    { href: "/delivery", label: "Delivery", count: 0 },
    ...(due === null ? [] : [{ href: "/payment", label: "Payment", count: due }]),
    { href: "/settings", label: "Settings", count: 0 },
  ];

  return (
    <nav className="buyerSide" aria-label="Buyer app">
      <div className="buyerSideList">
        {items.map((item) => {
          const here = pathname === item.href || pathname.startsWith(`${item.href}/`) || (item.href === "/settings" && pathname.startsWith("/people"));
          return (
            <Link key={item.href} href={item.href} className="buyerSideLink" aria-current={here ? "page" : undefined}>
              {item.label}
              {item.count > 0 && <span className="buyerSideCount">{item.count}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
