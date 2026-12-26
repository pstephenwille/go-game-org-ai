import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readSurvivors } from "../src/cargo-mutants-report.ts";

function outcome(summary: string, line: number) {
  return {
    summary,
    scenario: {
      Mutant: {
        name: `src/score.rs:${line}:9: replace > with >= in score`,
        file: "src/score.rs",
        span: { start: { line, column: 9 } },
        function: { span: { start: { line: 1 }, end: { line: 4 } } },
      },
    },
  };
}

const source = "fn score() {\n    if black > white {\n    }\n}\n";

describe("The report of cargo-mutants", () => {
  test("names each mutant that no test caught, with the line it changed", () => {
    const report = {
      outcomes: [
        { summary: "Success", scenario: "Baseline" },
        outcome("CaughtMutant", 1),
        outcome("MissedMutant", 2),
        outcome("Unviable", 3),
        outcome("Timeout", 4),
      ],
    };

    assert.deepEqual(
      readSurvivors(JSON.stringify(report), () => source),
      [
        {
          file: "src/score.rs",
          lineNumber: 2,
          line: "if black > white {",
          mutation: "replace > with >= in score",
          isUnfinished: false,
        },
      ],
    );
  });

  test("says when a mutant is in a function marked unfinished", () => {
    const unfinished = source.replace(
      "fn score() {",
      "/** Unfinished: https://github.com/org/shop/issues/210 */ fn score() {",
    );

    const [survivor] = readSurvivors(
      JSON.stringify({ outcomes: [outcome("MissedMutant", 2)] }),
      () => unfinished,
    );

    assert.equal(survivor.isUnfinished, true);
  });
});
