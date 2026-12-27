import { writeFileSync } from "node:fs";
import { describeScore } from "./describe-result.ts";
import {
  describeAsBadge,
  findCountedSurvivors,
  scoreMutants,
} from "./mutation-score.ts";
import type { Settings } from "./settings.ts";
import type { TestedCode } from "./survivor.ts";

export function writeScore(
  testedCode: TestedCode,
  settings: Settings,
  scoreFile: string,
): void {
  const score = scoreMutants(testedCode, settings);
  console.log(
    describeScore(score, findCountedSurvivors(testedCode.survivors, settings)),
  );
  writeFileSync(scoreFile, `${JSON.stringify(describeAsBadge(score))}\n`);
}
