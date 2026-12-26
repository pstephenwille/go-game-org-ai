import type { ChangedLinesByRepoPath } from "./changed-lines.ts";
import { removeIndentation } from "./indentation.ts";
import { containsAnyLine, type LineRange } from "./line-range.ts";
import type { Survivor } from "./survivor.ts";
import { findUnfinishedFunctions } from "./unfinished-functions.ts";

interface Position {
  line: number;
  column: number;
}

export interface StrykerMutant {
  status: string;
  statusReason?: string;
  replacement?: string;
  location: { start: Position; end: Position };
}

export interface StrykerReport {
  files: Record<string, { source: string; mutants: StrykerMutant[] }>;
}

export interface TestedMutants {
  mutantCount: number;
  survivors: Survivor[];
}

interface TestedMutant {
  status: string;
  statusReason?: string;
  survivor: Survivor;
}

const IGNORED = "Ignored";
const CAUGHT = "Killed";
/** A mutant that takes too long may only have met a slow database, so it doesn't count as caught. */
const NOT_CAUGHT = ["Survived", "NoCoverage", "Timeout"];

function readOriginal(
  source: string,
  { start, end }: StrykerMutant["location"],
): string {
  const firstLine = source.split("\n")[start.line - 1];
  return start.line === end.line
    ? firstLine.slice(start.column - 1, end.column - 1)
    : `${firstLine.slice(start.column - 1).trimEnd()}…`;
}

function readLines({ location }: StrykerMutant): LineRange {
  return { firstLine: location.start.line, lastLine: location.end.line };
}

function describeMutant(
  file: string,
  source: string,
  mutant: StrykerMutant,
  unfinishedFunctions: LineRange[],
): Survivor {
  const { location, replacement = "", status } = mutant;
  const { firstLine, lastLine } = readLines(mutant);
  return {
    file,
    lineNumber: firstLine,
    line: removeIndentation(
      source
        .split("\n")
        .slice(firstLine - 1, lastLine)
        .join("\n"),
    ),
    mutation: `replace ${readOriginal(source, location)} with ${replacement.replace(/\s+/g, " ")}`,
    isUnfinished: unfinishedFunctions.some(
      (unfinished) =>
        unfinished.firstLine <= firstLine && lastLine <= unfinished.lastLine,
    ),
    testsRanOutOfTime: status === "Timeout",
  };
}

/** The reason for ignoring a mutant proves nothing, because a comment in the code can give the same one. */
function isRightlyIgnored(
  mutant: StrykerMutant,
  changedLines: number[],
): boolean {
  return (
    mutant.status === IGNORED &&
    !containsAnyLine(readLines(mutant), changedLines)
  );
}

function listTestedMutants(
  { files }: StrykerReport,
  changedLines: ChangedLinesByRepoPath,
): TestedMutant[] {
  return Object.entries(files).flatMap(([file, { source, mutants }]) => {
    const unfinishedFunctions = findUnfinishedFunctions(file, source);
    return mutants
      .filter((mutant) => !isRightlyIgnored(mutant, changedLines[file]))
      .map((mutant) => ({
        status: mutant.status,
        statusReason: mutant.statusReason,
        survivor: describeMutant(file, source, mutant, unfinishedFunctions),
      }));
  });
}

function requireConclusiveResults(mutants: TestedMutant[]): void {
  const unproven = mutants.filter(
    ({ status }) => status !== CAUGHT && !NOT_CAUGHT.includes(status),
  );
  if (unproven.length === 0) return;
  const list = unproven.map(
    ({ survivor, status, statusReason }) =>
      `- ${survivor.file}:${survivor.lineNumber}: ${survivor.mutation}\n    ${status}: ${statusReason?.split("\n")[0]}`,
  );
  throw new Error(
    `Stryker could not tell whether the tests catch these mutants:\n${list.join("\n")}`,
  );
}

export function readTestedMutants(
  report: StrykerReport,
  changedLines: ChangedLinesByRepoPath,
): TestedMutants {
  const mutants = listTestedMutants(report, changedLines);
  requireConclusiveResults(mutants);
  return {
    mutantCount: mutants.length,
    survivors: mutants
      .filter(({ status }) => NOT_CAUGHT.includes(status))
      .map(({ survivor }) => survivor),
  };
}
