import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  listUnviableMutants,
  readTestedRustMutants,
} from "../src/cargo-mutants-report.ts";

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
      readTestedRustMutants(JSON.stringify(report), () => source).survivors,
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

  test("counts every mutant but those that don't compile, since no test could run with them", () => {
    const report = JSON.stringify({
      outcomes: [
        { summary: "Success", scenario: "Baseline" },
        outcome("CaughtMutant", 1),
        outcome("MissedMutant", 2),
        outcome("Unviable", 3),
        outcome("Timeout", 4),
      ],
    });

    assert.equal(readTestedRustMutants(report, () => source).mutantCount, 3);
    assert.deepEqual(listUnviableMutants(report), [
      "src/score.rs:3:9: replace > with >= in score",
    ]);
  });

  test("says when a mutant is in a function marked unfinished", () => {
    const unfinished = source.replace(
      "fn score() {",
      "/** Unfinished: https://github.com/org/shop/issues/210 */ fn score() {",
    );

    const {
      survivors: [survivor],
    } = readTestedRustMutants(
      JSON.stringify({ outcomes: [outcome("MissedMutant", 2)] }),
      () => unfinished,
    );

    assert.equal(survivor.isUnfinished, true);
  });
});
