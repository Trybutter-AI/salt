import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RoomMedia from "../../../components/sample-room/RoomMedia";
import styles from "../../../components/sample-room/sample-room.module.css";
import { requireBuyer } from "../../../../lib/buyer-portal";
import { getRoomDataset } from "../../../../lib/sample-room";
import { cartRefs } from "../../../../lib/cart";
import { addToCartAction, removeFromCartAction } from "../../../actions/cart";
import { clock, fileCount, playback } from "../../../../lib/sample-room-format";

export const metadata: Metadata = {
  title: "Sample room",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** One dataset: what Butter states about it, and its sample files. */
export default async function SampleDatasetPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  /* Signed out, a ref that exists and one that does not both go to the sign-in form. */
  const buyer = await requireBuyer(`/sample-room/${encodeURIComponent(ref)}`);

  const found = await getRoomDataset(ref);
  if (!found) notFound();
  const { dataset, items } = found;

  const inCart = (await cartRefs(buyer.inviteId)).has(dataset.ref);

  /* Stamped over pictures and video. */
  const viewer = buyer.email;

  const listed = items.filter((i) => i.kind === "audio");
  const shown = items.filter((i) => i.kind !== "audio");
  const facts: [string, string][] = [
    ["On hand", dataset.onHand],
    ["Geography", dataset.geography],
    ["Format", dataset.format],
    ["In this sample", [fileCount(items.length), playback(dataset.lengthSeconds)].filter(Boolean).join(" · ")],
  ];

  return (
    <main className={styles.page}>
      <div className={styles.room}>
        <nav className={styles.crumb}>
          <Link href="/sample-room" className={styles.link}>
            ← Sample room
          </Link>
          <span>{dataset.field}</span>
        </nav>

        <div className={styles.tags}>
          <span className={`${styles.tag} ${styles.tagRef}`}>{dataset.ref}</span>
          <span className={styles.tag}>{dataset.source}</span>
        </div>
        <h1 className={styles.headline}>{dataset.title}</h1>
        {dataset.description && <p className={styles.lede}>{dataset.description}</p>}

        <form action={inCart ? removeFromCartAction : addToCartAction} className={styles.cart}>
          <input type="hidden" name="ref" value={dataset.ref} />
          {inCart ? (
            <>
              <span className={styles.mono}>In cart</span>
              <button type="submit" className={styles.link}>
                Remove
              </button>
              <Link href="/cart" className={styles.link}>
                Cart
              </Link>
            </>
          ) : (
            <button type="submit" className={styles.add}>
              Add to cart
            </button>
          )}
        </form>

        <dl className={styles.facts}>
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>

        {items.length === 0 && <p className={styles.empty}>No sample yet.</p>}

        {shown.length > 0 && (
          <ul className={styles.grid}>
            {shown.map((item) => (
              <li key={item.id}>
                <RoomMedia item={item} viewer={viewer} />
                <h3>
                  {item.title}
                  {item.lengthSeconds !== null && <span className={styles.mono}>{clock(item.lengthSeconds)}</span>}
                </h3>
                {item.description && <p>{item.description}</p>}
              </li>
            ))}
          </ul>
        )}

        {listed.length > 0 && (
          <ol className={styles.files}>
            {listed.map((item, n) => (
              <li key={item.id} className={styles.file}>
                <span className={`${styles.mono} ${styles.dim}`}>{String(n + 1).padStart(2, "0")}</span>
                <div>
                  {item.title}
                  {item.description && <p>{item.description}</p>}
                </div>
                <RoomMedia item={item} viewer={viewer} />
                <span className={`${styles.mono} ${styles.length}`}>
                  {item.lengthSeconds !== null ? clock(item.lengthSeconds) : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </main>
  );
}
