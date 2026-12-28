import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Quad_Subject, Store } from "oxigraph";
import type { Problem } from "./problem.ts";

/** Leaves out borrowed terms and example data, which the module doesn't define under its own name. */
const TERMS_OF_MODULE = `
  PREFIX owl: <http://www.w3.org/2002/07/owl#>
  SELECT DISTINCT ?term ?isDeprecated WHERE {
    ?module a owl:Ontology .
    ?term a ?kind .
    FILTER(STRSTARTS(STR(?term), CONCAT(STR(?module), "#")))
    BIND(EXISTS { ?term owl:deprecated true } AS ?isDeprecated)
  }
  ORDER BY ?term
`;

interface PublishedTerm {
  name: string;
  file: string;
  isDeprecated: boolean;
}

interface Binding {
  get(variable: string): Quad_Subject;
}

function readTermsOfModule(directory: string, file: string): PublishedTerm[] {
  const store = new Store();
  store.load(readFileSync(join(directory, file), "utf8"), {
    format: "text/turtle",
  });
  return (store.query(TERMS_OF_MODULE) as Binding[]).map((binding) => ({
    name: binding.get("term").value,
    file,
    isDeprecated: binding.get("isDeprecated").value === "true",
  }));
}

function readTerms(directory: string): PublishedTerm[] {
  return globSync("contexts/*/model.ttl", { cwd: directory })
    .sort()
    .flatMap((file) => readTermsOfModule(directory, file));
}

function findRemovedTerms(
  publishedDirectory: string,
  candidateDirectory: string,
): PublishedTerm[] {
  const remaining = new Set(
    readTerms(candidateDirectory).map(({ name }) => name),
  );
  return readTerms(publishedDirectory).filter(
    ({ name }) => !remaining.has(name),
  );
}

export function findDeprecatedTermsRemoved(
  publishedDirectory: string,
  candidateDirectory: string,
): Problem[] {
  return findRemovedTerms(publishedDirectory, candidateDirectory)
    .filter(({ isDeprecated }) => isDeprecated)
    .map(({ name, file }) => ({
      file,
      reason: `${name} was deprecated and is now removed`,
    }));
}

/** No version number allows these, because nobody had a release of warning. */
export function findTermsRemovedTooEarly(
  publishedDirectory: string,
  candidateDirectory: string,
): Problem[] {
  return findRemovedTerms(publishedDirectory, candidateDirectory)
    .filter(({ isDeprecated }) => !isDeprecated)
    .map(({ name, file }) => ({
      file,
      reason: `${name} is gone, but the published version had not deprecated it. Put it back, marked owl:deprecated true, next to any new name for it. Remove it in a later release that raises the version for a breaking change.`,
    }));
}
