import type { ChangedFile, RepairChanges, Upgrade } from "./repo.ts";

const PROTECTED_PATHS = [
  ".github/",
  ".claude/",
  "CLAUDE.md",
  "mutation-testing.json",
];
const UNFINISHED_WORK =
  /#\[ignore\b|\b(?:test|it|describe|suite)(?:\.\w+)*\.(?:skip|todo)\b|\b(?:skip|todo): true\b|\bUnfinished: /;
const TEST_FOLDER = /(^|\/)(tests?|e2e|test-[^/]+|[^/]+-tests)\//;
const TEST_FILE = /\.(test|spec)\.[^/]+$/;

/** An agent's repair is merged with nobody reviewing it, so it may not loosen what checks it. */
export function findBrokenRules(
  upgrades: Upgrade[],
  {
    files,
    addedLines,
    filesCoveredElsewhere,
    packageFileBefore,
    packageFileAfter,
  }: RepairChanges,
): string[] {
  const before = JSON.parse(packageFileBefore);
  const after = JSON.parse(packageFileAfter);
  const versionsAfter = { ...after.dependencies, ...after.devDependencies };

  const movedPackages = upgrades
    .filter(({ name, to }) => versionsAfter[name] !== to)
    .map(({ name, to }) => `It moved \`${name}\` away from ${to}.`);
  const changedScripts =
    JSON.stringify(before.scripts) === JSON.stringify(after.scripts)
      ? []
      : ["It changed the scripts in `package.json` that run the checks."];
  const protectedFiles = files
    .filter(({ path }) =>
      PROTECTED_PATHS.some((protectedPath) => path.startsWith(protectedPath)),
    )
    .map(({ path }) => `It changed \`${path}\`.`);

  const unjudgedFiles = files
    .filter(({ path }) => filesCoveredElsewhere.includes(path))
    .map(
      ({ path }) =>
        `It changed \`${path}\`, which holds text that no check in CI judges.`,
    );

  const unfinishedWork = addedLines
    .filter((line) => UNFINISHED_WORK.test(line))
    .map((line) => `It left work unfinished: \`${line.trim()}\`.`);

  return [
    ...movedPackages,
    ...changedScripts,
    ...protectedFiles,
    ...unjudgedFiles,
    ...unfinishedWork,
  ];
}

export function findChangedTests(files: ChangedFile[]): string[] {
  return files
    .filter(({ status }) => status !== "added")
    .map(({ path }) => path)
    .filter((path) => TEST_FOLDER.test(path) || TEST_FILE.test(path));
}
