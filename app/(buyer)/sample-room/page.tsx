import type { Metadata } from "next";
import Link from "next/link";
import styles from "../../components/sample-room/sample-room.module.css";
import { requireBuyer } from "../../../lib/buyer-portal";
import { listRoomDatasets, type RoomDataset } from "../../../lib/sample-room";
import { cartRefs } from "../../../lib/cart";
import { fileCount, playback } from "../../../lib/sample-room-format";

export const metadata: Metadata = {
  title: "Sample room",
  robots: { index: false, follow: false },
};

/* Butter adds samples while the page is open, so nothing here is cached. */
export const dynamic = "force-dynamic";

/** Datasets under their field headings, in the order they arrive. */
function byField(datasets: RoomDataset[]): [string, RoomDataset[]][] {
  const fields = new Map<string, RoomDataset[]>();
  for (const d of datasets) fields.set(d.field, [...(fields.get(d.field) ?? []), d]);
  return [...fields];
}

function Row({ d, inCart }: { d: RoomDataset; inCart: boolean }) {
  const cells = (
    <>
      <span className={styles.mono}>{d.ref}</span>
      <span className={styles.name}>
        {d.title}
        <span className={styles.tags}>
          <span className={styles.tag}>{d.source}</span>
          {inCart && <span className={`${styles.tag} ${styles.tagRef}`}>In cart</span>}
        </span>
      </span>
      <span className={styles.mono}>{d.onHand || <span className={styles.dim}>Not stated</span>}</span>
      <span className={styles.mono}>{d.geography || <span className={styles.dim}>Not stated</span>}</span>
      <span className={styles.mono}>{d.format || <span className={styles.dim}>Not stated</span>}</span>
      {d.files > 0 ? (
        <span className={styles.open}>
          <small>{[fileCount(d.files), playback(d.lengthSeconds)].filter(Boolean).join(" · ")}</small>
          Open sample →
        </span>
      ) : (
        <span className={`${styles.open} ${styles.mono} ${styles.dim}`}>No sample yet</span>
      )}
    </>
  );
  return (
    <li>
      {d.files > 0 ? (
        <Link href={`/sample-room/${d.ref}`} className={styles.row}>
          {cells}
        </Link>
      ) : (
        <div className={styles.row}>{cells}</div>
      )}
    </li>
  );
}

/** The catalog: every dataset Butter can supply, with a sample one click in. */
export default async function SampleRoomPage() {
  const buyer = await requireBuyer("/sample-room");
  const inCart = await cartRefs(buyer.inviteId);

  const datasets = await listRoomDatasets();
  const withSamples = datasets.filter((d) => d.files > 0).length;

  return (
    <main className={styles.page}>
      <div className={styles.room}>
        <div className={styles.bar}>
          <h1 className={styles.title}>Sample room</h1>
        </div>

        {datasets.length === 0 ? (
          <p className={styles.empty}>No datasets yet.</p>
        ) : (
          <>
            <p className={styles.tally}>
              {datasets.length === 1 ? "1 dataset" : `${datasets.length} datasets`} · {withSamples} with samples
            </p>
            <div className={styles.cols} aria-hidden>
              <span>Ref</span>
              <span>Dataset</span>
              <span>On hand</span>
              <span>Geography</span>
              <span>Format</span>
              <span className={styles.open}>Sample</span>
            </div>
            {byField(datasets).map(([field, rows]) => (
              <section key={field}>
                <div className={styles.field}>
                  <h2>{field}</h2>
                  <span>{rows.length === 1 ? "1 dataset" : `${rows.length} datasets`}</span>
                </div>
                <ul className={styles.rows}>
                  {rows.map((d) => (
                    <Row key={d.ref} d={d} inCart={inCart.has(d.ref)} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </main>
  );
}
