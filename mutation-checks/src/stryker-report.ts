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
  mutatorName?: string;
  replacement?: string;
  location: SourceSpan;
  coveredBy?: string[];
  killedBy?: string[];
}

export type TestFiles = Record<
  string,
  {
    source?: string;
    tests: {
      id: string;
      name: string;
      location?: { start: { line: number } };
    }[];
  }
>;

export interface StrykerReport {
  files: Record<string, { source: string; mutants: StrykerMutant[] }>;
  testFiles?: TestFiles;
}

export interface TestedMutants extends TestedCode {
  triedCount: number;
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

export interface ScoredMutants {
  testedCode: TestedCode;
  unclear: Survivor[];
}

/** More than this means that the browser or the tests are broken, not one unreliable test. */
const LARGEST_UNCLEAR_SHARE = 0.05;
const UNCLEAR = "RuntimeError";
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

function listSurvivorsOf(mutants: TestedMutant[]): Survivor[] {
  return mutants
    .filter(({ status }) => NOT_CAUGHT.includes(status))
    .map(({ survivor }) => survivor);
}

/** A browser test now and then fails for a reason of its own, which must not cost the whole score. */
export function readScoredMutants(
  report: StrykerReport,
  changedLines: ChangedLinesByRepoPath,
): ScoredMutants {
  const mutants = listTestedMutants(report, changedLines);
  const unclear = mutants.filter(({ status }) => status === UNCLEAR);
  if (unclear.length > LARGEST_UNCLEAR_SHARE * mutants.length) {
    requireConclusiveResults(mutants);
  }
  const clear = mutants.filter(({ status }) => status !== UNCLEAR);
  requireConclusiveResults(clear);
  return {
    testedCode: {
      mutantCount: clear.length,
      survivors: listSurvivorsOf(clear),
    },
    unclear: unclear.map(({ survivor }) => survivor),
  };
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
    survivors: listSurvivorsOf(tried),
  };
}
