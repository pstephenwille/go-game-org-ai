import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { StrykerReport } from "./stryker-report.ts";

const SETTLED = ["Killed", "Survived", "NoCoverage"];

/** A slow database can stop a mutant's tests, so a mutant that ran out of time is tried again next time. */
export function forgetUnsettledResults(resultsFile: string): void {
  if (!existsSync(resultsFile)) return;
  const report: StrykerReport = JSON.parse(readFileSync(resultsFile, "utf8"));
  for (const file of Object.values(report.files)) {
    file.mutants = file.mutants.filter(({ status }) =>
      SETTLED.includes(status),
    );
  }
  writeFileSync(resultsFile, JSON.stringify(report));
}

export function findUnchangedFiles(resultsFile: string): string[] {
  const { files }: StrykerReport = JSON.parse(
    readFileSync(resultsFile, "utf8"),
  );
  return Object.entries(files)
    .filter(
      ([file, { source }]) =>
        existsSync(file) && readFileSync(file, "utf8") === source,
    )
    .map(([file]) => file);
}

/**
 * A browser test that ends while a page is still loading reaches more code on
 * a slower machine. Stryker takes that for new coverage and tries the missed
 * mutants of that code again, although no code or test changed. So each result
 * counts as coming from every test that existed, and only a new or edited test
 * makes Stryker try the mutant again. A mutant that crashed the tests names no
 * test that caught it, and would otherwise be tried again every time.
 */
export function creditEveryTest({
  files,
  testFiles = {},
}: StrykerReport): void {
  const testIds = Object.values(testFiles).flatMap(({ tests }) =>
    tests.map(({ id }) => id),
  );
  for (const mutant of Object.values(files).flatMap((file) => file.mutants)) {
    mutant.coveredBy = testIds;
    if (!mutant.killedBy?.length) mutant.killedBy = testIds;
  }
}
