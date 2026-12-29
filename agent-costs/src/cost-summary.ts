export interface PostedComment {
  author: string;
  body: string;
}

/** What shields.io reads to draw a badge. */
export interface Badge {
  schemaVersion: 1;
  label: string;
  message: string;
}

export const DAYS_COVERED = 30;

/** Anyone can comment on a public pull request, so only these accounts' costs count. */
const COST_AUTHORS = ["pstephenwille", "github-actions"];
const POSTED_TOTAL = /^Agent cost: (?:about |less than )?\$(\d+(?:\.\d+)?)/;
const LOWER_QUARTER = 0.25;
const MIDDLE = 0.5;
const UPPER_QUARTER = 0.75;

/** In dollars, or undefined when the pull request has no figure of its own. */
export function readPostedCost(comments: PostedComment[]): number | undefined {
  const total = comments
    .filter(({ author }) => COST_AUTHORS.includes(author))
    .map(({ body }) => POSTED_TOTAL.exec(body)?.[1])
    .find((dollars) => dollars !== undefined);
  return total === undefined ? undefined : Number(total);
}

function findQuantile(sortedCosts: number[], share: number): number {
  const position = (sortedCosts.length - 1) * share;
  const below = sortedCosts[Math.floor(position)];
  const above = sortedCosts[Math.ceil(position)];
  return below + (above - below) * (position - Math.floor(position));
}

function summarize(costs: number[]): string {
  if (costs.length === 0) return "none recorded";
  const sortedCosts = costs.toSorted((one, other) => one - other);
  const [lower, median, upper] = [LOWER_QUARTER, MIDDLE, UPPER_QUARTER].map(
    (share) => `$${findQuantile(sortedCosts, share).toFixed(2)}`,
  );
  const counted = costs.length === 1 ? "pull request" : "pull requests";
  return `${median}, usually ${lower} to ${upper} (${costs.length} ${counted})`;
}

export function describeAsBadge(costs: number[]): Badge {
  return {
    schemaVersion: 1,
    label: `cost per pull request, last ${DAYS_COVERED} days`,
    message: summarize(costs),
  };
}
