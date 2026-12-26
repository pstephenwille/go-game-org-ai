import { diffWithBase } from "./branch-diff.ts";
import { matchFile, matchPattern } from "./git.ts";

export type ChangedLinesByRepoPath = Record<string, number[]>;

interface ChangedFile {
  file: string;
  nameBeforeRename?: string;
}

const FILE_STATUS = /(?:R\d+\0([^\0]+)|[A-Z])\0([^\0]+)\0/g;
const HUNK_HEADER = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm;

/** Reads a diff of one file that was made without context lines. */
export function readChangedLines(diff: string): number[] {
  return [...diff.matchAll(HUNK_HEADER)].flatMap(
    ([, firstLine, lineCount = "1"]) =>
      Array.from(
        Array(Number(lineCount)).keys(),
        (offset) => Number(firstLine) + offset,
      ),
  );
}

function listChangedFiles(
  baseBranch: string,
  patterns: string[],
): ChangedFile[] {
  const statuses = diffWithBase({
    baseBranch,
    pathspecs: patterns.map(matchPattern),
    format: ["--name-status", "--diff-filter=d", "-z"],
  });
  return [...statuses.matchAll(FILE_STATUS)].map(
    ([, nameBeforeRename, file]) => ({ file, nameBeforeRename }),
  );
}

/** Git recognizes a rename only when it compares the old name too. */
function findChangedLinesOfFile(
  baseBranch: string,
  { file, nameBeforeRename }: ChangedFile,
): number[] {
  const names = nameBeforeRename ? [nameBeforeRename, file] : [file];
  return readChangedLines(
    diffWithBase({
      baseBranch,
      pathspecs: names.map(matchFile),
      format: ["--unified=0"],
    }),
  );
}

export function findChangedLines(
  baseBranch: string,
  patterns: string[],
): ChangedLinesByRepoPath {
  return Object.fromEntries(
    listChangedFiles(baseBranch, patterns).map((changedFile) => [
      changedFile.file,
      findChangedLinesOfFile(baseBranch, changedFile),
    ]),
  );
}
