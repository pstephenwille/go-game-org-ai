import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CargoMutant,
  describeMutant,
  readSurvivors,
} from "./cargo-mutants-report.ts";
import type { Mutant, Survivor } from "./survivor.ts";

const ALL_CAUGHT = 0;
const SOME_SURVIVED = 2;
const SOME_TIMED_OUT = 3;
const FINISHED_RUNS = [ALL_CAUGHT, SOME_SURVIVED, SOME_TIMED_OUT];
const MOST_JOBS = 4;
const LARGEST_OUTPUT_IN_BYTES = 100 * 1024 * 1024;

const readSource = (file: string) => readFileSync(file, "utf8");

function runTool(command: string, commandArguments: string[], input?: string) {
  const { error, status, stdout } = spawnSync(command, commandArguments, {
    encoding: "utf8",
    input,
    maxBuffer: LARGEST_OUTPUT_IN_BYTES,
    stdio: ["pipe", "pipe", "inherit"],
  });
  if (error) throw error;
  return { status, stdout };
}

/** The repo's own cargo-mutants settings are ignored, because they could hide mutants without a reason. */
function selectMutants(diffFile: string): string[] {
  return ["mutants", "--no-config", "--colors=never", "--in-diff", diffFile];
}

export function findRustSurvivors(
  diffFile: string,
  filesTestedByCommand: string[],
): Survivor[] {
  const reportDirectory = mkdtempSync(join(tmpdir(), "mutants-report-"));
  const jobs = Math.min(
    MOST_JOBS,
    Math.max(1, Math.floor(availableParallelism() / 2)),
  );
  const { status, stdout } = runTool("cargo", [
    ...selectMutants(diffFile),
    ...filesTestedByCommand.flatMap((file) => ["--exclude", file]),
    "--gitignore=false",
    `--jobs=${jobs}`,
    `--output=${reportDirectory}`,
    "--",
    "--locked",
  ]);
  process.stdout.write(stdout);
  if (status === null || !FINISHED_RUNS.includes(status)) {
    throw new Error(`cargo mutants could not finish, with status ${status}.`);
  }
  const report = join(reportDirectory, "mutants.out/outcomes.json");
  return existsSync(report)
    ? readSurvivors(readSource(report), readSource)
    : [];
}

function applyDiff(file: string, diff: string): string {
  const { status, stdout } = runTool(
    "patch",
    ["--silent", "--output=-", file],
    diff,
  );
  if (status !== 0) throw new Error(`Could not make a mutant of ${file}.`);
  return stdout;
}

export function listMutantsIn(diffFile: string, files: string[]): Mutant[] {
  if (files.length === 0) return [];
  const { status, stdout } = runTool("cargo", [
    ...selectMutants(diffFile),
    ...files.flatMap((file) => ["--file", file]),
    "--list",
    "--json",
    "--diff",
  ]);
  if (status !== 0) {
    throw new Error(`cargo mutants could not list mutants, status ${status}.`);
  }
  if (stdout.trim() === "") return [];
  const mutants: (CargoMutant & { diff: string })[] = JSON.parse(stdout);
  return mutants.map((mutant) => ({
    ...describeMutant(mutant, readSource(mutant.file)),
    mutatedSource: applyDiff(mutant.file, mutant.diff),
  }));
}

export function writeDiff(diff: string): string {
  const diffFile = join(mkdtempSync(join(tmpdir(), "diff-")), "changes.diff");
  writeFileSync(diffFile, diff);
  return diffFile;
}
