import { availableParallelism } from "node:os";

const MOST_JOBS = 4;
const MOST_BROWSER_JOBS = 6;

export function countJobs(): number {
  return Math.min(
    MOST_JOBS,
    Math.max(1, Math.floor(availableParallelism() / 2)),
  );
}

/** Browser tests mostly wait, so each needs little of a processor. */
export function countBrowserJobs(): number {
  return Math.min(MOST_BROWSER_JOBS, availableParallelism());
}
