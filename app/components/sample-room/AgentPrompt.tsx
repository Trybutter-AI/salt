"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./sample-room.module.css";

/** The prompt a buyer takes to their own AI agent (`lib/agent-prompt.mjs`), and a button that copies it. */
export default function AgentPrompt({ prompt }: { prompt: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setState("copied");
    } catch {
      /* The browser refused: leave the text selected, ready to copy by hand. */
      field.current?.focus();
      field.current?.select();
      setState("failed");
    }
  }

  return (
    <section className={styles.agent}>
      <div className={styles.agentHead}>
        <h2>
          <label htmlFor="agent-prompt">Check the data with your agent</label>
        </h2>
        <button type="button" className="buyerBtn" onClick={copy}>
          {state === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      <textarea id="agent-prompt" ref={field} className={styles.agentPrompt} value={prompt} readOnly rows={9} spellCheck={false} />
      <p role="status" className={state === "failed" ? styles.agentFailed : "wbSrOnly"}>
        {state === "copied" ? "Copied" : state === "failed" ? "Your browser blocked the copy. The text is selected, so copy it from there." : ""}
      </p>
    </section>
  );
}
