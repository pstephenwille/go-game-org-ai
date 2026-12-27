import { diffWithBase } from "./branch-diff.ts";
import {
  listMutantsIn,
  selectChanged,
  testRustMutants,
  writeDiff,
} from "./cargo-mutants.ts";
import { findChangedLines } from "./changed-lines.ts";
import { findCommandSurvivors } from "./command-mutants.ts";
import { isCoveredElsewhere } from "./covered-elsewhere.ts";
import {
  describeAllowed,
  describeTried,
  describeUnexplained,
} from "./describe-result.ts";
import { findUnexplained } from "./exceptions.ts";
import { fail } from "./fail.ts";
import { matchPattern } from "./git.ts";
import { refuseOutsideGitHub } from "./refuse-outside-github.ts";
import { PULL_REQUEST_SAMPLE } from "./sample-limits.ts";
import { loadSettings, type TestedByCommand } from "./settings.ts";
import { describeSkipMarkers, findSkipMarkers } from "./skip-markers.ts";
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

function checkRust(
  baseBranch: string,
  testedByCommand?: TestedByCommand,
): Survivor[] {
  const diff = diffWithBase({
    baseBranch,
    pathspecs: [matchPattern(RUST_SOURCES)],
  });
  if (diff === "") return [];
  const changedMutants = selectChanged(writeDiff(diff));
  const filesTestedByCommand = testedByCommand?.files ?? [];
  return [
    ...testRustMutants(changedMutants, filesTestedByCommand).survivors,
    ...findCommandSurvivors(
      process.cwd(),
      listMutantsIn(changedMutants, filesTestedByCommand),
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
  if (testsRunInBrowser) refuseOutsideGitHub();
  const { testTypeScriptMutants } = await import("./stryker.ts");
  const testedMutants = testTypeScriptMutants(changedLines, {
    testsRunInBrowser,
    sample: testsRunInBrowser ? PULL_REQUEST_SAMPLE : undefined,
  });
  console.log(describeTried(testedMutants));
  return testedMutants.survivors;
}

const baseBranch = process.argv[2] ?? "origin/main";
const { exceptions, coveredElsewhere, testsRunInBrowser, testedByCommand } =
  loadSettings();

const skipMarkers = findSkipMarkers(readSourceFiles(...ALL_SOURCES));
if (skipMarkers.length > 0) fail(describeSkipMarkers(skipMarkers));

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
