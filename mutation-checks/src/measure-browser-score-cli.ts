import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { combineParts } from "./combine-parts.ts";
import { describeUnclear } from "./describe-result.ts";
import { creditEveryTest } from "./earlier-results.ts";
import { listEveryLine } from "./every-line.ts";
import { fail } from "./fail.ts";
import { readPart } from "./mutant-sample.ts";
import {
  findChangedPackages,
  forgetResultsOfImporters,
  readPackageVersions,
} from "./package-changes.ts";
import { refuseOutsideGitHub } from "./refuse-outside-github.ts";
import { loadSettings } from "./settings.ts";
import { describeSkipMarkers, findSkipMarkers } from "./skip-markers.ts";
import { readSourceFiles } from "./source-files.ts";
import { SCRIPT_SOURCES } from "./source-patterns.ts";
import { testPart, tryChangesInBrowser } from "./stryker.ts";
import { readScoredMutants, type StrykerReport } from "./stryker-report.ts";
import { writeScore } from "./write-score.ts";

function readJson(file: string) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function writeJson(file: string, content: unknown): void {
  writeFileSync(file, JSON.stringify(content));
}

const [stage, scoreFile, resultsDirectory, partsDirectory, partName = ""] =
  process.argv.slice(2);
if (!stage || !scoreFile || !resultsDirectory || !partsDirectory) {
  fail(
    "Usage: measure-browser-score-cli.ts <changes|part|combine> <score file> <results directory> <parts directory> [part, such as 1/10]",
  );
}
const resultsFile = resolve(resultsDirectory, "results.json");
const versionsFile = resolve(resultsDirectory, "package-versions.json");

function prepareEarlierResults(): void {
  const results: StrykerReport = readJson(resultsFile);
  const changedPackages = findChangedPackages(
    readJson(versionsFile),
    readPackageVersions(),
  );
  if (changedPackages.length > 0) {
    console.log(
      `These packages changed, so the files that import them are tried again: ${changedPackages.join(", ")}`,
    );
    forgetResultsOfImporters(results, changedPackages);
  }
  creditEveryTest(results);
  writeJson(resultsFile, results);
}

function finish(report: StrykerReport): void {
  const { testedCode, unclear } = readScoredMutants(report, listEveryLine());
  if (unclear.length > 0) console.log(describeUnclear(unclear));
  writeScore(testedCode, loadSettings(), scoreFile);
  writeJson(versionsFile, readPackageVersions());
}

function measureChanges(): void {
  refuseOutsideGitHub();
  if (!existsSync(resultsFile)) {
    fail("There are no earlier results. Measure every part first.");
  }
  prepareEarlierResults();
  finish(tryChangesInBrowser(listEveryLine(), resultsFile));
}

function measurePart(): void {
  refuseOutsideGitHub();
  const part = readPart(partName);
  mkdirSync(partsDirectory, { recursive: true });
  writeJson(
    join(partsDirectory, `part-${part.number}.json`),
    testPart(listEveryLine(), part),
  );
}

function combine(): void {
  const parts = readdirSync(partsDirectory).map((file) =>
    readJson(join(partsDirectory, file)),
  );
  const combined = combineParts(parts);
  writeJson(resultsFile, combined);
  finish(combined);
}

const skipMarkers = findSkipMarkers(readSourceFiles(...SCRIPT_SOURCES));
if (skipMarkers.length > 0) fail(describeSkipMarkers(skipMarkers));

switch (stage) {
  case "changes":
    measureChanges();
    break;
  case "part":
    measurePart();
    break;
  case "combine":
    combine();
    break;
  default:
    fail(`There is no stage ${stage}. Use changes, part or combine.`);
}
