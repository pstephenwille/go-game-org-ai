import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

export function readSourceFiles(...patterns: string[]): Record<string, string> {
  const files = execFileSync(
    "git",
    ["ls-files", "--", ...patterns.map((pattern) => `:(glob)${pattern}`)],
    { encoding: "utf8" },
  );
  return Object.fromEntries(
    files
      .split("\n")
      .filter((file) => existsSync(file))
      .map((file) => [file, readFileSync(file, "utf8")]),
  );
}
