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
import { countBrowserJobs, countJobs } from "./job-count.ts";
import { restoreAfter } from "./restore-files.ts";
import {
  CHANGED_LINES_IGNORER,
  type ChangedLinesOptions,
  VERIFIED_VITEST_RUNNER,
} from "./stryker-plugins.ts";
import { readTestedMutants, type TestedMutants } from "./stryker-report.ts";

const STRYKER = join(
  import.meta.dirname,
  "../node_modules/@stryker-mutator/core/bin/stryker.js",
);
const PLUGINS = join(import.meta.dirname, "stryker-plugins.ts");
const LONGEST_MUTANT_RUN_IN_MILLISECONDS = 300_000;
/** A new test process starts a new database, before the tables of old tests slow it down. */
const MUTANTS_PER_TEST_PROCESS = 25;
/** Stryker moves its backup back in place, which fails between disks. */
const FOLDER_ON_THE_REPOS_DISK = resolve("node_modules");
const PATTERN_CHARACTERS = /[*?[\]{}()]/g;

function matchExactly(file: string): string {
  return file.replace(PATTERN_CHARACTERS, "[$&]");
}

function configureStryker(
  changedLines: ChangedLinesByRepoPath,
  directory: string,
  testsRunInBrowser: boolean,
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
  return {
    ...changedLinesOptions,
    mutate: Object.keys(changedLines).map(matchExactly),
    plugins: [PLUGINS],
    ignorers: [CHANGED_LINES_IGNORER],
    testRunner: VERIFIED_VITEST_RUNNER,
    vitest: { related: false },
    concurrency: testsRunInBrowser ? countBrowserJobs() : countJobs(),
    maxTestRunnerReuse: MUTANTS_PER_TEST_PROCESS,
    timeoutMS: LONGEST_MUTANT_RUN_IN_MILLISECONDS,
    tempDirName: join(directory, "sandboxes"),
    cleanTempDir: "always",
    inPlace: testsRunInBrowser,
    disableTypeChecks: false,
    reporters: ["json"],
    jsonReporter: { fileName: join(directory, "report.json") },
    allowConsoleColors: false,
    warnings: { unknownOptions: false },
  };
}

function runStryker(
  changedLines: ChangedLinesByRepoPath,
  directory: string,
  testsRunInBrowser: boolean,
) {
  const configuration = configureStryker(
    changedLines,
    directory,
    testsRunInBrowser,
  );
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
  testsRunInBrowser: boolean,
): TestedMutants {
  const directory = createWorkingDirectory(testsRunInBrowser);
  try {
    const { searchedFilesLog, jsonReporter } = runStryker(
      changedLines,
      directory,
      testsRunInBrowser,
    );
    requireEveryFileSearched(Object.keys(changedLines), searchedFilesLog);
    return readTestedMutants(
      JSON.parse(readFileSync(jsonReporter.fileName, "utf8")),
      changedLines,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** The repo's own Stryker configuration is not read, because it could hide mutants without a reason. */
export function testTypeScriptMutants(
  changedLines: ChangedLinesByRepoPath,
  testsRunInBrowser: boolean,
): TestedMutants {
  if (!existsSync(STRYKER)) {
    throw new Error(
      `Stryker is not installed. Run npm ci in ${join(import.meta.dirname, "..")}.`,
    );
  }
  const testMutants = () => testInDirectory(changedLines, testsRunInBrowser);
  return testsRunInBrowser
    ? restoreAfter(Object.keys(changedLines), testMutants)
    : testMutants();
}
