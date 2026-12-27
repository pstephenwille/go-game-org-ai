import type { ChangedLinesByRepoPath } from "./changed-lines.ts";
import { removeIndentation } from "./indentation.ts";
import { containsAnyLine, type LineRange } from "./line-range.ts";
import { isSameSpan, type SourceSpan } from "./source-span.ts";
import type { Survivor, TestedCode } from "./survivor.ts";
import { findTextConstants, type TextConstant } from "./text-constants.ts";
import { findUnfinishedFunctions } from "./unfinished-functions.ts";
import { findWhitespaceStrings } from "./whitespace-strings.ts";

export interface StrykerMutant {
  id: string;
  status: string;
  statusReason?: string;
  replacement?: string;
  location: SourceSpan;
}

export interface StrykerReport {
  files: Record<string, { source: string; mutants: StrykerMutant[] }>;
}

export interface TestedMutants extends TestedCode {
  triedCount: number;
  /** Describes each mutant that was left out, because its result says nothing about the tests. */
  unclear: string[];
}

interface ReadingOptions {
  /** Without it, Stryker tried every mutant. */
  triedIds?: string[];
  /** Otherwise an unclear result is an error. */
  leavesOutUnclear?: boolean;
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

/** With more, something is wrong with the tests, and the other mutants may not stand for all. */
const LARGEST_UNCLEAR_SHARE = 0.1;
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

function findEmptiedConstant(
  { location }: StrykerMutant,
  textConstants: TextConstant[],
): string | undefined {
  return textConstants.find((constant) => isSameSpan(constant, location))?.name;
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
  whitespaceStrings: SourceSpan[],
  changedLines: number[],
): boolean {
  return (
    mutant.status === IGNORED &&
    (!containsAnyLine(readLines(mutant), changedLines) ||
      whitespaceStrings.some((span) => isSameSpan(span, mutant.location)))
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
    const whitespaceStrings = findWhitespaceStrings(file, source);
    return mutants
      .filter(
        (mutant) =>
          !isRightlyIgnored(mutant, whitespaceStrings, changedLines[file]),
      )
      .map((mutant) => ({
        id: mutant.id,
        status: mutant.status,
        statusReason: mutant.statusReason,
        survivor: describeMutant(file, source, mutant, specialCode),
      }));
  });
}

function isClear({ status }: TestedMutant): boolean {
  return status === CAUGHT || NOT_CAUGHT.includes(status);
}

function describeUnclear({
  survivor,
  status,
  statusReason,
}: TestedMutant): string {
  return `- ${survivor.file}:${survivor.lineNumber}: ${survivor.mutation}\n    ${status}: ${statusReason?.split("\n")[0]}`;
}

export function readTestedMutants(
  report: StrykerReport,
  changedLines: ChangedLinesByRepoPath,
  { triedIds, leavesOutUnclear = false }: ReadingOptions = {},
): TestedMutants {
  const mutants = listTestedMutants(report, changedLines);
  const tried = triedIds
    ? mutants.filter(({ id }) => triedIds.includes(id))
    : mutants;
  const clear = tried.filter(isClear);
  const unclear = tried
    .filter((mutant) => !isClear(mutant))
    .map(describeUnclear);
  const mostUnclear = leavesOutUnclear
    ? tried.length * LARGEST_UNCLEAR_SHARE
    : 0;
  if (unclear.length > mostUnclear) {
    throw new Error(
      `Stryker could not tell whether the tests catch these mutants:\n${unclear.join("\n")}`,
    );
  }
  return {
    mutantCount: mutants.length,
    triedCount: clear.length,
    survivors: clear
      .filter(({ status }) => NOT_CAUGHT.includes(status))
      .map(({ survivor }) => survivor),
    unclear,
  };
}
