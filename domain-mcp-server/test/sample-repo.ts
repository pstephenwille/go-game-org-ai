import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";

export const GAMEPLAY_GLOSSARY = `# Gameplay

## Rules

**Komi**:
The points added to White's score at Game End.
_Avoid_: Compensation, handicap (a different thing)

**Game Record**:
The ordered list of the game's moves.
_Avoid_: Move log, kifu

## Moves

**Move**:
A player's turn.
_Avoid_: Play, action, turn
`;

export const PLAYERS_GLOSSARY = `# Players

**Player**:
A person with an account.
_Avoid_: User (the identity service's term), member

**Invite**:
A link one Player sends to another.
_Avoid_: Invitation, record

**Scorekeeper**:
A person who keeps the score.
`;

export type Files = Record<string, string>;

export function domainFiles(
  glossaries: Files = {
    gameplay: GAMEPLAY_GLOSSARY,
    players: PLAYERS_GLOSSARY,
  },
  { name = "go-game", version = "0.1.0", layoutVersion = 1 } = {},
): Files {
  const contexts = Object.keys(glossaries).map((context) => ({
    name: context,
    subdomain: "core",
  }));
  const files: Files = {
    "package.json": JSON.stringify({ name: `@org/${name}-domain`, version }),
    "domain.json": JSON.stringify({ name, layoutVersion, contexts }),
  };
  for (const [context, glossary] of Object.entries(glossaries)) {
    files[`contexts/${context}/GLOSSARY.md`] = glossary;
  }
  return files;
}

export function installed(packageName: string, files: Files): Files {
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [
      `node_modules/${packageName}/${path}`,
      content,
    ]),
  );
}

export function dependingOn(...packageNames: string[]): Files {
  const dependencies = Object.fromEntries(
    packageNames.map((packageName) => [packageName, "*"]),
  );
  return { "package.json": JSON.stringify({ dependencies }) };
}

export function writeFiles(directory: string, files: Files) {
  for (const [path, content] of Object.entries(files)) {
    const target = join(directory, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

export function createRepo(context: TestContext, files: Files): string {
  const directory = mkdtempSync(join(tmpdir(), "domain-lookup-"));
  context.after(() => rmSync(directory, { recursive: true }));
  writeFiles(directory, files);
  return directory;
}

export function createConsumer(context: TestContext): string {
  return createRepo(context, {
    ...dependingOn("@org/go-game-domain"),
    ...installed("@org/go-game-domain", domainFiles()),
  });
}
