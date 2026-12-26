import { existsSync, readFileSync } from "node:fs";
import { git, matchPattern } from "./git.ts";

export function listFiles(patterns: string[]): string[] {
  return git("ls-files", "-z", "--", ...patterns.map(matchPattern))
    .split("\0")
    .filter((file) => existsSync(file));
}

export function readSourceFiles(...patterns: string[]): Record<string, string> {
  return Object.fromEntries(
    listFiles(patterns).map((file) => [file, readFileSync(file, "utf8")]),
  );
}
