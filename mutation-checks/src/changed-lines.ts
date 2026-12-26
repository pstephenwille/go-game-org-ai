import { git } from "./git.ts";

const HUNK_HEADER = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm;

/** Reads a diff of one file that was made without context lines. */
export function readChangedLines(diff: string): number[] {
  return [...diff.matchAll(HUNK_HEADER)].flatMap(
    ([, firstLine, lineCount = "1"]) =>
      Array.from(
        { length: Number(lineCount) },
        (_, offset) => Number(firstLine) + offset,
      ),
  );
}

export function findChangedLines(
  baseBranch: string,
  pattern: string,
): Record<string, number[]> {
  const compare = ["diff", "--no-ext-diff", "--merge-base", baseBranch];
  const changedFiles = git(
    ...compare,
    "--name-only",
    "--diff-filter=d",
    "-z",
    "--",
    `:(glob)${pattern}`,
  )
    .split("\0")
    .filter((file) => file !== "");
  return Object.fromEntries(
    changedFiles.map((file) => [
      file,
      readChangedLines(
        git(...compare, "--unified=0", "--", `:(literal)${file}`),
      ),
    ]),
  );
}
