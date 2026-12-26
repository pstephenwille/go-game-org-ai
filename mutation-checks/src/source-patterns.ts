export const RUST_FILES = "**/*.rs";

export const SCRIPT_FILES = [
  "**/*.ts",
  "**/*.tsx",
  "**/*.mts",
  "**/*.cts",
  "**/*.js",
  "**/*.jsx",
  "**/*.mjs",
  "**/*.cjs",
];

export const PAGES_WITH_SCRIPTS = [
  "**/*.html",
  "**/*.htm",
  "**/*.vue",
  "**/*.svelte",
];

export function inSourceFolder(pattern: string): string {
  return `src/${pattern}`;
}
