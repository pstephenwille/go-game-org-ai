import type { Survivor } from "./survivor.ts";
import { isMarkedUnfinished } from "./unfinished-work.ts";

export interface CargoMutant {
  name: string;
  file: string;
  span: { start: { line: number } };
  function: { span: { start: { line: number }; end: { line: number } } } | null;
}

interface Report {
  outcomes: {
    summary: string;
    scenario: "Baseline" | { Mutant: CargoMutant };
  }[];
}

const POSITION_IN_NAME = /^.+?:\d+:\d+: /;

function isInUnfinishedFunction(mutant: CargoMutant, source: string): boolean {
  if (!mutant.function) return false;
  const { start, end } = mutant.function.span;
  return isMarkedUnfinished(
    source
      .split("\n")
      .slice(start.line - 1, end.line)
      .join("\n"),
  );
}

export function describeMutant(mutant: CargoMutant, source: string): Survivor {
  const lineNumber = mutant.span.start.line;
  return {
    file: mutant.file,
    lineNumber,
    line: source.split("\n")[lineNumber - 1].trim(),
    mutation: mutant.name.replace(POSITION_IN_NAME, ""),
    isUnfinished: isInUnfinishedFunction(mutant, source),
  };
}

export function readSurvivors(
  reportJson: string,
  readSource: (file: string) => string,
): Survivor[] {
  const { outcomes }: Report = JSON.parse(reportJson);
  return outcomes.flatMap(({ summary, scenario }) =>
    summary === "MissedMutant" && scenario !== "Baseline"
      ? [describeMutant(scenario.Mutant, readSource(scenario.Mutant.file))]
      : [],
  );
}
