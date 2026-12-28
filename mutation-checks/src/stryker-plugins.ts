import { appendFileSync, readFileSync } from "node:fs";
import { relative } from "node:path";
import {
  type MutantRunPlan,
  type MutantTestPlan,
  PlanKind,
  type StrykerOptions,
} from "@stryker-mutator/api/core";
import type { Ignorer } from "@stryker-mutator/api/ignore";
import {
  commonTokens,
  declareClassPlugin,
  declareFactoryPlugin,
  type Injector,
  type PluginContext,
  PluginKind,
  tokens,
} from "@stryker-mutator/api/plugin";
import type {
  DryRunCompletedEvent,
  MutationTestingPlanReadyEvent,
  Reporter,
} from "@stryker-mutator/api/report";
import {
  type MutantRunOptions,
  type MutantRunResult,
  MutantRunStatus,
  type TestResult,
} from "@stryker-mutator/api/test-runner";
import { strykerPlugins as vitestPlugins } from "@stryker-mutator/vitest-runner";
import { containsAnyLine } from "./line-range.ts";
import {
  choosePart,
  chooseSample,
  type Part,
  putSampleFirst,
} from "./mutant-sample.ts";
import { type CurrentTest, runOnlyNewTests } from "./new-tests.ts";
import { SampleFiles } from "./sample-files.ts";
import { allowSlowTests, type TestTimeouts } from "./test-timeouts.ts";
import { VerifiedTestRunner } from "./verified-test-runner.ts";
import { isWhitespaceString } from "./whitespace-strings.ts";

export { strykerValidationSchema } from "@stryker-mutator/vitest-runner";

export const CHANGED_LINES_IGNORER = "changed-lines";
export const VERIFIED_VITEST_RUNNER = "verified-vitest";
export const SAMPLE_REPORTER = "sample";
export const NEW_TESTS_REPORTER = "new-tests";

const IGNORED = "Ignored";
const NOT_TRIED = { status: MutantRunStatus.Survived, nrOfTests: 0 } as const;

const NOT_ON_A_CHANGED_LINE = "Not on a changed line";
const ONLY_WHITESPACE = "A string that holds only whitespace";

type ChangedLinesByAbsolutePath = Record<string, number[]>;

export interface ChangedLinesOptions {
  changedLines: ChangedLinesByAbsolutePath;
  searchedFilesLog: string;
}

export interface SampleLimits {
  mutants: number;
  milliseconds: number;
}

/** Without these, every mutant is tried. A part has no time limit. */
export interface SampleOptions {
  sample?: { chosen: SampleLimits | Part; directory: string };
}

/** Without these, there are no earlier results to compare with. */
export interface EarlierResultsOptions {
  earlierResults?: {
    file: string;
    /** Read before Stryker starts, because it breaks the source files in place. */
    unchangedFiles: string[];
  };
}

function readSampleOptions(options: StrykerOptions): SampleOptions["sample"] {
  return (options as unknown as SampleOptions).sample;
}

function isPart(chosen: SampleLimits | Part): chosen is Part {
  return "count" in chosen;
}

interface SyntaxPath {
  node: {
    type: string;
    loc?: { start: { line: number }; end: { line: number } } | null;
  };
  hub: { file: { opts: { filename: string } } };
}

class ChangedLinesIgnorer implements Ignorer {
  static inject = tokens(commonTokens.options);
  readonly #options: ChangedLinesOptions;

  constructor(options: StrykerOptions) {
    this.#options = options as unknown as ChangedLinesOptions;
  }

  shouldIgnore(path: unknown): string | undefined {
    const { node, hub } = path as SyntaxPath;
    const { filename } = hub.file.opts;
    if (node.type === "Program") {
      appendFileSync(this.#options.searchedFilesLog, `${filename}\n`);
      return undefined;
    }
    if (isWhitespaceString(node)) return ONLY_WHITESPACE;
    const { loc } = node;
    if (!loc) return undefined;
    const hasChangedLine = containsAnyLine(
      { firstLine: loc.start.line, lastLine: loc.end.line },
      this.#options.changedLines[filename],
    );
    return hasChangedLine ? undefined : NOT_ON_A_CHANGED_LINE;
  }
}

interface VitestInternals {
  ctx: { projects: { config: TestTimeouts }[] };
}

/** Stryker can't pass timeouts to vitest. */
function listTestConfigs(vitestRunner: unknown): TestTimeouts[] {
  return (vitestRunner as VitestInternals).ctx.projects.map(
    ({ config }) => config,
  );
}

/** Stryker makes its plan before it tries the first mutant, so that is when the time starts. */
class SampleReporter implements Reporter {
  static inject = tokens(commonTokens.options);
  readonly #options: SampleOptions["sample"];

  constructor(options: StrykerOptions) {
    this.#options = readSampleOptions(options);
  }

  onMutationTestingPlanReady({
    mutantPlans,
  }: MutationTestingPlanReadyEvent): void {
    if (!this.#options) return;
    const { chosen, directory } = this.#options;
    const mutants = mutantPlans
      .map(({ mutant }) => mutant)
      .filter(({ status }) => status !== IGNORED);
    const mutantIds = isPart(chosen)
      ? choosePart(mutants, chosen)
      : chooseSample(mutants, chosen.mutants);
    putSampleFirst(mutantPlans as MutantTestPlan[], mutantIds);
    new SampleFiles(directory).writeSample({
      mutantIds,
      endsAt: isPart(chosen)
        ? Number.MAX_SAFE_INTEGER
        : Date.now() + chosen.milliseconds,
    });
  }
}

function locateTests(tests: TestResult[]): CurrentTest[] {
  return tests.flatMap(({ id, name, fileName, startPosition }) =>
    fileName
      ? [
          {
            id,
            name,
            file: relative(process.cwd(), fileName),
            firstLine: startPosition && startPosition.line + 1,
            source: readFileSync(fileName, "utf8"),
          },
        ]
      : [],
  );
}

/** Stryker's report counts lines and columns from 1, and its plans from 0. */
function describePlan({ mutant, runOptions }: MutantRunPlan) {
  const { fileName, mutatorName, replacement, location, coveredBy } = mutant;
  const { start, end } = location;
  return {
    mutant: {
      file: relative(process.cwd(), fileName),
      mutatorName,
      replacement,
      location: {
        start: { line: start.line + 1, column: start.column + 1 },
        end: { line: end.line + 1, column: end.column + 1 },
      },
      coveredBy,
    },
    runOptions,
  };
}

/** Only a reporter hears about both the tests and the plan before the first mutant is tried. */
class NewTestsReporter implements Reporter {
  static inject = tokens(commonTokens.options);
  readonly #earlierResults: EarlierResultsOptions["earlierResults"];
  #tests: TestResult[] = [];

  constructor(options: StrykerOptions) {
    this.#earlierResults = (
      options as unknown as EarlierResultsOptions
    ).earlierResults;
  }

  onDryRunCompleted({ result }: DryRunCompletedEvent): void {
    this.#tests = result.tests;
  }

  onMutationTestingPlanReady({
    mutantPlans,
  }: MutationTestingPlanReadyEvent): void {
    if (!this.#earlierResults) return;
    const { file, unchangedFiles } = this.#earlierResults;
    const runPlans = mutantPlans.filter((plan) => plan.plan === PlanKind.Run);
    runOnlyNewTests(runPlans.map(describePlan), {
      earlier: JSON.parse(readFileSync(file, "utf8")),
      unchangedFiles,
      tests: locateTests(this.#tests),
    });
  }
}

class RepoTestRunner extends VerifiedTestRunner {
  readonly #vitestRunner: unknown;
  readonly #sampleFiles?: SampleFiles;

  constructor(
    vitestRunner: ReturnType<(typeof vitestPlugins)[0]["factory"]>,
    options: StrykerOptions,
  ) {
    super(vitestRunner);
    this.#vitestRunner = vitestRunner;
    const sample = readSampleOptions(options);
    if (sample) this.#sampleFiles = new SampleFiles(sample.directory);
  }

  override async init(): Promise<void> {
    await super.init();
    listTestConfigs(this.#vitestRunner).forEach(allowSlowTests);
  }

  override async mutantRun(
    options: MutantRunOptions,
  ): Promise<MutantRunResult> {
    if (this.#sampleFiles?.startTrying(options.activeMutant.id) === false) {
      return NOT_TRIED;
    }
    return super.mutantRun(options);
  }
}

function createRepoTestRunner(
  injector: Injector<PluginContext>,
): RepoTestRunner {
  return new RepoTestRunner(
    vitestPlugins[0].factory(injector),
    injector.resolve(commonTokens.options),
  );
}
createRepoTestRunner.inject = tokens(commonTokens.injector);

export const strykerPlugins = [
  declareClassPlugin(
    PluginKind.Ignore,
    CHANGED_LINES_IGNORER,
    ChangedLinesIgnorer,
  ),
  declareClassPlugin(PluginKind.Reporter, SAMPLE_REPORTER, SampleReporter),
  declareClassPlugin(PluginKind.Reporter, NEW_TESTS_REPORTER, NewTestsReporter),
  declareFactoryPlugin(
    PluginKind.TestRunner,
    VERIFIED_VITEST_RUNNER,
    createRepoTestRunner,
  ),
];
