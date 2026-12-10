import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { findDomains } from "../src/domain-packages.ts";
import { lookUpTerm } from "../src/look-up-term.ts";
import {
  createRepo,
  dependingOn,
  domainFiles,
  GAMEPLAY_GLOSSARY,
  installed,
  writeFiles,
} from "./sample-repo.ts";

const CONSUMED = "@org/go-game-domain";

test("answers come from the installed version and follow an upgrade", (context) => {
  const repo = createRepo(context, {
    ...dependingOn(CONSUMED),
    ...installed(CONSUMED, domainFiles()),
  });
  assert.match(lookUpTerm(repo, "komi"), /go-game 0\.1\.0/);

  const upgraded = domainFiles(undefined, { version: "0.2.0" });
  writeFiles(repo, installed(CONSUMED, upgraded));
  assert.match(lookUpTerm(repo, "komi"), /go-game 0\.2\.0/);
});

test("development dependencies count as direct dependencies", (context) => {
  const repo = createRepo(context, {
    "package.json": JSON.stringify({ devDependencies: { [CONSUMED]: "*" } }),
    ...installed(CONSUMED, domainFiles()),
  });
  assert.equal(findDomains(repo).domains.length, 1);
});

test("a term defined by two domains is answered from both", (context) => {
  const chess = domainFiles(
    { play: "# Play\n\n**Move**:\nMoving one piece.\n" },
    { name: "chess" },
  );
  const repo = createRepo(context, {
    ...dependingOn(CONSUMED, "@org/chess-domain"),
    ...installed(CONSUMED, domainFiles()),
    ...installed("@org/chess-domain", chess),
  });
  const answer = lookUpTerm(repo, "move");
  assert.match(answer, /Gameplay context, go-game 0\.1\.0\)\nA player's turn/);
  assert.match(answer, /Play context, chess 0\.1\.0\)\nMoving one piece/);
});

test("a domain that is not a direct dependency is ignored", (context) => {
  const repo = createRepo(context, {
    ...dependingOn(),
    ...installed(CONSUMED, domainFiles()),
  });
  assert.deepEqual(findDomains(repo).domains, []);
});

test("the domain repo reads its own unpublished terms", (context) => {
  const repo = createRepo(context, domainFiles());
  assert.match(lookUpTerm(repo, "seki"), /undefined/);

  writeFiles(repo, {
    "contexts/gameplay/GLOSSARY.md": `${GAMEPLAY_GLOSSARY}\n**Seki**:\nMutual life.\n`,
  });
  assert.match(
    lookUpTerm(repo, "seki"),
    /0\.1\.0, working files\)\nMutual life/,
  );
});

test("a repo without a domain package is told so", (context) => {
  const withPackage = createRepo(context, dependingOn());
  const withoutPackage = createRepo(context, {});
  for (const repo of [withPackage, withoutPackage]) {
    assert.match(lookUpTerm(repo, "komi"), /No domain package found/);
  }
});

test("missing dependencies are named", (context) => {
  const repo = createRepo(context, dependingOn(CONSUMED));
  const answer = lookUpTerm(repo, "komi");
  assert.match(answer, /Missing packages: @org\/go-game-domain\. Install/);
});

test("an unsupported layout names the package and the supported versions", (context) => {
  const repo = createRepo(context, {
    ...dependingOn(CONSUMED),
    ...installed(CONSUMED, domainFiles(undefined, { layoutVersion: 9 })),
  });
  const answer = lookUpTerm(repo, "komi");
  assert.match(
    answer,
    /@org\/go-game-domain.*version 9.*supported versions: 1/,
  );
});

test("one unusable domain does not hide another", (context) => {
  const repo = createRepo(context, {
    ...dependingOn(CONSUMED, "@org/broken-domain"),
    ...installed(CONSUMED, domainFiles()),
    ...installed("@org/broken-domain", {
      "package.json": "{}",
      "domain.json": "not JSON",
    }),
  });
  const answer = lookUpTerm(repo, "komi");
  assert.match(answer, /added to White's score/);
  assert.match(answer, /@org\/broken-domain could not be used/);
});

test("an unreadable package.json is reported by path", (context) => {
  const repo = createRepo(context, { "package.json": "not JSON" });
  assert.throws(
    () => findDomains(repo),
    new RegExp(join(repo, "package.json")),
  );
});
