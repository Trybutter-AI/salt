import assert from "node:assert/strict";
import { test } from "node:test";
import { ndaText, readSigner } from "../lib/nda-text.mjs";

const signer = { company: "Acme $& Co", name: "Ana Diaz", title: "CEO", address: "1 Road", email: "ana@acme.test", date: "18 Dec 2026" };

test("the agreement names the signer's company and nobody else's", () => {
  const text = ndaText(signer);
  assert.match(text, /made as of 18 Dec 2026, by and between Butter Services, Inc\./);
  assert.ok(text.includes("and Acme $& Co (“Counterparty”)"));
  assert.ok(text.includes("Signed electronically by: Ana Diaz"));
  for (const t of [text, ndaText()]) {
    assert.ok(t.includes("BUTTER SERVICES, INC.\nSigned electronically by: Jianing Tu\nTitle: COO"), "Butter's side is signed");
    assert.doesNotMatch(t, /nimblemind/i);
    assert.doesNotMatch(t, /\{company\}|\{date\}/);
  }
  for (let n = 1; n <= 13; n++) assert.ok(text.includes(`\n\n${n}. `), `section ${n}`);
});

test("a form is complete only with every field and the box", () => {
  const form = (over = {}) => {
    const data = new FormData();
    for (const [k, v] of Object.entries({ company: "Acme", name: "Ana", title: "CEO", address: "1\nRoad", agree: "on", ...over })) data.set(k, v);
    return data;
  };
  assert.deepEqual(readSigner(form()), { typed: { company: "Acme", name: "Ana", title: "CEO", address: "1 Road" }, complete: true });
  assert.equal(readSigner(form({ title: "  " })).complete, false);
  assert.equal(readSigner(form({ agree: "" })).complete, false);
});
