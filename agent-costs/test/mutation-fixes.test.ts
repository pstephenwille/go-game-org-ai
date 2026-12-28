import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isFixingMutants, readCheckOutcome } from "../src/mutation-fixes.ts";

const RUST_SURVIVORS = `No test fails when these changes are made to the lines this branch changed:
- src/scoring.rs:12: replace > with >= in is_winner
    points > 0

Add a test that fails for each one. Take what it expects from the spec or glossary, not from what the code does now.`;
const TYPESCRIPT_SURVIVORS = `No test fails when these changes are made to the lines this branch changed:
- src/shop.ts:2: replace total > 100 with total >= 100
    return total > 100;`;
const FILTERED_LOG_OF_THE_FAILED_JOB = `changed-mutants failure
check success
38:- src/shop.ts:2: replace total > 100 with total >= 100`;
const PASSED =
  "The tests catch every mutant that was tried of the lines this branch changed.";

describe("What an agent sees of a mutation check shows survivors when it is", () => {
  const outputs = {
    "the output of the Rust check": RUST_SURVIVORS,
    "the output of the TypeScript check": TYPESCRIPT_SURVIVORS,
    "only the end of a long output": RUST_SURVIVORS.split("\n\n")[1],
    "GitHub's log, which starts each line with the job and time":
      TYPESCRIPT_SURVIVORS.replace(
        /^/gm,
        "changed-mutants\tRun check\t2027-01-01T10:00:00Z ",
      ),
    "only the survivors' lines of the failed job's log":
      FILTERED_LOG_OF_THE_FAILED_JOB,
    "a deleted operator in the failed job's log":
      "changed-mutants\tfail\t30s\n- src/scoring.rs:12: delete ! in is_winner",
    "the output inside a background task's report": JSON.stringify({
      text: TYPESCRIPT_SURVIVORS,
    }),
    "mutants that made the tests run out of time":
      "The tests ran out of time when these changes were made to the lines this branch changed, which doesn't show that they catch them:\n- src/shop.ts:2: replace true with false",
    "a pass followed by survivors": `${PASSED}\n${TYPESCRIPT_SURVIVORS}`,
  };
  for (const [name, output] of Object.entries(outputs)) {
    test(name, () => {
      assert.equal(readCheckOutcome(output), "survivors");
    });
  }
});

describe("What an agent sees of a mutation check shows that it passed when it is", () => {
  const outputs = {
    "that the tests catch every mutant": PASSED,
    "the same from the older version that the engine uses":
      "The tests catch every mutant of the lines this branch changed.",
    "that the remaining ones are allowed":
      "The tests miss 2 mutants of the lines this branch changed, which are allowed: 0 in unfinished code with a ticket, 2 by an exception, and 0 in text covered elsewhere.",
    "GitHub's list of checks": "check\tpass\t1m\nchanged-mutants\tpass\t2m3s\n",
    "GitHub's list of checks as data":
      '{"name":"changed-mutants","conclusion":"SUCCESS"}',
    "survivors followed by a pass": `${RUST_SURVIVORS}\n${PASSED}`,
    "the failed job's survivors followed by a pass": `${FILTERED_LOG_OF_THE_FAILED_JOB}\nchanged-mutants\tpass\t2m3s`,
  };
  for (const [name, output] of Object.entries(outputs)) {
    test(name, () => {
      assert.equal(readCheckOutcome(output), "passed");
    });
  }
});

describe("What an agent sees says nothing about a mutation check when it is", () => {
  const outputs = {
    "other output": "ℹ pass 12\nℹ fail 0",
    "the source code of the check itself":
      // biome-ignore lint/suspicious/noTemplateCurlyInString: it is the source code
      "return `No test fails when these changes are made to the lines this branch changed:\\n${listSurvivors(survivors)}`;",
    "a check that is still running": "changed-mutants\tpending\t0",
    "a check that failed without saying why": "changed-mutants\tfail\t30s",
    "the log of a score run, which lists what the tests miss in older code":
      "The tests catch 95 of 96 mutants. They miss:\n- src/shop.ts:2: replace total > 100 with total >= 100",
  };
  for (const [name, output] of Object.entries(outputs)) {
    test(name, () => {
      assert.equal(readCheckOutcome(output), undefined);
    });
  }
});

describe("Work is fixing mutants", () => {
  const found = { at: 10, outcome: "survivors" } as const;
  const stillFound = { at: 20, outcome: "survivors" } as const;
  const passed = { at: 30, outcome: "passed" } as const;
  const checks = [found, stillFound, passed];

  test("from the check that finds survivors until the check passes", () => {
    const times = [5, 10, 11, 25, 30, 31];
    assert.deepEqual(
      times.filter((at) => isFixingMutants(at, checks, [])),
      [11, 25, 30],
    );
  });

  test("until the merge, when no one looked at the check that passed", () => {
    const times = [11, 15, 16];
    assert.deepEqual(
      times.filter((at) => isFixingMutants(at, [found], [15])),
      [11, 15],
    );
  });

  test("never, when no check found survivors", () => {
    assert.equal(isFixingMutants(40, [passed], []), false);
  });
});
