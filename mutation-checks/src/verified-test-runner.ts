import {
  type DryRunOptions,
  type DryRunResult,
  DryRunStatus,
  type MutantRunOptions,
  type MutantRunResult,
  MutantRunStatus,
  type TestRunner,
  type TestRunnerCapabilities,
} from "@stryker-mutator/api/test-runner";

const NO_MUTANT = "none";
const NO_COVERAGE = { static: {}, perTest: {} };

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

/**
 * A stopped or slow database fails tests just as a mutant does.
 * So a mutant counts as caught only if the same tests pass again without it,
 * and then fail a second time with it.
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
    return { ...result, mutantCoverage };
  }

  async mutantRun(options: MutantRunOptions): Promise<MutantRunResult> {
    const result = await this.#testRunner.mutantRun(options);
    if (result.status === MutantRunStatus.Survived) return result;
    await this.#requirePassWithoutMutant(options, result);
    return this.#failAgain(options);
  }

  async #requirePassWithoutMutant(
    options: MutantRunOptions,
    resultWithMutant: MutantRunResult,
  ): Promise<void> {
    const testFilter =
      resultWithMutant.status === MutantRunStatus.Killed
        ? resultWithMutant.killedBy
        : options.testFilter;
    const result = await this.#testRunner.mutantRun({
      ...options,
      testFilter,
      activeMutant: { ...options.activeMutant, id: NO_MUTANT },
    });
    if (result.status !== MutantRunStatus.Survived) {
      throw new Error(
        `The tests fail without the mutant too: ${describeFailure(result)}`,
      );
    }
  }

  async #failAgain(options: MutantRunOptions): Promise<MutantRunResult> {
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
