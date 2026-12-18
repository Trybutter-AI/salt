import { RECORDING_DOCS, RECORDING_FILES, RECORDING_TREE } from "../../../lib/egocentric-docs";
import styles from "./sample-room.module.css";

/** What a delivered egocentric recording holds, under its sample: the devices, then each file and its columns. */
export default function RecordingDocs() {
  return (
    <section className={styles.docs} aria-labelledby="data-schema">
      <h2 id="data-schema">Data schema</h2>

      {RECORDING_DOCS.map((section) => (
        <div key={section.title} className={styles.docPart}>
          <h3>{section.title}</h3>
          <dl className={styles.docRows}>
            {section.rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}

      <div className={styles.docPart}>
        <h3>Files</h3>
        <div>
          <pre className={styles.tree} tabIndex={0} aria-label="Folder of one recording">
            {RECORDING_TREE}
          </pre>
          {RECORDING_FILES.map((file) => (
            <div key={file.name} className={styles.docFile}>
              <h4>{file.name}</h4>
              <p>{file.holds}</p>
              <dl className={`${styles.docRows} ${styles.docFields}`}>
                {file.fields.map(([name, text]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
