import { availableParallelism } from "node:os";

const MOST_JOBS = 4;

export function countJobs(): number {
  return Math.min(
    MOST_JOBS,
    Math.max(1, Math.floor(availableParallelism() / 2)),
  );
}
