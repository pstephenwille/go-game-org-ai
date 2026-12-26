import { existsSync, readFileSync } from "node:fs";
import { diffWithBase } from "./branch-diff.ts";
import {
  findRustSurvivors,
  listMutantsIn,
  writeDiff,
} from "./cargo-mutants.ts";
import { findChangedLines } from "./changed-lines.ts";
import { findCommandSurvivors } from "./command-mutants.ts";
import { isCoveredElsewhere } from "./covered-elsewhere.ts";
import { describeAllowed, describeUnexplained } from "./describe-result.ts";
import { findUnexplained } from "./exceptions.ts";
import { matchPattern } from "./git.ts";
import {
  readSettings,
  SETTINGS_FILE,
  type TestedByCommand,
} from "./settings.ts";
import { findSkipMarkers } from "./skip-markers.ts";
import { readSourceFiles } from "./source-files.ts";
import {
  inSourceFolder,
  PAGES_WITH_SCRIPTS,
  RUST_FILES,
  SCRIPT_SOURCES,
} from "./source-patterns.ts";
import type { Survivor } from "./survivor.ts";

const RUST_SOURCES = inSourceFolder(RUST_FILES);
const PAGE_SOURCES = PAGES_WITH_SCRIPTS.map(inSourceFolder);
const ALL_SOURCES = [RUST_SOURCES, ...SCRIPT_SOURCES, ...PAGE_SOURCES];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function checkRust(
  baseBranch: string,
  testedByCommand?: TestedByCommand,
): Survivor[] {
  const diff = diffWithBase({
    baseBranch,
    pathspecs: [matchPattern(RUST_SOURCES)],
  });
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
async function checkTypeScript(
  baseBranch: string,
  testsRunInBrowser: boolean,
): Promise<Survivor[]> {
  const changedLines = findChangedLines(baseBranch, SCRIPT_SOURCES);
  if (Object.keys(changedLines).length === 0) return [];
  if (testsRunInBrowser && process.env.GITHUB_ACTIONS !== "true") {
    fail(
      "This repo's mutation check runs only on GitHub, because it breaks the changed files in place. Push the branch and open a pull request to run it.",
    );
  }
  const { testTypeScriptMutants } = await import("./stryker.ts");
  const { mutantCount, triedCount, survivors } = testTypeScriptMutants(
    changedLines,
    testsRunInBrowser,
  );
  console.log(
    triedCount === mutantCount
      ? `Stryker made ${mutantCount} mutants of the TypeScript lines this branch changed.`
      : `Stryker tried ${triedCount} of the ${mutantCount} mutants of the TypeScript lines this branch changed.`,
  );
  return survivors;
}

const baseBranch = process.argv[2] ?? "origin/main";
const { exceptions, coveredElsewhere, testsRunInBrowser, testedByCommand } =
  readSettings(
    existsSync(SETTINGS_FILE) ? readFileSync(SETTINGS_FILE, "utf8") : "{}",
  );

const skipMarkers = findSkipMarkers(readSourceFiles(...ALL_SOURCES));
if (skipMarkers.length > 0) {
  fail(
    `Remove the marker that hides code from mutation testing from ${skipMarkers.join(", ")}. If a mutant makes no difference, add an exception with a reason to ${SETTINGS_FILE}.`,
  );
}

const changedFiles = diffWithBase({
  baseBranch,
  pathspecs: ALL_SOURCES.map(matchPattern),
  format: ["--name-only"],
});
if (changedFiles === "") {
  console.log(`No source changed since ${baseBranch}.`);
  process.exit(0);
}

const changedPages = Object.keys(findChangedLines(baseBranch, PAGE_SOURCES));
if (changedPages.length > 0) {
  fail(
    `The mutation check can't check the code in ${changedPages.join(", ")}. Move the code to a TypeScript file in src/, and the page out of src/.`,
  );
}

const allSurvivors = [
  ...checkRust(baseBranch, testedByCommand),
  ...(await checkTypeScript(baseBranch, testsRunInBrowser)),
];
const survivorsCoveredElsewhere = allSurvivors.filter((survivor) =>
  isCoveredElsewhere(survivor, coveredElsewhere),
);
const survivors = allSurvivors.filter(
  (survivor) => !survivorsCoveredElsewhere.includes(survivor),
);
const unexplained = findUnexplained(survivors, exceptions);
if (unexplained.length > 0) fail(describeUnexplained(unexplained));
console.log(describeAllowed(survivors, survivorsCoveredElsewhere));
