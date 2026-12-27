import type { Part } from "./mutant-sample.ts";
import type { StrykerReport, TestFiles } from "./stryker-report.ts";

export interface PartResults {
  part: Part;
  /** How many mutants all the parts have together. */
  mutantCount: number;
  /** Holds only the mutants of this part. */
  report: StrykerReport;
}

function requireEveryPart(parts: PartResults[]): void {
  const [{ part }] = parts;
  for (let number = 1; number <= part.count; number += 1) {
    if (!parts.some((results) => results.part.number === number)) {
      throw new Error(
        `The results of part ${number} of ${part.count} are missing.`,
      );
    }
  }
}

function requireEveryMutant(parts: PartResults[]): void {
  const triedCount = parts
    .flatMap(({ report }) => Object.values(report.files))
    .reduce((total, { mutants }) => total + mutants.length, 0);
  const mismatch = parts.find(({ mutantCount }) => mutantCount !== triedCount);
  if (mismatch) {
    throw new Error(
      `The parts hold ${triedCount} of ${mismatch.mutantCount} mutants.`,
    );
  }
}

function describeTests(testFiles: TestFiles): { id: string; name: string }[] {
  return Object.entries(testFiles).flatMap(([file, { tests }]) =>
    tests.map(({ id, name }) => ({ id, name: `${file} ${name}` })),
  );
}

/** Each machine numbers the tests in the order in which they happened to run. */
function renumberTests(
  report: StrykerReport,
  testFiles: TestFiles,
): StrykerReport["files"] {
  const idByName = new Map(
    describeTests(testFiles).map(({ id, name }) => [name, id]),
  );
  const newIdByOldId = new Map(
    describeTests(report.testFiles ?? {}).map(({ id, name }) => [
      id,
      idByName.get(name),
    ]),
  );
  const renumber = (testIds?: string[]) =>
    testIds
      ?.map((testId) => newIdByOldId.get(testId))
      .filter((testId) => testId !== undefined);
  return Object.fromEntries(
    Object.entries(report.files).map(([file, { source, mutants }]) => [
      file,
      {
        source,
        mutants: mutants.map((mutant) => ({
          ...mutant,
          coveredBy: renumber(mutant.coveredBy),
          killedBy: renumber(mutant.killedBy),
        })),
      },
    ]),
  );
}

export function combineParts(parts: PartResults[]): StrykerReport {
  if (parts.length === 0) throw new Error("There are no parts to combine.");
  requireEveryPart(parts);
  requireEveryMutant(parts);
  const [first, ...others] = parts.toSorted(
    (one, other) => one.part.number - other.part.number,
  );
  const combined = structuredClone(first.report);
  for (const { report } of others) {
    const files = renumberTests(report, combined.testFiles ?? {});
    for (const [file, { source, mutants }] of Object.entries(files)) {
      if (combined.files[file]?.source !== source) {
        throw new Error(`The parts tested different versions of ${file}.`);
      }
      combined.files[file].mutants.push(...mutants);
    }
  }
  return combined;
}
