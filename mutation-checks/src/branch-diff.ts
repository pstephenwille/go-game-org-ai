import { git } from "./git.ts";

/** A repo's git attributes and a developer's git settings could otherwise hide changed lines from the check. */
const SHOW_EVERY_CHANGED_LINE = [
  "--text",
  "--no-textconv",
  "--no-ext-diff",
  "--no-color",
  "--find-renames",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

interface DiffRequest {
  baseBranch: string;
  pathspecs: string[];
  format?: string[];
}

export function diffWithBase({
  baseBranch,
  pathspecs,
  format = [],
}: DiffRequest): string {
  return git(
    "diff",
    ...SHOW_EVERY_CHANGED_LINE,
    ...format,
    "--merge-base",
    baseBranch,
    "--",
    ...pathspecs,
  );
}
