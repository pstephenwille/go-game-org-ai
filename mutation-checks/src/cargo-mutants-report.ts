import type { Survivor } from "./survivor.ts";

export interface CargoMutant {
  name: string;
  file: string;
  span: { start: { line: number } };
}

interface Report {
  outcomes: {
    summary: string;
    scenario: "Baseline" | { Mutant: CargoMutant };
  }[];
}

const POSITION_IN_NAME = /^.+?:\d+:\d+: /;

export function describeMutant(
  { name, file, span }: CargoMutant,
  source: string,
): Survivor {
  const lineNumber = span.start.line;
  return {
    file,
    lineNumber,
    line: source.split("\n")[lineNumber - 1].trim(),
    mutation: name.replace(POSITION_IN_NAME, ""),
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
