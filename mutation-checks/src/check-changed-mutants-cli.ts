import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import {
  findRustSurvivors,
  listMutantsIn,
  writeDiff,
} from "./cargo-mutants.ts";
import { findCommandSurvivors } from "./command-mutants.ts";
import { findUnexplained } from "./exceptions.ts";
import { readSettings, SETTINGS_FILE } from "./settings.ts";
import { findSkipMarkers } from "./skip-markers.ts";

const RUST_SOURCES = "src/**/*.rs";

function git(...gitArguments: string[]): string {
  return execFileSync("git", gitArguments, { encoding: "utf8" });
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const baseBranch = process.argv[2] ?? "origin/main";
const { exceptions, testedByCommand } = readSettings(
  existsSync(SETTINGS_FILE) ? readFileSync(SETTINGS_FILE, "utf8") : "{}",
);

const sources = Object.fromEntries(
  git("ls-files", "--", `:(glob)${RUST_SOURCES}`)
    .split("\n")
    .filter((file) => existsSync(file))
    .map((file) => [file, readFileSync(file, "utf8")]),
);
const skipMarkers = findSkipMarkers(sources);
if (skipMarkers.length > 0) {
  fail(
    `Remove mutants::skip from ${skipMarkers.join(", ")}. If a mutant makes no difference, add an exception with a reason to ${SETTINGS_FILE}.`,
  );
}

const diff = git(
  "diff",
  "--no-ext-diff",
  "--merge-base",
  baseBranch,
  "--",
  `:(glob)${RUST_SOURCES}`,
);
if (diff === "") {
  console.log(`No Rust source changed since ${baseBranch}.`);
  process.exit(0);
}

const diffFile = writeDiff(diff);
const filesTestedByCommand = testedByCommand?.files ?? [];
const survivors = [
  ...findRustSurvivors(diffFile, filesTestedByCommand),
  ...findCommandSurvivors(
    process.cwd(),
    listMutantsIn(diffFile, filesTestedByCommand),
    testedByCommand?.command ?? "",
  ),
];
const unexplained = findUnexplained(survivors, exceptions);
const explainedCount = survivors.length - unexplained.length;
if (explainedCount > 0) {
  console.log(`Survivors allowed by an exception: ${explainedCount}.`);
}
if (unexplained.length > 0) {
  const list = unexplained.map(
    ({ file, lineNumber, line, mutation }) =>
      `- ${file}:${lineNumber}: ${mutation}\n    ${line}`,
  );
  fail(
    `No test fails when these changes are made to the lines this branch changed:\n${list.join("\n")}\n\nAdd a test that fails for each one. Take what it expects from the spec or glossary, not from what the code does now. If a change makes no difference to what the code does, add an exception to ${SETTINGS_FILE}, with its file, line, mutation and reason.`,
  );
}
console.log("The tests catch every mutant of the lines this branch changed.");
