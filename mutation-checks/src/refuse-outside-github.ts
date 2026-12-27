import { fail } from "./fail.ts";

export function refuseOutsideGitHub(): void {
  if (process.env.GITHUB_ACTIONS === "true") return;
  fail(
    "This repo's mutation check runs only on GitHub, because it breaks the source files in place. Push the branch and open a pull request to run it.",
  );
}
