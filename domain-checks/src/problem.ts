export interface Problem {
  file: string;
  reason: string;
}

export function formatProblem(problem: Problem): string {
  return `${problem.file}: ${problem.reason}`;
}
