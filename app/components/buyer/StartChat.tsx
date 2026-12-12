"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import DataRows, { type DataRow } from "./DataRows";
import { askAction } from "../../actions/agent";
import { addToCartAction, removeFromCartAction } from "../../actions/cart";
import { clock } from "../../../lib/sample-room-format";
import type { SearchResult } from "../../../lib/search";

type Turn = { role: "user" | "assistant"; text: string; datasets?: SearchResult[] };

/* Kept for the tab, so opening a sample and coming back does not lose the conversation. */
const STORE = "butter-get-started";

/**
 * The Get started chat. The conversation lives in the browser and is sent
 * whole with each question; the server decides who is asking from the
 * session, never from anything sent here.
 */
export default function StartChat({ saved: savedAtLoad }: { saved: string[] }) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [saved, setSaved] = useState(() => new Set(savedAtLoad));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
      if (Array.isArray(kept) && kept.length > 0) setTurns(kept);
    } catch {
      /* Nothing kept, or not readable: start empty. */
    }
  }, []);

  useEffect(() => {
    if (turns.length === 0) return;
    sessionStorage.setItem(STORE, JSON.stringify(turns));
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns, pending]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;

    const next: Turn[] = [...turns, { role: "user", text }];
    setTurns(next);
    setDraft("");
    setError("");
    setPending(true);
    const result = await askAction(next.map((t) => ({ role: t.role, text: t.text, refs: t.datasets?.map((d) => d.ref) }))).catch(() => ({
      error: "That did not go through. Try again.",
    }));
    setPending(false);

    if ("error" in result) {
      /* The question goes back in the box, so nothing typed is lost. */
      setTurns(turns);
      setDraft(text);
      setError(result.error);
      return;
    }
    setSaved(new Set(result.saved));
    setTurns([...next, { role: "assistant", text: result.text, datasets: result.datasets }]);
  };

  /* Saves a dataset or takes it out, then says so here and in the sidebar's count. */
  const keep = async (ref: string, kept: boolean) => {
    const data = new FormData();
    data.set("ref", ref);
    await (kept ? addToCartAction : removeFromCartAction)(data);
    setSaved((before) => {
      const after = new Set(before);
      if (kept) after.add(ref);
      else after.delete(ref);
      return after;
    });
    router.refresh();
  };

  const rowsOf = (datasets: SearchResult[]): DataRow[] =>
    datasets.map((d) => {
      const kept = saved.has(d.ref);
      return {
        key: d.ref,
        name: d.title,
        href: d.files > 0 ? `/samples/${d.ref}` : undefined,
        detail: [d.ref, d.geography].filter(Boolean).join(" · "),
        note: d.samples.map((x) => (x.lengthSeconds === null ? x.title : `${x.title} ${clock(x.lengthSeconds)}`)).join(" · "),
        amount: d.onHand || "Not stated",
        format: d.format || "Not stated",
        action: (
          <form action={() => keep(d.ref, !kept)}>
            <button type="submit" className={kept ? "formLinkBtn" : "buyerBtn"}>
              {kept ? "Remove" : "Save"}
            </button>
          </form>
        ),
      };
    });

  const clear = () => {
    sessionStorage.removeItem(STORE);
    setTurns([]);
    setError("");
  };

  return (
    <main className="buyerPage buyerChat">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Get started</h1>

      {turns.length > 0 && (
        <div className="buyerChatClear">
          <button type="button" className="formLinkBtn" onClick={clear}>
            Clear
          </button>
        </div>
      )}

      <div className="buyerChatTurns" aria-live="polite">
        {turns.map((turn, n) =>
          turn.role === "user" ? (
            <p key={n} className="buyerChatAsked">
              {turn.text}
            </p>
          ) : (
            <div key={n} className="buyerChatAnswered">
              <p>{turn.text}</p>
              {turn.datasets && turn.datasets.length > 0 && <DataRows rows={rowsOf(turn.datasets)} />}
            </div>
          )
        )}
        {pending && <p className="wbEmpty">Searching</p>}
        <div ref={endRef} />
      </div>

      <form onSubmit={ask} className="buyerChatBox">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Describe the data you need"
          aria-label="Describe the data you need"
          autoFocus
          maxLength={2000}
          autoComplete="off"
          className="formInput"
        />
        <button type="submit" className="buyerBtn" disabled={pending || !draft.trim()}>
          Send
        </button>
      </form>
      {error && (
        <p className="buyerNotice" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
