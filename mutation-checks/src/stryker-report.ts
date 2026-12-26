import type { Survivor } from "./survivor.ts";
import {
  findUnfinishedFunctions,
  type LineRange,
} from "./unfinished-functions.ts";

export const NOT_ON_A_CHANGED_LINE = "Not on a changed line";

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

function describeMutant(
  file: string,
  source: string,
  mutant: StrykerMutant,
  unfinishedFunctions: LineRange[],
): Survivor {
  const { location, replacement = "", status } = mutant;
  const lineNumber = location.start.line;
  return {
    file,
    lineNumber,
    line: source.split("\n")[lineNumber - 1].trim(),
    mutation: `replace ${readOriginal(source, location)} with ${replacement.replace(/\s+/g, " ")}`,
    isUnfinished: unfinishedFunctions.some(
      ({ firstLine, lastLine }) =>
        firstLine <= lineNumber && location.end.line <= lastLine,
    ),
    timedOut: status === "Timeout",
  };
}

export function readTestedMutants({ files }: StrykerReport): TestedMutants {
  const testedMutants = Object.entries(files).flatMap(
    ([file, { source, mutants }]) => {
      const unfinishedFunctions = findUnfinishedFunctions(file, source);
      return mutants
        .filter(({ statusReason }) => statusReason !== NOT_ON_A_CHANGED_LINE)
        .map((mutant) => ({
          ...mutant,
          survivor: describeMutant(file, source, mutant, unfinishedFunctions),
        }));
    },
  );

  const unproven = testedMutants.filter(
    ({ status }) => status !== CAUGHT && !NOT_CAUGHT.includes(status),
  );
  if (unproven.length > 0) {
    const list = unproven.map(
      ({ survivor, status, statusReason }) =>
        `- ${survivor.file}:${survivor.lineNumber}: ${survivor.mutation}\n    ${status}: ${statusReason?.split("\n")[0]}`,
    );
    throw new Error(
      `Stryker could not tell whether the tests catch these mutants:\n${list.join("\n")}`,
    );
  }

  return {
    mutantCount: testedMutants.length,
    survivors: testedMutants
      .filter(({ status }) => NOT_CAUGHT.includes(status))
      .map(({ survivor }) => survivor),
  };
}
