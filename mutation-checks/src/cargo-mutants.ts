import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CargoMutant,
  describeMutant,
  listUnviableMutants,
  readTestedRustMutants,
} from "./cargo-mutants-report.ts";
import { countJobs } from "./job-count.ts";
import { LARGEST_OUTPUT_IN_BYTES } from "./output-limit.ts";
import type { Mutant, TestedCode } from "./survivor.ts";

const ALL_CAUGHT = 0;
const SOME_SURVIVED = 2;
const SOME_TIMED_OUT = 3;
const FINISHED_RUNS = [ALL_CAUGHT, SOME_SURVIVED, SOME_TIMED_OUT];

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

/** Arguments that choose among a crate's mutants. */
export const EVERY_MUTANT: string[] = [];

export function selectChanged(diffFile: string): string[] {
  return ["--in-diff", diffFile];
}

/** The repo's own cargo-mutants settings are ignored, because they could hide mutants without a reason. */
const FIRST_ARGUMENTS = ["mutants", "--no-config", "--colors=never"];

function runMutants(mutantArguments: string[]): string | undefined {
  const reportDirectory = mkdtempSync(join(tmpdir(), "mutants-report-"));
  const { status, stdout } = runTool("cargo", [
    ...FIRST_ARGUMENTS,
    ...mutantArguments,
    "--gitignore=false",
    `--jobs=${countJobs()}`,
    `--output=${reportDirectory}`,
    "--",
    "--locked",
  ]);
  process.stdout.write(stdout);
  if (status === null || !FINISHED_RUNS.includes(status)) {
    throw new Error(`cargo mutants could not finish, with status ${status}.`);
  }
  const report = join(reportDirectory, "mutants.out/outcomes.json");
  return existsSync(report) ? readSource(report) : undefined;
}

export function testRustMutants(
  selection: string[],
  filesTestedByCommand: string[],
): TestedCode {
  const report = runMutants([
    ...selection,
    ...filesTestedByCommand.flatMap((file) => ["--exclude", file]),
  ]);
  return report
    ? readTestedRustMutants(report, readSource)
    : { mutantCount: 0, survivors: [] };
}

/** A mutant that doesn't compile makes any command fail, as if a test had caught it. */
export function listUnviableMutantsIn(files: string[]): string[] {
  const report = runMutants([
    "--check",
    ...files.flatMap((file) => ["--file", file]),
  ]);
  return report ? listUnviableMutants(report) : [];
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

export function listMutantsIn(
  selection: string[],
  files: string[],
): (Mutant & { name: string })[] {
  if (files.length === 0) return [];
  const { status, stdout } = runTool("cargo", [
    ...FIRST_ARGUMENTS,
    ...selection,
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
    name: mutant.name,
    ...describeMutant(mutant, readSource(mutant.file)),
    mutatedSource: applyDiff(mutant.file, mutant.diff),
  }));
}

export function writeDiff(diff: string): string {
  const diffFile = join(mkdtempSync(join(tmpdir(), "diff-")), "changes.diff");
  writeFileSync(diffFile, diff);
  return diffFile;
}
