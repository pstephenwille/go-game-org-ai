import assert from "node:assert/strict";
import { test } from "node:test";
import { checkWording } from "../src/check-wording.ts";
import { createConsumer } from "./sample-repo.ts";

const NOTHING_FOUND = /^No avoided words found.*go-game 0\.1\.0/;

test("avoided words in a sentence are reported with their terms", (context) => {
  const report = checkWording(
    createConsumer(context),
    "Send an invitation to the user",
  );
  assert.match(
    report,
    /"invitation": use Invite \(Players context, go-game 0\.1\.0\)/,
  );
  assert.match(report, /"user": use Player/);
});

test("avoided words inside names are reported", (context) => {
  const repo = createConsumer(context);
  for (const name of [
    "sendInvitation",
    "send-invitation",
    "SEND_INVITATIONS",
  ]) {
    assert.match(checkWording(repo, name), /"invitation": use Invite/);
  }
});

test("avoided phrases are reported", (context) => {
  const report = checkWording(createConsumer(context), "the moveLog table");
  assert.match(report, /"move log": use Game Record/);
});

test("part of a longer word is not reported", (context) => {
  assert.match(checkWording(createConsumer(context), "display"), NOTHING_FOUND);
});

test("words separated by punctuation are not a phrase", (context) => {
  const report = checkWording(createConsumer(context), "Make a move. Log it.");
  assert.match(report, NOTHING_FOUND);
});

test("part of a defined term is not reported", (context) => {
  const repo = createConsumer(context);
  assert.match(checkWording(repo, "the game record"), NOTHING_FOUND);
  assert.match(checkWording(repo, "the record"), /"record": use Invite/);
});

test("a text without avoided words says so", (context) => {
  const report = checkWording(
    createConsumer(context),
    "The Player makes a Move",
  );
  assert.match(report, NOTHING_FOUND);
});

test("everyday words are reported as candidates", (context) => {
  const report = checkWording(
    createConsumer(context),
    "the next action in the build",
  );
  assert.match(report, /Candidates to judge in context.*may be fine/);
  assert.match(report, /"action": use Move/);
});

test("a qualified word includes the glossary's note", (context) => {
  const report = checkWording(createConsumer(context), "Set the handicap");
  assert.match(report, /"handicap": use Komi .*notes: a different thing/);
});

test("a repeated word is reported once", (context) => {
  const report = checkWording(createConsumer(context), "user. users. User");
  assert.equal(report.match(/"user"/g)?.length, 1);
});
