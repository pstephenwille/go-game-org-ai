import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EVERY_MUTANT,
  listMutantsIn,
  listUnviableMutantsIn,
  testRustMutants,
} from "./cargo-mutants.ts";
import type { ChangedLinesByRepoPath } from "./changed-lines.ts";
import { findCommandSurvivors } from "./command-mutants.ts";
import { describeScore } from "./describe-result.ts";
import { fail } from "./fail.ts";
import {
  describeAsBadge,
  findCountedSurvivors,
  scoreMutants,
} from "./mutation-score.ts";
import { loadSettings, type TestedByCommand } from "./settings.ts";
import { describeSkipMarkers, findSkipMarkers } from "./skip-markers.ts";
import { listFiles, readSourceFiles } from "./source-files.ts";
import {
  inSourceFolder,
  RUST_FILES,
  SCRIPT_SOURCES,
} from "./source-patterns.ts";
import type { TestedCode } from "./survivor.ts";

const RUST_SOURCES = inSourceFolder(RUST_FILES);
const NOTHING: TestedCode = { mutantCount: 0, survivors: [] };

function testByCommand({ files, command }: TestedByCommand): TestedCode {
  const unviableMutants = listUnviableMutantsIn(files);
  const mutants = listMutantsIn(EVERY_MUTANT, files).filter(
    ({ name }) => !unviableMutants.includes(name),
  );
  return {
    mutantCount: mutants.length,
    survivors: findCommandSurvivors(process.cwd(), mutants, command),
  };
}

function testRust(testedByCommand?: TestedByCommand): TestedCode[] {
  if (listFiles([RUST_SOURCES]).length === 0) return [];
  return [
    testRustMutants(EVERY_MUTANT, testedByCommand?.files ?? []),
    testedByCommand ? testByCommand(testedByCommand) : NOTHING,
  ];
}

function listEveryLine(): ChangedLinesByRepoPath {
  return Object.fromEntries(
    listFiles(SCRIPT_SOURCES).map((file) => [
      file,
      readFileSync(file, "utf8")
        .split("\n")
        .map((_, index) => index + 1),
    ]),
  );
}

/** Loads Stryker only for TypeScript, so a Rust repo doesn't have to install it. */
async function testTypeScript(
  testsRunInBrowser: boolean,
  earlierResultsFile: string,
): Promise<TestedCode[]> {
  const everyLine = listEveryLine();
  if (Object.keys(everyLine).length === 0) return [];
  if (testsRunInBrowser) {
    fail(
      "This repo's tests run in a browser, where only a sample of the mutants is tried. A sample gives no score.",
    );
  }
  const { testTypeScriptMutants } = await import("./stryker.ts");
  return [
    testTypeScriptMutants(everyLine, testsRunInBrowser, earlierResultsFile),
  ];
}

const [scoreFile, earlierResultsFile] = process.argv.slice(2);
if (!scoreFile || !earlierResultsFile) {
  fail(
    "Usage: measure-mutation-score-cli.ts <score file> <earlier results file>",
  );
}

const skipMarkers = findSkipMarkers(
  readSourceFiles(RUST_SOURCES, ...SCRIPT_SOURCES),
);
if (skipMarkers.length > 0) fail(describeSkipMarkers(skipMarkers));

const settings = loadSettings();
const testedCode = [
  ...testRust(settings.testedByCommand),
  ...(await testTypeScript(
    settings.testsRunInBrowser,
    resolve(earlierResultsFile),
  )),
];
const allCode: TestedCode = {
  mutantCount: testedCode.reduce(
    (total, { mutantCount }) => total + mutantCount,
    0,
  ),
  survivors: testedCode.flatMap(({ survivors }) => survivors),
};
const score = scoreMutants(allCode, settings);
console.log(
  describeScore(score, findCountedSurvivors(allCode.survivors, settings)),
);
writeFileSync(scoreFile, `${JSON.stringify(describeAsBadge(score))}\n`);
