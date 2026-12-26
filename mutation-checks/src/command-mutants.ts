import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Mutant, Survivor } from "./survivor.ts";

function succeeds(command: string, directory: string): boolean {
  const { error, status } = spawnSync("bash", ["-c", command], {
    cwd: directory,
    stdio: ["ignore", "ignore", "ignore"],
  });
  if (error) throw error;
  return status === 0;
}

/** Works in a copy, so an interrupted run can't leave a mutant in the repo. */
export function findCommandSurvivors(
  repo: string,
  mutants: Mutant[],
  command: string,
): Survivor[] {
  if (mutants.length === 0) return [];
  const copy = mkdtempSync(join(tmpdir(), "mutants-"));
  try {
    cpSync(repo, copy, { recursive: true, verbatimSymlinks: true });
    if (!succeeds(command, copy)) {
      throw new Error(
        `"${command}" fails before any mutant is made, so it can't show whether the tests catch one.`,
      );
    }
    return mutants.flatMap(({ mutatedSource, ...survivor }) => {
      const mutatedFile = join(copy, survivor.file);
      writeFileSync(mutatedFile, mutatedSource);
      const survived = succeeds(command, copy);
      cpSync(join(repo, survivor.file), mutatedFile);
      return survived ? [survivor] : [];
    });
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
