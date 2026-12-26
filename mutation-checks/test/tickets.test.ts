import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findTicketProblems } from "../src/tickets.ts";

const ticket = {
  url: "https://github.com/org/shop/issues/210",
  places: ["src/undo.rs:1"],
};

describe("The ticket of unfinished work", () => {
  test("must be open", async () => {
    assert.deepEqual(
      await findTicketProblems([ticket], async () => "open"),
      [],
    );
  });

  test("can't be closed, because then the work is finished and its mark or skip should be gone", async () => {
    assert.deepEqual(await findTicketProblems([ticket], async () => "closed"), [
      `${ticket.url} is closed, but src/undo.rs:1 still names it.`,
    ]);
  });

  test("must exist", async () => {
    assert.deepEqual(
      await findTicketProblems([ticket], async () => "missing"),
      [`${ticket.url} doesn't exist, but src/undo.rs:1 names it.`],
    );
  });
});
