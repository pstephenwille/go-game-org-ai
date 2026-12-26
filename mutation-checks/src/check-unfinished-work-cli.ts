import { readSourceFiles } from "./source-files.ts";
import { RUST_FILES, SCRIPT_FILES } from "./source-patterns.ts";
import { findTicketProblems, readTicketState } from "./tickets.ts";
import {
  findSkippedTestsWithoutTicket,
  findTickets,
} from "./unfinished-work.ts";

/** Closing a ticket must not stop a release or an upgrade that has nothing to do with it. */
const EVENTS_THAT_IGNORE_CLOSED_TICKETS = ["push", "workflow_dispatch"];

const sources = readSourceFiles(RUST_FILES, ...SCRIPT_FILES);
const problems = findSkippedTestsWithoutTicket(sources).map(
  (place) =>
    `${place} skips a test without a ticket. Put the full URL of its open issue in a block comment directly above it.`,
);
const checksTickets = !EVENTS_THAT_IGNORE_CLOSED_TICKETS.includes(
  process.env.GITHUB_EVENT_NAME ?? "",
);
if (checksTickets) {
  problems.push(
    ...(await findTicketProblems(findTickets(sources), readTicketState)),
  );
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log("All skipped tests and unfinished code have a ticket.");
}
