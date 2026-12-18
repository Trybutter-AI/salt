"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { DrawerBrowse } from "./MarketplaceFilters";

/**
 * The marketplace header on a narrow screen.
 *
 * The header's cells and the scene row do not fit a phone, so below 860px
 * they move behind this toggle, the last cell of the bar, and open under the
 * header as full-width rows: the account first, then the scenes.
 *
 * `account` is the same server-rendered block the wide header uses. It is
 * passed through rather than rebuilt so the sign-in state, and the log out
 * Server Action, stay defined in one place.
 */
export default function MarketplaceMenu({ account }: { account: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const close = () => setOpen(false);

  // Navigating with the menu open would otherwise leave it sitting over
  // the page it just took you to.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={`marketBurger${open ? " marketBurger-open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="marketDrawer"
        aria-label={open ? "Close menu" : "Open menu"}
      >
        <span className="marketBurgerBars" aria-hidden>
          <span />
          <span />
          <span />
        </span>
      </button>

      <div id="marketDrawer" className={`marketDrawer${open ? " marketDrawer-open" : ""}`}>
        {/* A click on any row is a choice made, so the menu shuts. */}
        <div className="marketDrawerAccount" onClick={close}>
          {account}
        </div>

        {/* useSearchParams needs a boundary; the menu is shut on first
            paint either way, so there is nothing to fall back to. */}
        <Suspense fallback={null}>
          <DrawerBrowse onNavigate={close} />
        </Suspense>
      </div>
    </>
  );
}
