export interface BranchRule {
  type: string;
  parameters?: { required_status_checks?: { context: string }[] };
}

export interface CheckJob {
  name: string;
  conclusion: string;
}

export function findPassedRequiredChecks(
  rules: BranchRule[],
  jobs: CheckJob[],
): string[] {
  const required = new Set(
    rules.flatMap(({ parameters }) =>
      (parameters?.required_status_checks ?? []).map(({ context }) => context),
    ),
  );
  return jobs
    .filter(
      ({ name, conclusion }) => conclusion === "success" && required.has(name),
    )
    .map(({ name }) => name);
}
