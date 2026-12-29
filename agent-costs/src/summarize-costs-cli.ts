import { writeFileSync } from "node:fs";
import {
  DAYS_COVERED,
  describeAsBadge,
  readPostedCost,
} from "./cost-summary.ts";
import { listCommentsOfMerged } from "./github.ts";

const MILLISECONDS_PER_DAY = 24 * 60 * 60_000;

const badgeFile = process.argv[2];
if (!badgeFile) throw new Error("Usage: summarize-costs-cli.ts <badge-file>");
const since = new Date(Date.now() - DAYS_COVERED * MILLISECONDS_PER_DAY);
const costs = listCommentsOfMerged(since)
  .map(readPostedCost)
  .filter((cost) => cost !== undefined);
const badge = describeAsBadge(costs);
writeFileSync(badgeFile, `${JSON.stringify(badge)}\n`);
console.log(`${badge.label}: ${badge.message}`);
