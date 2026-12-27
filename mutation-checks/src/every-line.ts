import { readFileSync } from "node:fs";
import type { ChangedLinesByRepoPath } from "./changed-lines.ts";
import { listFiles } from "./source-files.ts";
import { SCRIPT_SOURCES } from "./source-patterns.ts";

export function listEveryLine(): ChangedLinesByRepoPath {
  return Object.fromEntries(
    listFiles(SCRIPT_SOURCES).map((file) => [
      file,
      readFileSync(file, "utf8")
        .split("\n")
        .map((_, index) => index + 1),
    ]),
  );
}
