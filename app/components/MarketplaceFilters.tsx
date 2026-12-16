"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LISTED_SCENES } from "../../lib/businesses";

/** Clicking the chosen scene type clears it. */
const sceneHref = (id: string, active: string | null) => (id === active ? "/" : `/?scene=${id}`);

/**
 * The scene types, stacked for the mobile drawer.
 *
 * `onNavigate` closes the drawer. A scene link only changes the query string,
 * so the pathname effect that closes the drawer on navigation never fires.
 */
export function DrawerBrowse({ onNavigate }: { onNavigate: () => void }) {
  const active = useSearchParams().get("scene");

  return (
    <nav className="marketDrawerSection" aria-label="Browse by scene type">
      <div className="marketDrawerLabel">Scene</div>
      <Link
        href="/"
        className={`marketDrawerLink${active ? "" : " marketDrawerLinkActive"}`}
        aria-current={active ? undefined : "page"}
        onClick={onNavigate}
      >
        Everything
      </Link>
      {LISTED_SCENES.map((s) => (
        <Link
          key={s.id}
          href={sceneHref(s.id, active)}
          className={`marketDrawerLink${active === s.id ? " marketDrawerLinkActive" : ""}`}
          aria-current={active === s.id ? "page" : undefined}
          onClick={onNavigate}
        >
          {s.name}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The scene row under the header. It only means anything on the index: on
 * /signup and /login it would just be chrome around the form, so it drops out
 * entirely, including the reserved space.
 */
export function SceneFilterBar() {
  const pathname = usePathname();
  if (pathname !== "/") return null;

  return (
    <Suspense fallback={<div className="marketSubNav" />}>
      <SceneFilters />
    </Suspense>
  );
}

function SceneFilters() {
  const active = useSearchParams().get("scene");

  return (
    <div className="marketSubNav">
      <span className="marketSubNavLabel">Scene</span>
      <Link href="/" className={`marketChip${active ? "" : " marketChipActive"}`}>
        All
      </Link>
      {LISTED_SCENES.map((s) => (
        <Link
          key={s.id}
          href={sceneHref(s.id, active)}
          className={`marketChip${active === s.id ? " marketChipActive" : ""}`}
          aria-pressed={active === s.id}
        >
          {s.name}
        </Link>
      ))}
    </div>
  );
}
