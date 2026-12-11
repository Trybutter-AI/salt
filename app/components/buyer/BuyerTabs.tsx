"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The buyer app's sections, across the top of each of its pages. */
export default function BuyerTabs({ cart, company }: { cart: number; company: string | null }) {
  const pathname = usePathname();
  const tabs = [
    { href: "/sample-room", label: "Sample room" },
    { href: "/cart", label: cart > 0 ? `Cart (${cart})` : "Cart" },
    { href: "/licenses", label: "SOWs and licenses" },
    { href: "/delivery", label: "Delivery" },
    { href: "/portal", label: "Assignments" },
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
      {company && <span className="buyerTabsCompany">{company}</span>}
    </nav>
  );
}
