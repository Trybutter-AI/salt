"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The buyer app's sections, across the top of each of its pages. */
export default function BuyerTabs({ cart, people }: { cart: number; people: boolean }) {
  const pathname = usePathname();
  const tabs = [
    { href: "/samples", label: "Sample room" },
    { href: "/cart", label: cart > 0 ? `Cart (${cart})` : "Cart" },
    { href: "/licenses", label: "SOWs and licenses" },
    { href: "/delivery", label: "Delivery" },
    /* Someone with no account yet has no colleagues to list. */
    ...(people ? [{ href: "/people", label: "People" }] : []),
  ];

  return (
    <nav className="buyerTabs" aria-label="Buyer app">
      <div className="buyerTabsList">
        {tabs.map((tab) => {
          const here = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link key={tab.href} href={tab.href} className="buyerTab" aria-current={here ? "page" : undefined}>
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
