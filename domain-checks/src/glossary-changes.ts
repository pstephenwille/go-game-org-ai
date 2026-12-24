import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gt } from "semver";
import {
  parseGlossary,
  type Term,
} from "../../domain-mcp-server/src/glossary.ts";
import { readManifest } from "./manifest.ts";
import { formatProblem } from "./problem.ts";
import type { PublishedPackage } from "./published-package.ts";

export interface DefinitionsToReview {
  term: string;
  change: "changed" | "removed";
  definitionsToReview: string[];
}

const REGULAR_EXPRESSION_SYNTAX = /[.*+?^${}()|[\]\\]/g;

function glossaryPaths(domainDirectory: string): string[] {
  const manifest = readManifest(domainDirectory);
  if (Array.isArray(manifest)) {
    throw new Error(
      `Cannot read the glossaries in ${domainDirectory}:\n${manifest.map(formatProblem).join("\n")}`,
    );
  }
  return manifest.contexts.map((context) =>
    join("contexts", context.name, "GLOSSARY.md"),
  );
}

function readTerms(domainDirectory: string): Term[] {
  return glossaryPaths(domainDirectory).flatMap(
    (glossary) =>
      parseGlossary(readFileSync(join(domainDirectory, glossary), "utf8"))
        .terms,
  );
}

function pluralOf(name: string): string {
  return name.endsWith("y") ? `${name.slice(0, -1)}ies` : `${name}s`;
}

/**
 * Longer names are matched first, so a definition that says Order Record
 * doesn't count as using Order.
 */
function namesUsedIn(definition: string, names: string[]): Set<string> {
  const spellings = names
    .flatMap((name) => [
      { name, spelling: name },
      { name, spelling: pluralOf(name) },
    ])
    .sort((first, second) => second.spelling.length - first.spelling.length);
  const alternatives = spellings
    .map(({ spelling }) => spelling.replace(REGULAR_EXPRESSION_SYNTAX, "\\$&"))
    .join("|");
  const nameOf = new Map(
    spellings.map(({ name, spelling }) => [spelling, name]),
  );
  const matches = definition.matchAll(
    new RegExp(`\\b(?:${alternatives})\\b`, "g"),
  );
  return new Set(
    Array.from(matches, ([spelling]) => nameOf.get(spelling) ?? spelling),
  );
}

/**
 * Compares the candidate's glossaries with the published ones, and lists for
 * each changed or removed term the candidate definitions that use it.
 */
export function findDefinitionsToReview(
  publishedDirectory: string,
  candidateDirectory: string,
): DefinitionsToReview[] {
  const publishedTerms = readTerms(publishedDirectory);
  const candidateTerms = readTerms(candidateDirectory);
  const candidateDefinitions = new Map(
    candidateTerms.map(({ name, definition }) => [name, definition]),
  );
  const allNames = [
    ...new Set([...publishedTerms, ...candidateTerms].map(({ name }) => name)),
  ];
  const usesByTerm = candidateTerms.map(({ name, definition }) => ({
    name,
    uses: namesUsedIn(definition, allNames),
  }));

  return publishedTerms
    .filter(
      ({ name, definition }) => candidateDefinitions.get(name) !== definition,
    )
    .map(({ name }) => ({
      term: name,
      change: candidateDefinitions.has(name)
        ? ("changed" as const)
        : ("removed" as const),
      definitionsToReview: usesByTerm
        .filter((user) => user.name !== name && user.uses.has(name))
        .map((user) => user.name)
        .sort(),
    }))
    .sort((first, second) => first.term.localeCompare(second.term));
}

export function describeDefinitionsToReview(
  publishedVersion: string,
  changes: DefinitionsToReview[],
): string {
  if (changes.length === 0) {
    return `No glossary definitions changed since ${publishedVersion}.`;
  }
  const lines = changes.map(({ term, change, definitionsToReview }) => {
    const toReread =
      definitionsToReview.length > 0
        ? definitionsToReview.join(", ")
        : "no definition uses it";
    return `- ${term} (${change}): ${toReread}`;
  });
  return [
    `Glossary changes since ${publishedVersion}. Reread the definitions that use each term:`,
    ...lines,
  ].join("\n");
}

/** Compares whole files, so new terms and words to avoid count as changes too. */
export function findGlossariesWithoutNewVersion(
  published: PublishedPackage,
  candidate: PublishedPackage,
): string[] {
  if (gt(candidate.version, published.version)) return [];
  return glossaryPaths(candidate.directory).filter((glossary) => {
    const publishedGlossary = join(published.directory, glossary);
    const candidateGlossary = join(candidate.directory, glossary);
    return (
      !existsSync(publishedGlossary) ||
      readFileSync(publishedGlossary, "utf8") !==
        readFileSync(candidateGlossary, "utf8")
    );
  });
}
