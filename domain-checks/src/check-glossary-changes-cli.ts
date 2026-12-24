import { appendFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  describeDefinitionsToReview,
  findDefinitionsToReview,
  findGlossariesWithoutNewVersion,
} from "./glossary-changes.ts";
import { fetchLatestPublished } from "./published-package.ts";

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

const report = describeDefinitionsToReview(
  published.version,
  findDefinitionsToReview(published.directory, domainDirectory),
);
console.log(report);

const jobSummary = process.env.GITHUB_STEP_SUMMARY;
if (jobSummary) appendFileSync(jobSummary, `${report}\n`);

const glossariesWithoutNewVersion = findGlossariesWithoutNewVersion(published, {
  version,
  directory: domainDirectory,
});
if (glossariesWithoutNewVersion.length > 0) {
  console.error(
    `${glossariesWithoutNewVersion.join(" and ")} changed since ${published.version}, but version ${version} is not newer, so the change would never be published. Raise the version in package.json.`,
  );
  process.exit(1);
}
