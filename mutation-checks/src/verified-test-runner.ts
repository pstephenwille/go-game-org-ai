import type { MutantCoverage } from "@stryker-mutator/api/core";
import {
  type DryRunOptions,
  type DryRunResult,
  DryRunStatus,
  type MutantRunOptions,
  type MutantRunResult,
  MutantRunStatus,
  type TestResult,
  type TestRunner,
  type TestRunnerCapabilities,
} from "@stryker-mutator/api/test-runner";

const NO_MUTANT = "none";
const NO_COVERAGE = { static: {}, perTest: {} };

/**
 * Stryker can't tell which tests cover code that runs once, when its file loads,
 * so it names none. It would then never try a missed mutant of that code again
 * when a test is added. It runs every test for such a mutant, so every test covers it.
 */
function coverStaticMutantsByEveryTest(
  { static: staticCoverage, perTest }: MutantCoverage,
  tests: TestResult[],
): MutantCoverage {
  const staticMutants = Object.fromEntries(
    Object.keys(staticCoverage).map((mutantId) => [mutantId, 1]),
  );
  return {
    static: staticCoverage,
    perTest: Object.fromEntries(
      tests.map(({ id }) => [id, { ...staticMutants, ...perTest[id] }]),
    ),
  };
}

function describeFailure(result: MutantRunResult): string {
  switch (result.status) {
    case MutantRunStatus.Killed:
      return result.failureMessage;
    case MutantRunStatus.Error:
      return result.errorMessage;
    case MutantRunStatus.Timeout:
      return result.reason ?? "It ran out of time";
    case MutantRunStatus.Survived:
      return "The tests passed";
  }
}

/** When the tests crashed or ran out of time, no single one is to blame. */
function listFailedTests(result: MutantRunResult): string[] | undefined {
  return result.status === MutantRunStatus.Killed && result.killedBy.length > 0
    ? result.killedBy
    : undefined;
}

/**
 * A stopped or slow database fails tests just as a mutant does.
 * So a mutant counts as caught only if the same tests pass again without it,
 * and then fail a second time with it. If the test that failed passes the second
 * time, all of them run again, because another may still catch the mutant.
 * When they fail without it too, it throws, and Stryker tries the mutant again
 * in a new process with a new database before it gives up.
 */
export class VerifiedTestRunner implements TestRunner {
  readonly #testRunner: TestRunner;

  constructor(testRunner: TestRunner) {
    this.#testRunner = testRunner;
  }

  capabilities(): Promise<TestRunnerCapabilities> | TestRunnerCapabilities {
    return this.#testRunner.capabilities();
  }

  async init(): Promise<void> {
    await this.#testRunner.init?.();
  }

  /** Without any coverage, Stryker would run every test for mutants that no test reaches. */
  async dryRun(options: DryRunOptions): Promise<DryRunResult> {
    const result = await this.#testRunner.dryRun(options);
    if (result.status !== DryRunStatus.Complete) return result;
    const { mutantCoverage = NO_COVERAGE } = result;
    return {
      ...result,
      mutantCoverage: coverStaticMutantsByEveryTest(
        mutantCoverage,
        result.tests,
      ),
    };
  }

  async mutantRun(options: MutantRunOptions): Promise<MutantRunResult> {
    const result = await this.#testRunner.mutantRun(options);
    if (result.status === MutantRunStatus.Survived) return result;
    const failedTests = listFailedTests(result);
    await this.#requirePassWithoutMutant({
      ...options,
      testFilter: failedTests ?? options.testFilter,
    });
    if (failedTests) {
      const repeated = await this.#runAgain({
        ...options,
        testFilter: failedTests,
      });
      if (repeated.status === MutantRunStatus.Killed) return repeated;
    }
    return this.#runAgain(options);
  }

  async #requirePassWithoutMutant(options: MutantRunOptions): Promise<void> {
    const result = await this.#testRunner.mutantRun({
      ...options,
      activeMutant: { ...options.activeMutant, id: NO_MUTANT },
    });
    if (result.status !== MutantRunStatus.Survived) {
      throw new Error(
        `The tests fail without the mutant too: ${describeFailure(result)}`,
      );
    }
  }

  async #runAgain(options: MutantRunOptions): Promise<MutantRunResult> {
    const result = await this.#testRunner.mutantRun(options);
    if (
      result.status === MutantRunStatus.Survived ||
      result.status === MutantRunStatus.Killed
    ) {
      return result;
    }
    return {
      status: MutantRunStatus.Killed,
      failureMessage: describeFailure(result),
      killedBy: [],
      nrOfTests: 0,
    };
  }

  async dispose(): Promise<void> {
    await this.#testRunner.dispose?.();
  }
}
