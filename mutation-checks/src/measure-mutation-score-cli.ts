import { resolve } from "node:path";
import {
  EVERY_MUTANT,
  listMutantsIn,
  listUnviableMutantsIn,
  testRustMutants,
} from "./cargo-mutants.ts";
import { findCommandSurvivors } from "./command-mutants.ts";
import { listEveryLine } from "./every-line.ts";
import { fail } from "./fail.ts";
import { loadSettings, type TestedByCommand } from "./settings.ts";
import { describeSkipMarkers, findSkipMarkers } from "./skip-markers.ts";
import { listFiles, readSourceFiles } from "./source-files.ts";
import {
  inSourceFolder,
  RUST_FILES,
  SCRIPT_SOURCES,
} from "./source-patterns.ts";
import type { TestedCode } from "./survivor.ts";
import { writeScore } from "./write-score.ts";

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

/** Loads Stryker only for TypeScript, so a Rust repo doesn't have to install it. */
async function testTypeScript(
  testsRunInBrowser: boolean,
  earlierResultsFile: string,
): Promise<TestedCode[]> {
  const everyLine = listEveryLine();
  if (Object.keys(everyLine).length === 0) return [];
  if (testsRunInBrowser) {
    fail(
      "This repo's tests run in a browser, which takes too long for one machine. Use the measure-browser-mutation-score action.",
    );
  }
  const { testTypeScriptMutants } = await import("./stryker.ts");
  return [testTypeScriptMutants(everyLine, { earlierResultsFile })];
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
writeScore(allCode, settings, scoreFile);
