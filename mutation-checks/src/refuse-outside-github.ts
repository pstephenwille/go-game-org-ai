import { fail } from "./fail.ts";

/** A browser repo's files are broken in place, which could touch a developer's uncommitted work. */
export function refuseOutsideGitHub(): void {
  if (process.env.GITHUB_ACTIONS === "true") return;
  fail(
    "This repo's mutation testing runs only on GitHub, because it breaks the files in place. Push the branch and open a pull request to check its changed lines.",
  );
}
