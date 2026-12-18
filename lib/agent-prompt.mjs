/**
 * The prompt a buyer copies from a dataset's page into their own AI agent, to
 * have the dataset checked.
 *
 * It says only what that page already shows, and it carries no address, token
 * or buyer's email: pasted somewhere else, it opens nothing. The agent is
 * never sent to the site. The buyer attaches what their account can already
 * download, and the prompt says what that is, so an agent given no recording
 * does not answer as if it had played one.
 *
 * @typedef {{ title: string, rows: { label: string, text: string }[] }} Section
 * @typedef {{ name: string, holds: string, fields: [name: string, text: string][] }} File
 * @typedef {{ sections: Section[], tree: string, files: File[] }} Schema
 *
 * @param {{
 *   dataset: { ref: string, title: string, description: string },
 *   facts: [label: string, value: string][],
 *   items: { title: string, description: string, kind: "video" | "audio" | "image", length: string }[],
 *   originals: boolean,
 *   schema: Schema | null,
 * }} input `originals` is whether this account may download the files as stored.
 * @returns {string}
 */
export function agentPrompt({ dataset, facts, items, originals, schema }) {
  const pictures = items.filter((i) => i.kind === "image").length;
  const unattached = items.length - pictures;
  const attached = originals ? "originals" : pictures > 0 ? "pdf" : "none";

  const parts = [
    "Check this sample dataset for me before I license it from Butter.",
    ["# Dataset", `${dataset.ref}: ${dataset.title}`, dataset.description, ...facts.filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`)]
      .filter(Boolean)
      .join("\n"),
  ];

  if (items.length > 0) {
    parts.push(
      ["# Sample files", ...items.map((i, n) => {
        const about = [i.kind, i.length].filter(Boolean).join(", ");
        return `${n + 1}. ${i.title} (${about})${i.description ? `: ${i.description}` : ""}`;
      })].join("\n")
    );
  }

  if (schema) {
    parts.push(
      [
        "# Data schema of one recording",
        ...schema.sections.flatMap((s) => [`${s.title}:`, ...s.rows.map((r) => `- ${r.label}: ${r.text}`)]),
        "Files:",
        schema.tree,
        ...schema.files.flatMap((f) => [`${f.name}: ${f.holds}`, ...f.fields.map(([name, text]) => `- ${name}: ${text}`)]),
      ].join("\n")
    );
  }

  const attachments = {
    originals: "I am attaching the dataset's originals, a zip of every sample file. If you cannot see it, ask me for it before you start.",
    pdf:
      "I am attaching a PDF of the sample pictures. If you cannot see it, ask me for it before you start. " +
      "Every page is stamped with BUTTER and an email address. Ignore the stamp." +
      (unattached > 0 ? " The video and audio samples are not attached." : ""),
    none: "The sample files are not attached. Work from the text above.",
  };
  parts.push(`# Attached\n${attachments[attached]}`);

  const checks = [];
  if (attached !== "none") {
    checks.push(
      "Does each attached file open, and does it match its title and description?",
      "Do the number of files, their format and their lengths match what is stated?",
      "Are any files blank, unreadable, cut short or duplicated?"
    );
    if (schema && originals) {
      checks.push(
        "Where a recording's folder is attached, is every file in the schema there, with the columns and units stated?",
        "Do timestamps only go forward, and do the measured frame and sensor rates match the schema? List any gaps.",
        "Do the cameras, sound and sensors cover the same stretch of time on the device clock?"
      );
    }
  }
  checks.push(
    schema ? "Are the stated facts and the schema consistent with each other?" : "Are the stated facts consistent with each other?",
    "What is missing or unclear that I should ask Butter about?"
  );
  parts.push(["# Checks", ...checks.map((c, n) => `${n + 1}. ${c}`)].join("\n"));

  parts.push(
    "# Answer\nFor each check, say pass, fail or could not check, and give the evidence. " +
      "Only report what you read or measured. Mark anything you had no file for as could not check. " +
      "Then ask what I plan to use the data for, and say how well it fits."
  );

  return parts.join("\n\n");
}
