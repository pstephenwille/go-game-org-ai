import assert from "node:assert/strict";
import { test } from "node:test";
import { lookUpTerm } from "../src/look-up-term.ts";
import { createConsumer } from "./sample-repo.ts";

test("a defined term gives its definition, avoided words and context", (context) => {
  assert.equal(
    lookUpTerm(createConsumer(context), "komi"),
    "**Komi** (Gameplay context, go-game 0.1.0)\nThe points added to White's score at Game End.\nAvoid: Compensation, handicap (a different thing)",
  );
});

test("a term can be looked up as code writes it", (context) => {
  const repo = createConsumer(context);
  for (const written of ["GameRecord", "game_record", "game records"]) {
    assert.match(lookUpTerm(repo, written), /^\*\*Game Record\*\*/);
  }
});

test("an avoided word leads to the term to use", (context) => {
  const answer = lookUpTerm(createConsumer(context), "invitation");
  assert.match(answer, /"invitation" is avoided\. The term to use is Invite\./);
  assert.match(answer, /A link one Player sends to another/);
});

test("a qualified avoided word includes the glossary's note", (context) => {
  const answer = lookUpTerm(createConsumer(context), "handicap");
  assert.match(answer, /The glossary notes: a different thing/);
});

test("an unknown term lists the defined terms and says to propose it", (context) => {
  const answer = lookUpTerm(createConsumer(context), "joseki");
  assert.match(answer, /"joseki" is undefined in go-game 0\.1\.0/);
  assert.match(answer, /propose it in a pull request to the domain repo/);
  assert.match(
    answer,
    /Defined terms: Game Record, Invite, Komi, Move, Player, Scorekeeper/,
  );
});
