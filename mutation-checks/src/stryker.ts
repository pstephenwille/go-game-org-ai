import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ChangedLinesByRepoPath } from "./changed-lines.ts";
import type { PartResults } from "./combine-parts.ts";
import {
  findUnchangedFiles,
  forgetUnsettledResults,
} from "./earlier-results.ts";
import { countBrowserJobs, countJobs } from "./job-count.ts";
import type { Part } from "./mutant-sample.ts";
import { restoreAfter } from "./restore-files.ts";
import { SampleFiles } from "./sample-files.ts";
import {
  CHANGED_LINES_IGNORER,
  type ChangedLinesOptions,
  type EarlierResultsOptions,
  NEW_TESTS_REPORTER,
  SAMPLE_REPORTER,
  type SampleLimits,
  type SampleOptions,
  VERIFIED_VITEST_RUNNER,
} from "./stryker-plugins.ts";
import {
  readTestedMutants,
  type StrykerReport,
  type TestedMutants,
} from "./stryker-report.ts";

const STRYKER = join(
  import.meta.dirname,
  "../node_modules/@stryker-mutator/core/bin/stryker.js",
);
const PLUGINS = join(import.meta.dirname, "stryker-plugins.ts");
const LONGEST_MUTANT_RUN_IN_MILLISECONDS = 300_000;
/** One try is up to three runs, and a constant that every test loads takes nearly the whole suite each time. */
const LONGEST_SAMPLED_RUN_IN_MILLISECONDS = 180_000;
/** Browser tests are too slow to try every mutant (ADR 0004). */
const BROWSER_SAMPLE = { mutants: 40, milliseconds: 5 * 60_000 };
const NO_LIMIT = 0;
/** A new test process starts a new database, before the tables of old tests slow it down. */
const MUTANTS_PER_TEST_PROCESS = 25;
/** Stryker moves its backup back in place, which fails between disks. */
const FOLDER_ON_THE_REPOS_DISK = resolve("node_modules");
const PATTERN_CHARACTERS = /[*?[\]{}()]/g;

function matchExactly(file: string): string {
  return file.replace(PATTERN_CHARACTERS, "[$&]");
}

interface RunOptions {
  testsRunInBrowser: boolean;
  /** Without it, every mutant is tried. */
  chosen?: SampleLimits | Part;
  /** Mutants whose code and tests didn't change keep the result that this file holds for them. */
  earlierResultsFile?: string;
}

interface RunResults {
  report: StrykerReport;
  /** Missing when every mutant was tried. */
  triedIds?: string[];
}

function configureStryker(
  changedLines: ChangedLinesByRepoPath,
  directory: string,
  { testsRunInBrowser, chosen, earlierResultsFile }: RunOptions,
) {
  const changedLinesOptions: ChangedLinesOptions = {
    changedLines: Object.fromEntries(
      Object.entries(changedLines).map(([file, lines]) => [
        resolve(file),
        lines,
      ]),
    ),
    searchedFilesLog: join(directory, "searched-files.txt"),
  };
  const sampleOptions: SampleOptions = chosen
    ? { sample: { chosen, directory } }
    : {};
  const hasEarlierResults =
    earlierResultsFile !== undefined && existsSync(earlierResultsFile);
  const earlierResultsOptions: EarlierResultsOptions = hasEarlierResults
    ? {
        earlierResults: {
          file: earlierResultsFile,
          unchangedFiles: findUnchangedFiles(earlierResultsFile),
        },
      }
    : {};
  const incrementalOptions = earlierResultsFile
    ? { incremental: true, incrementalFile: earlierResultsFile }
    : {};
  return {
    ...changedLinesOptions,
    ...sampleOptions,
    ...earlierResultsOptions,
    ...incrementalOptions,
    mutate: Object.keys(changedLines).map(matchExactly),
    plugins: [PLUGINS],
    ignorers: [CHANGED_LINES_IGNORER],
    testRunner: VERIFIED_VITEST_RUNNER,
    vitest: { related: false },
    concurrency: testsRunInBrowser ? countBrowserJobs() : countJobs(),
    maxTestRunnerReuse: testsRunInBrowser ? NO_LIMIT : MUTANTS_PER_TEST_PROCESS,
    timeoutMS:
      chosen === BROWSER_SAMPLE
        ? LONGEST_SAMPLED_RUN_IN_MILLISECONDS
        : LONGEST_MUTANT_RUN_IN_MILLISECONDS,
    tempDirName: join(directory, "sandboxes"),
    cleanTempDir: "always",
    inPlace: testsRunInBrowser,
    disableTypeChecks: false,
    reporters: ["json", SAMPLE_REPORTER, NEW_TESTS_REPORTER],
    jsonReporter: { fileName: join(directory, "report.json") },
    allowConsoleColors: false,
    warnings: { unknownOptions: false },
  };
}

function runStryker(
  changedLines: ChangedLinesByRepoPath,
  directory: string,
  options: RunOptions,
) {
  const configuration = configureStryker(changedLines, directory, options);
  const configurationFile = join(directory, "stryker.config.json");
  writeFileSync(configurationFile, JSON.stringify(configuration));
  const { error, status } = spawnSync(
    process.execPath,
    [STRYKER, "run", configurationFile],
    { stdio: "inherit" },
  );
  if (error) throw error;
  if (status !== 0) {
    throw new Error(`Stryker could not finish, with status ${status}.`);
  }
  return configuration;
}

function requireEveryFileSearched(
  files: string[],
  searchedFilesLog: string,
): void {
  const searchedFiles = existsSync(searchedFilesLog)
    ? readFileSync(searchedFilesLog, "utf8").split("\n")
    : [];
  const missedFiles = files.filter(
    (file) => !searchedFiles.includes(resolve(file)),
  );
  if (missedFiles.length > 0) {
    throw new Error(
      `Stryker looked for no mutants in ${missedFiles.join(", ")}.`,
    );
  }
}

function createWorkingDirectory(testsRunInBrowser: boolean): string {
  return mkdtempSync(
    join(testsRunInBrowser ? FOLDER_ON_THE_REPOS_DISK : tmpdir(), "stryker-"),
  );
}

function runInDirectory(
  changedLines: ChangedLinesByRepoPath,
  options: RunOptions,
): RunResults {
  const directory = createWorkingDirectory(options.testsRunInBrowser);
  try {
    const { searchedFilesLog, jsonReporter } = runStryker(
      changedLines,
      directory,
      options,
    );
    requireEveryFileSearched(Object.keys(changedLines), searchedFilesLog);
    return {
      report: JSON.parse(readFileSync(jsonReporter.fileName, "utf8")),
      triedIds: options.chosen
        ? new SampleFiles(directory).listTried()
        : undefined,
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** The repo's own Stryker configuration is not read, because it could hide mutants without a reason. */
function tryMutants(
  changedLines: ChangedLinesByRepoPath,
  options: RunOptions,
): RunResults {
  if (!existsSync(STRYKER)) {
    throw new Error(
      `Stryker is not installed. Run npm ci in ${join(import.meta.dirname, "..")}.`,
    );
  }
  const { testsRunInBrowser, earlierResultsFile } = options;
  if (earlierResultsFile) forgetUnsettledResults(earlierResultsFile);
  const run = () => runInDirectory(changedLines, options);
  return testsRunInBrowser
    ? restoreAfter(Object.keys(changedLines), run)
    : run();
}

export function testTypeScriptMutants(
  changedLines: ChangedLinesByRepoPath,
  { earlierResultsFile }: Pick<RunOptions, "earlierResultsFile"> = {},
): TestedMutants {
  const { report } = tryMutants(changedLines, {
    testsRunInBrowser: false,
    earlierResultsFile,
  });
  return readTestedMutants(report, changedLines);
}

/** Tries only a sample, so that a pull request doesn't wait long. */
export function testChangesInBrowser(
  changedLines: ChangedLinesByRepoPath,
): TestedMutants {
  const { report, triedIds } = tryMutants(changedLines, {
    testsRunInBrowser: true,
    chosen: BROWSER_SAMPLE,
  });
  return readTestedMutants(report, changedLines, triedIds);
}

export function tryChangesInBrowser(
  changedLines: ChangedLinesByRepoPath,
  earlierResultsFile: string,
): StrykerReport {
  return tryMutants(changedLines, {
    testsRunInBrowser: true,
    earlierResultsFile,
  }).report;
}

export function testPart(
  changedLines: ChangedLinesByRepoPath,
  part: Part,
): PartResults {
  const { report, triedIds = [] } = tryMutants(changedLines, {
    testsRunInBrowser: true,
    chosen: part,
  });
  const mutants = Object.values(report.files).flatMap((file) => file.mutants);
  const tried = new Set(triedIds);
  for (const file of Object.values(report.files)) {
    file.mutants = file.mutants.filter(({ id }) => tried.has(id));
  }
  return {
    part,
    mutantCount: mutants.filter(({ status }) => status !== "Ignored").length,
    report,
  };
}
