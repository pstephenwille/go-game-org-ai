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
