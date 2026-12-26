import { execFileSync } from "node:child_process";
import { LARGEST_OUTPUT_IN_BYTES } from "./output-limit.ts";

const KEEP_UNUSUAL_FILE_NAMES = ["-c", "core.quotePath=false"];

export function git(...gitArguments: string[]): string {
  return execFileSync("git", [...KEEP_UNUSUAL_FILE_NAMES, ...gitArguments], {
    encoding: "utf8",
    maxBuffer: LARGEST_OUTPUT_IN_BYTES,
  });
}

export function matchPattern(pattern: string): string {
  return `:(glob)${pattern}`;
}

export function matchFile(file: string): string {
  return `:(literal)${file}`;
}
