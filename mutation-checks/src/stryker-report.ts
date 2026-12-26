import type { ChangedLinesByRepoPath } from "./changed-lines.ts";
import { removeIndentation } from "./indentation.ts";
import { containsAnyLine, type LineRange } from "./line-range.ts";
import { removesOnlySpaces } from "./space-between-elements.ts";
import type { Survivor } from "./survivor.ts";
import {
  findTextConstants,
  type Position,
  type TextConstant,
} from "./text-constants.ts";
import { findUnfinishedFunctions } from "./unfinished-functions.ts";

export interface StrykerMutant {
  id: string;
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
  triedCount: number;
  survivors: Survivor[];
}

interface SpecialCode {
  unfinishedFunctions: LineRange[];
  textConstants: TextConstant[];
}

interface TestedMutant {
  id: string;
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

function isSamePosition(first: Position, second: Position): boolean {
  return first.line === second.line && first.column === second.column;
}

function findEmptiedConstant(
  { location }: StrykerMutant,
  textConstants: TextConstant[],
): string | undefined {
  return textConstants.find(
    ({ start, end }) =>
      isSamePosition(start, location.start) &&
      isSamePosition(end, location.end),
  )?.name;
}

function describeMutant(
  file: string,
  source: string,
  mutant: StrykerMutant,
  { unfinishedFunctions, textConstants }: SpecialCode,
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
    emptiedConstant: findEmptiedConstant(mutant, textConstants),
  };
}

/** The reason for ignoring a mutant proves nothing, because a comment in the code can give the same one. */
function isRightlyIgnored(
  mutant: StrykerMutant,
  source: string,
  changedLines: number[],
): boolean {
  return (
    mutant.status === IGNORED &&
    (!containsAnyLine(readLines(mutant), changedLines) ||
      removesOnlySpaces(
        readOriginal(source, mutant.location),
        mutant.replacement,
      ))
  );
}

function listTestedMutants(
  { files }: StrykerReport,
  changedLines: ChangedLinesByRepoPath,
): TestedMutant[] {
  return Object.entries(files).flatMap(([file, { source, mutants }]) => {
    const specialCode = {
      unfinishedFunctions: findUnfinishedFunctions(file, source),
      textConstants: findTextConstants(file, source),
    };
    return mutants
      .filter((mutant) => !isRightlyIgnored(mutant, source, changedLines[file]))
      .map((mutant) => ({
        id: mutant.id,
        status: mutant.status,
        statusReason: mutant.statusReason,
        survivor: describeMutant(file, source, mutant, specialCode),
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

/** Without `triedIds`, Stryker tried every mutant. */
export function readTestedMutants(
  report: StrykerReport,
  changedLines: ChangedLinesByRepoPath,
  triedIds?: string[],
): TestedMutants {
  const mutants = listTestedMutants(report, changedLines);
  const tried = triedIds
    ? mutants.filter(({ id }) => triedIds.includes(id))
    : mutants;
  requireConclusiveResults(tried);
  return {
    mutantCount: mutants.length,
    triedCount: tried.length,
    survivors: tried
      .filter(({ status }) => NOT_CAUGHT.includes(status))
      .map(({ survivor }) => survivor),
  };
}
