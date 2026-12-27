import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  DryRunStatus,
  type MutantRunOptions,
  type MutantRunResult,
  MutantRunStatus,
  type TestRunner,
} from "@stryker-mutator/api/test-runner";
import { VerifiedTestRunner } from "../src/verified-test-runner.ts";

const mutantRun: MutantRunOptions = {
  activeMutant: {
    id: "7",
    fileName: "src/shop.ts",
    location: { start: { line: 1, column: 0 }, end: { line: 1, column: 9 } },
    mutatorName: "EqualityOperator",
    replacement: "total >= 100",
  },
  sandboxFileName: "src/shop.ts",
  mutantActivation: "runtime",
  reloadEnvironment: false,
  timeout: 1000,
  disableBail: false,
};

const passed: MutantRunResult = {
  status: MutantRunStatus.Survived,
  nrOfTests: 1,
};
const failedAssertion: MutantRunResult = {
  status: MutantRunStatus.Killed,
  killedBy: ["discounts a total over 100"],
  failureMessage: "expected true to be false",
  nrOfTests: 1,
};
const testTimedOut: MutantRunResult = {
  ...failedAssertion,
  failureMessage: "Test timed out in 30000ms.",
};
const crashed: MutantRunResult = {
  status: MutantRunStatus.Error,
  errorMessage: "connect ECONNREFUSED",
};
const looped: MutantRunResult = {
  status: MutantRunStatus.Timeout,
  reason: "Hit limit reached (501/500)",
};

interface TestResults {
  withMutant: MutantRunResult[];
  withoutMutant: MutantRunResult;
}

function runMutant({ withMutant, withoutMutant }: TestResults) {
  const remainingResults = [...withMutant];
  const testRunner: TestRunner = {
    capabilities: () => ({ reloadEnvironment: true }),
    dryRun: async () => ({ status: DryRunStatus.Complete, tests: [] }),
    mutantRun: async ({ activeMutant }) =>
      activeMutant.id === mutantRun.activeMutant.id
        ? (remainingResults.shift() ?? assert.fail("ran the mutant too often"))
        : withoutMutant,
  };
  return new VerifiedTestRunner(testRunner).mutantRun(mutantRun);
}

for (const [ending, result] of Object.entries({
  "makes a test fail": failedAssertion,
  "makes a test run out of time": testTimedOut,
  "crashes the tests": crashed,
  "never stops looping": looped,
})) {
  describe(`A mutant that ${ending}`, () => {
    test("is caught when that happens twice and the tests pass without it", async () => {
      const { status } = await runMutant({
        withMutant: [result, result],
        withoutMutant: passed,
      });

      assert.equal(status, MutantRunStatus.Killed);
    });

    test("survives when the tests pass the second time, because the first time was an accident", async () => {
      const { status } = await runMutant({
        withMutant: [result, passed, passed],
        withoutMutant: passed,
      });

      assert.equal(status, MutantRunStatus.Survived);
    });

    test("proves nothing when the tests also fail without it, so Stryker has to try again in a new process", async () => {
      await assert.rejects(
        runMutant({ withMutant: [result], withoutMutant: crashed }),
        /The tests fail without the mutant too: connect ECONNREFUSED/,
      );
    });
  });
}

describe("Code that no test runs", () => {
  test("is reported as not covered, so its mutants survive without running every test", async () => {
    const testRunner: TestRunner = {
      capabilities: () => ({ reloadEnvironment: true }),
      dryRun: async () => ({ status: DryRunStatus.Complete, tests: [] }),
      mutantRun: async () => passed,
    };

    const result = await new VerifiedTestRunner(testRunner).dryRun({
      coverageAnalysis: "perTest",
      timeout: 1000,
      disableBail: false,
    });

    assert.deepEqual(result, {
      status: DryRunStatus.Complete,
      tests: [],
      mutantCoverage: { static: {}, perTest: {} },
    });
  });
});

describe("A mutant that no test notices", () => {
  test("survives", async () => {
    assert.deepEqual(
      await runMutant({ withMutant: [passed], withoutMutant: passed }),
      passed,
    );
  });
});

describe("Confirming that a test catches a mutant", () => {
  const FAILED_TEST = "discounts a total over 100";
  const COVERING_TESTS = ["shows a total", FAILED_TEST, "adds the tax"];

  async function listTestsOfEachRun(withMutant: MutantRunResult[]) {
    const remainingResults = [...withMutant];
    const testsWithMutant: (string[] | undefined)[] = [];
    const testRunner: TestRunner = {
      capabilities: () => ({ reloadEnvironment: true }),
      dryRun: async () => ({ status: DryRunStatus.Complete, tests: [] }),
      mutantRun: async ({ activeMutant, testFilter }) => {
        if (activeMutant.id !== mutantRun.activeMutant.id) return passed;
        testsWithMutant.push(testFilter);
        return (
          remainingResults.shift() ?? assert.fail("ran the mutant too often")
        );
      },
    };
    const { status } = await new VerifiedTestRunner(testRunner).mutantRun({
      ...mutantRun,
      testFilter: COVERING_TESTS,
    });
    return { status, testsWithMutant };
  }

  test("repeats only the test that failed, because the others say nothing about it", async () => {
    const { status, testsWithMutant } = await listTestsOfEachRun([
      failedAssertion,
      failedAssertion,
    ]);

    assert.equal(status, MutantRunStatus.Killed);
    assert.deepEqual(testsWithMutant, [COVERING_TESTS, [FAILED_TEST]]);
  });

  test("repeats every test when that one passes now, because another may still catch the mutant", async () => {
    const { status, testsWithMutant } = await listTestsOfEachRun([
      failedAssertion,
      passed,
      failedAssertion,
    ]);

    assert.equal(status, MutantRunStatus.Killed);
    assert.deepEqual(testsWithMutant, [
      COVERING_TESTS,
      [FAILED_TEST],
      COVERING_TESTS,
    ]);
  });

  test("repeats every test when the tests crashed, because no single one failed", async () => {
    const { testsWithMutant } = await listTestsOfEachRun([crashed, crashed]);

    assert.deepEqual(testsWithMutant, [COVERING_TESTS, COVERING_TESTS]);
  });
});
