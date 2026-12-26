import { execFileSync } from "node:child_process";

const LARGEST_OUTPUT_IN_BYTES = 100 * 1024 * 1024;

export function git(...gitArguments: string[]): string {
  return execFileSync("git", gitArguments, {
    encoding: "utf8",
    maxBuffer: LARGEST_OUTPUT_IN_BYTES,
  });
}
