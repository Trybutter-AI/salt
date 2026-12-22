import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RoomMedia from "../../../components/sample-room/RoomMedia";
import RecordingDocs from "../../../components/sample-room/RecordingDocs";
import styles from "../../../components/sample-room/sample-room.module.css";
import { requireRoom } from "../../../../lib/buyer-portal";
import { getFullRecording, getRoomDataset } from "../../../../lib/sample-room";
import { cartRefs, requestedRefs } from "../../../../lib/cart";
import { mayDownloadOriginals } from "../../../../lib/original-access";
import { addToCartAction, removeFromCartAction, requestSampleAction } from "../../../actions/cart";
import { hasRecordingDocs } from "../../../../lib/egocentric-docs";
import { clock, fileCount, fileSize, playback } from "../../../../lib/sample-room-format";

export const metadata: Metadata = {
  title: "Sample room",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** One dataset: what Butter states about it, and its sample files. */
export default async function SampleDatasetPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  /* Signed out, a ref that exists and one that does not both go to the sign-in form. */
  const buyer = await requireRoom(`/samples/${encodeURIComponent(ref)}`);

  const found = await getRoomDataset(ref);
  if (!found) notFound();
  const { dataset, items } = found;

  const [saved, asked] = await Promise.all([cartRefs(buyer), requestedRefs(buyer)]);
  const inCart = saved.has(dataset.ref);
  const requested = asked.has(dataset.ref);

  /* Drawn over video. Pictures arrive with it already stamped in. */
  const viewer = buyer.email;
  const pictures = items.filter((i) => i.kind === "image").length;
  const originals = items.length > 0 && (await mayDownloadOriginals(buyer, dataset.ref));

  const recording = originals ? await getFullRecording(dataset.ref) : null;

  const listed = items.filter((i) => i.kind === "audio");
  const shown = items.filter((i) => i.kind !== "audio");
  const facts: [string, string][] = [
    ["OTS quantity", dataset.onHand],
    ["Geography", dataset.geography],
    /* The data schema says this, and more, where there is one. */
    ["Format", hasRecordingDocs(dataset.field) ? "" : dataset.format],
    ["In this sample", [fileCount(items.length), playback(dataset.lengthSeconds)].filter(Boolean).join(" · ")],
  ];

  return (
    <main className="buyerPage">
      <nav className={styles.crumb}>
        <Link href="/start" className={styles.link}>
          ← Get started
        </Link>
        <span>{dataset.field}</span>
      </nav>

      <p className={styles.eyebrow}>{dataset.ref}</p>
      <h1 className={styles.headline}>{dataset.title}</h1>
      {dataset.description && <p className={styles.lede}>{dataset.description}</p>}

      {/* Request asks Butter for a clean copy: these files without the viewer's address stamped on them. */}
      <div className={styles.cart}>
        {requested ? (
          <span className="formMsg-success">Requested</span>
        ) : (
          <form action={requestSampleAction}>
            <input type="hidden" name="ref" value={dataset.ref} />
            <button type="submit" className="buyerBtn">
              Request
            </button>
          </form>
        )}
        <form action={inCart ? removeFromCartAction : addToCartAction} className={styles.cartForm}>
          <input type="hidden" name="ref" value={dataset.ref} />
          {inCart ? (
            <>
              <span className={styles.mono}>Saved</span>
              <button type="submit" className="formLinkBtn">
                Remove
              </button>
            </>
          ) : (
            <button type="submit" className="formLinkBtn">
              Save
            </button>
          )}
        </form>
      </div>

      {(pictures > 0 || originals) && (
        <p className={styles.download}>
          {pictures > 0 && (
            <a href={`/samples/${encodeURIComponent(dataset.ref)}/pdf`} download className={styles.link}>
              Download PDF
            </a>
          )}
          {recording && (
            <a href={`/samples/${encodeURIComponent(dataset.ref)}/recording`} download className={styles.link}>
              Download all {fileCount(recording.files)} ({fileSize(recording.sizeBytes)})
            </a>
          )}
          {originals && (
            <a href={`/samples/${encodeURIComponent(dataset.ref)}/originals`} download className={styles.link}>
              {recording ? "Download preview video" : "Download originals"}
            </a>
          )}
        </p>
      )}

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

      {items.length === 0 && <p className="wbEmpty">No sample yet.</p>}

      {shown.length > 0 && (
        <ul className={styles.grid}>
          {shown.map((item) => (
            <li key={item.id}>
              <RoomMedia item={item} viewer={viewer} originals={originals} />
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
              <RoomMedia item={item} viewer={viewer} originals={originals} />
              <span className={`${styles.mono} ${styles.length}`}>
                {item.lengthSeconds !== null ? clock(item.lengthSeconds) : ""}
              </span>
            </li>
          ))}
        </ol>
      )}

      {hasRecordingDocs(dataset.field) && <RecordingDocs />}
    </main>
  );
}
