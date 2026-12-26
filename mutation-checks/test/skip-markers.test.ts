import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findSkipMarkers } from "../src/skip-markers.ts";

describe("A marker in the code that hides it from mutation testing", () => {
  test("is found, because exceptions belong in the settings, with a reason", () => {
    const sources = {
      "src/score.rs": "#[mutants::skip]\nfn score() {}\n",
      "src/board.rs": "#[cfg_attr(test, mutants::skip)]\nfn board() {}\n",
      "src/stone.rs": "fn stone() {}\n",
      "src/undo.ts": "// Stryker disable all\nexport const undo = 1;\n",
      "src/redo.tsx": "/* Stryker disable next-line all: a reason */\n",
    };

    assert.deepEqual(findSkipMarkers(sources), [
      "src/score.rs:1",
      "src/board.rs:1",
      "src/undo.ts:1",
      "src/redo.tsx:1",
    ]);
  });
});
