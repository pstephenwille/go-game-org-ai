import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { findBreakingChanges } from "./breaking-changes.ts";
import { findTermsRemovedTooEarly } from "./formal-model-changes.ts";
import { formatProblem } from "./problem.ts";
import { fetchLatestPublished } from "./published-package.ts";
import { signalsBreakingChange } from "./version-signal.ts";

const domainDirectory = resolve(process.argv[2] ?? ".");
const { name, version } = JSON.parse(
  readFileSync(join(domainDirectory, "package.json"), "utf8"),
);
const published = fetchLatestPublished(name, domainDirectory);

if (!published) {
  console.log(
    `${name} has no published version, so there is nothing to compare.`,
  );
  process.exit(0);
}

const termsRemovedTooEarly = findTermsRemovedTooEarly(
  published.directory,
  domainDirectory,
);
if (termsRemovedTooEarly.length > 0) {
  console.error(termsRemovedTooEarly.map(formatProblem).join("\n"));
  process.exit(1);
}

const problems = await findBreakingChanges(
  published.directory,
  domainDirectory,
);

if (problems.length === 0) {
  console.log(`No breaking changes since ${published.version}.`);
  process.exit(0);
}

console.log(problems.map(formatProblem).join("\n"));

if (!signalsBreakingChange(published.version, version)) {
  console.error(
    `Breaking changes since ${published.version}, but version ${version} does not signal them. Raise the ${published.version.startsWith("0.") ? "minor" : "major"} version.`,
  );
  process.exit(1);
}
console.log(`Breaking changes are signaled by version ${version}.`);
