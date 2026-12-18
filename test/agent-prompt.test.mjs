import { test } from "node:test";
import assert from "node:assert/strict";
import { agentPrompt } from "../lib/agent-prompt.mjs";

const base = {
  dataset: { ref: "BTR-010", title: "Kitchen work", description: "Cooks at work." },
  facts: [["OTS quantity", "40 h"], ["Format", ""]],
  items: [{ title: "Prep", description: "Chopping", kind: "video", length: "1:15" }],
  originals: false,
  schema: null,
};
const picture = { title: "Form", description: "", kind: "image", length: "" };
const schema = {
  sections: [{ title: "IMU", rows: [{ label: "Gyroscope", text: "3 axes" }] }],
  tree: "recording/",
  files: [{ name: "gyro.csv", holds: "One row per sample", fields: [["gx", "rad/s"]] }],
};

test("the prompt states what the page states, and leaves out empty facts", () => {
  const text = agentPrompt(base);
  assert.match(text, /BTR-010: Kitchen work\nCooks at work\.\n- OTS quantity: 40 h/);
  assert.match(text, /1\. Prep \(video, 1:15\): Chopping/);
  assert.doesNotMatch(text, /Format:|# Data schema|undefined|null/);
});

test("a video with no download is never asked about as if it were attached", () => {
  const text = agentPrompt({ ...base, schema });
  assert.match(text, /The sample files are not attached/);
  assert.doesNotMatch(text, /I am attaching|Does each attached file|timestamps/);
  assert.match(text, /gyro\.csv: One row per sample\n- gx: rad\/s/);
});

test("pictures come as the stamped PDF, and other kinds are said to be missing", () => {
  assert.match(agentPrompt({ ...base, items: [picture] }), /PDF of the sample pictures.*Ignore the stamp\.$/m);
  assert.match(agentPrompt({ ...base, items: [picture, ...base.items] }), /video and audio samples are not attached/);
});

test("an account with the originals open attaches the zip and gets the recording checks", () => {
  const text = agentPrompt({ ...base, originals: true, schema });
  assert.match(text, /zip of every sample file/);
  assert.match(text, /Do timestamps only go forward/);
  assert.doesNotMatch(text, /not attached|stamp with/);
});

test("no prompt carries a link or an address to sign in with", () => {
  for (const originals of [true, false]) {
    for (const items of [[], [picture], base.items]) {
      assert.doesNotMatch(agentPrompt({ ...base, items, originals, schema }), /https?:|\/samples|@|token/i);
    }
  }
});
