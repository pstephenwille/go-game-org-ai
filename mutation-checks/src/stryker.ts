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
import { forgetUnsettledResults } from "./earlier-results.ts";
import { countBrowserJobs, countJobs } from "./job-count.ts";
import { restoreAfter } from "./restore-files.ts";
import { SampleFiles } from "./sample-files.ts";
import type { SampleLimits } from "./sample-limits.ts";
import {
  CHANGED_LINES_IGNORER,
  type ChangedLinesOptions,
  SAMPLE_REPORTER,
  type SampleOptions,
  VERIFIED_VITEST_RUNNER,
} from "./stryker-plugins.ts";
import { readTestedMutants, type TestedMutants } from "./stryker-report.ts";

const STRYKER = join(
  import.meta.dirname,
  "../node_modules/@stryker-mutator/core/bin/stryker.js",
);
const PLUGINS = join(import.meta.dirname, "stryker-plugins.ts");
const LONGEST_MUTANT_RUN_IN_MILLISECONDS = 300_000;
/** One try is up to three runs, and a constant that every test loads takes nearly the whole suite each time. */
const LONGEST_SAMPLED_RUN_IN_MILLISECONDS = 180_000;
const NO_LIMIT = 0;
/** A new test process starts a new database, before the tables of old tests slow it down. */
const MUTANTS_PER_TEST_PROCESS = 25;
/** Stryker moves its backup back in place, which fails between disks. */
const FOLDER_ON_THE_REPOS_DISK = resolve("node_modules");

export interface StrykerRun {
  testsRunInBrowser: boolean;
  /** Without it, every mutant is tried. */
  sample?: SampleLimits;
  /** Mutants whose code and tests didn't change keep the result that this file holds for them. */
  earlierResultsFile?: string;
}

const PATTERN_CHARACTERS = /[*?[\]{}()]/g;

function matchExactly(file: string): string {
  return file.replace(PATTERN_CHARACTERS, "[$&]");
}

function configureStryker(
  changedLines: ChangedLinesByRepoPath,
  directory: string,
  { testsRunInBrowser, sample, earlierResultsFile }: StrykerRun,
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
  const sampleOptions: SampleOptions = sample
    ? { sample: { limits: sample, directory } }
    : {};
  const incrementalOptions = earlierResultsFile
    ? { incremental: true, incrementalFile: earlierResultsFile }
    : {};
  return {
    ...changedLinesOptions,
    ...sampleOptions,
    ...incrementalOptions,
    mutate: Object.keys(changedLines).map(matchExactly),
    plugins: [PLUGINS],
    ignorers: [CHANGED_LINES_IGNORER],
    testRunner: VERIFIED_VITEST_RUNNER,
    vitest: { related: false },
    concurrency: testsRunInBrowser ? countBrowserJobs() : countJobs(),
    maxTestRunnerReuse: testsRunInBrowser ? NO_LIMIT : MUTANTS_PER_TEST_PROCESS,
    timeoutMS: testsRunInBrowser
      ? LONGEST_SAMPLED_RUN_IN_MILLISECONDS
      : LONGEST_MUTANT_RUN_IN_MILLISECONDS,
    tempDirName: join(directory, "sandboxes"),
    cleanTempDir: "always",
    inPlace: testsRunInBrowser,
    disableTypeChecks: false,
    reporters: ["json", SAMPLE_REPORTER],
    jsonReporter: { fileName: join(directory, "report.json") },
    allowConsoleColors: false,
    warnings: { unknownOptions: false },
  };
}

function runStryker(
  changedLines: ChangedLinesByRepoPath,
  directory: string,
  run: StrykerRun,
) {
  const configuration = configureStryker(changedLines, directory, run);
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

function testInDirectory(
  changedLines: ChangedLinesByRepoPath,
  run: StrykerRun,
): TestedMutants {
  const directory = createWorkingDirectory(run.testsRunInBrowser);
  try {
    const { searchedFilesLog, jsonReporter } = runStryker(
      changedLines,
      directory,
      run,
    );
    requireEveryFileSearched(Object.keys(changedLines), searchedFilesLog);
    return readTestedMutants(
      JSON.parse(readFileSync(jsonReporter.fileName, "utf8")),
      changedLines,
      {
        triedIds: run.sample
          ? new SampleFiles(directory).listTried()
          : undefined,
        leavesOutUnclear: run.sample?.isRepresentative,
      },
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** The repo's own Stryker configuration is not read, because it could hide mutants without a reason. */
export function testTypeScriptMutants(
  changedLines: ChangedLinesByRepoPath,
  run: StrykerRun,
): TestedMutants {
  if (!existsSync(STRYKER)) {
    throw new Error(
      `Stryker is not installed. Run npm ci in ${join(import.meta.dirname, "..")}.`,
    );
  }
  if (run.earlierResultsFile) forgetUnsettledResults(run.earlierResultsFile);
  const testMutants = () => testInDirectory(changedLines, run);
  return run.testsRunInBrowser
    ? restoreAfter(Object.keys(changedLines), testMutants)
    : testMutants();
}
