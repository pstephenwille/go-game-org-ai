import { existsSync, readFileSync } from "node:fs";
import {
  findRustSurvivors,
  listMutantsIn,
  writeDiff,
} from "./cargo-mutants.ts";
import { findChangedLines } from "./changed-lines.ts";
import { findCommandSurvivors } from "./command-mutants.ts";
import { describeAllowed, describeUnexplained } from "./describe-result.ts";
import { findUnexplained } from "./exceptions.ts";
import { git } from "./git.ts";
import {
  readSettings,
  SETTINGS_FILE,
  type TestedByCommand,
} from "./settings.ts";
import { findSkipMarkers } from "./skip-markers.ts";
import { readSourceFiles } from "./source-files.ts";
import type { Survivor } from "./survivor.ts";

const RUST_SOURCES = "src/**/*.rs";
const TYPESCRIPT_SOURCES = "src/**/*.ts";
const REACT_SOURCES = "src/**/*.tsx";
const ALL_SOURCES = [RUST_SOURCES, TYPESCRIPT_SOURCES, REACT_SOURCES];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function checkRust(
  baseBranch: string,
  testedByCommand?: TestedByCommand,
): Survivor[] {
  const diff = git(
    "diff",
    "--no-ext-diff",
    "--merge-base",
    baseBranch,
    "--",
    `:(glob)${RUST_SOURCES}`,
  );
  if (diff === "") return [];
  const diffFile = writeDiff(diff);
  const filesTestedByCommand = testedByCommand?.files ?? [];
  return [
    ...findRustSurvivors(diffFile, filesTestedByCommand),
    ...findCommandSurvivors(
      process.cwd(),
      listMutantsIn(diffFile, filesTestedByCommand),
      testedByCommand?.command ?? "",
    ),
  ];
}

/** Loads Stryker only when TypeScript changed, so a Rust repo doesn't have to install it. */
async function checkTypeScript(baseBranch: string): Promise<Survivor[]> {
  const changedLines = {
    ...findChangedLines(baseBranch, TYPESCRIPT_SOURCES),
    ...findChangedLines(baseBranch, REACT_SOURCES),
  };
  if (Object.keys(changedLines).length === 0) return [];
  const { testTypeScriptMutants } = await import("./stryker.ts");
  const { mutantCount, survivors } = testTypeScriptMutants(changedLines);
  console.log(
    `Stryker made ${mutantCount} mutants of the TypeScript lines this branch changed.`,
  );
  return survivors;
}

const baseBranch = process.argv[2] ?? "origin/main";
const { exceptions, testedByCommand } = readSettings(
  existsSync(SETTINGS_FILE) ? readFileSync(SETTINGS_FILE, "utf8") : "{}",
);

const skipMarkers = findSkipMarkers(readSourceFiles(...ALL_SOURCES));
if (skipMarkers.length > 0) {
  fail(
    `Remove the marker that hides code from mutation testing from ${skipMarkers.join(", ")}. If a mutant makes no difference, add an exception with a reason to ${SETTINGS_FILE}.`,
  );
}

const changedFiles = git(
  "diff",
  "--name-only",
  "--merge-base",
  baseBranch,
  "--",
  ...ALL_SOURCES.map((pattern) => `:(glob)${pattern}`),
);
if (changedFiles === "") {
  console.log(`No source changed since ${baseBranch}.`);
  process.exit(0);
}

const survivors = [
  ...checkRust(baseBranch, testedByCommand),
  ...(await checkTypeScript(baseBranch)),
];
const unexplained = findUnexplained(survivors, exceptions);
if (unexplained.length > 0) fail(describeUnexplained(unexplained));
console.log(describeAllowed(survivors));
