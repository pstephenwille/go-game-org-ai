import assert from "node:assert/strict";
import { test } from "node:test";
import { signalsBreakingChange } from "../src/version-signal.ts";

const cases = [
  { published: "0.1.0", candidate: "0.1.1", signaled: false },
  { published: "0.1.0", candidate: "0.2.0", signaled: true },
  { published: "0.1.0", candidate: "1.0.0", signaled: true },
  { published: "1.2.0", candidate: "1.3.0", signaled: false },
  { published: "1.2.0", candidate: "2.0.0", signaled: true },
  { published: "2.0.0", candidate: "1.9.0", signaled: false },
];

for (const { published, candidate, signaled } of cases) {
  test(`${published} to ${candidate} ${signaled ? "signals" : "does not signal"} a breaking change`, () => {
    assert.equal(signalsBreakingChange(published, candidate), signaled);
  });
}
