"use client";

import { useEffect, useState } from "react";
import type { RoomItem } from "../../../lib/sample-room";
import styles from "./sample-room.module.css";

/**
 * One sample, played in the room. The file comes through a route that checks
 * the buyer's session. A picture arrives already stamped with Butter's name
 * and the buyer's email, so nothing is laid over it here; video has the
 * buyer's login drawn over it, so a screenshot says whose account it was.
 *
 * A picture opens large when clicked: most are pages of text, which nobody
 * can read at the size of a tile.
 */
export default function RoomMedia({
  item,
  viewer,
  originals = false,
}: {
  item: Pick<RoomItem, "id" | "kind" | "title">;
  viewer: string;
  /** The account may keep this dataset's files unstamped. */
  originals?: boolean;
}) {
  const src = `/samples/media/${item.id}`;
  const block = (e: React.SyntheticEvent) => e.preventDefault();
  const [large, setLarge] = useState(false);

  useEffect(() => {
    if (!large) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLarge(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [large]);

  if (item.kind === "audio") {
    return (
      <audio
        className={styles.audio}
        src={src}
        controls
        controlsList="nodownload noplaybackrate"
        preload="none"
        onContextMenu={block}
      />
    );
  }

  if (item.kind === "video") {
    return (
      <div className={styles.frame} onContextMenu={block}>
        <video
          src={src}
          controls
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          playsInline
          preload="metadata"
        />
        <span className={styles.mark} aria-hidden>
          {viewer}
        </span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        className={`${styles.frame} ${styles.frameButton}`}
        onClick={() => setLarge(true)}
        onContextMenu={block}
        aria-label={`Enlarge ${item.title}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${src}?w=800`} alt={item.title} loading="lazy" draggable={false} />
      </button>
      {large && (
        <div
          className={styles.large}
          role="dialog"
          aria-modal
          aria-label={item.title}
          onClick={() => setLarge(false)}
          onContextMenu={block}
        >
          <div className={styles.largeSheet}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={item.title} draggable={false} />
          </div>
          <div className={styles.largeActions}>
            <a href={`${src}?download=1`} download className={styles.largeAction} onClick={(e) => e.stopPropagation()}>
              Download
            </a>
            {originals && (
              <a href={`${src}?original=1`} download className={styles.largeAction} onClick={(e) => e.stopPropagation()}>
                Original
              </a>
            )}
            <button type="button" className={styles.largeAction} autoFocus>
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
