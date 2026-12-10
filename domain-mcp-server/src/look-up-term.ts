import { findDomains } from "./domain-packages.ts";
import type { AvoidedWord } from "./glossary.ts";
import {
  domainVersions,
  type OwnedTerm,
  ownedTerms,
  withProblems,
} from "./owned-term.ts";
import { isSameTerm } from "./words.ts";

function describeAvoided({ word, note }: AvoidedWord): string {
  return note ? `${word} (${note})` : word;
}

function describeTerm(term: OwnedTerm): string {
  const heading = `**${term.name}** (${term.owner})\n${term.definition}`;
  if (term.avoided.length === 0) return heading;
  return `${heading}\nAvoid: ${term.avoided.map(describeAvoided).join(", ")}`;
}

function describeReplacement(
  sought: string,
  avoided: AvoidedWord,
  term: OwnedTerm,
): string {
  const note = avoided.note ? ` The glossary notes: ${avoided.note}.` : "";
  return `"${sought}" is avoided. The term to use is ${term.name}.${note}\n\n${describeTerm(term)}`;
}

function describeUnknown(
  sought: string,
  terms: OwnedTerm[],
  versions: string,
): string {
  const names = [...new Set(terms.map((term) => term.name))].sort();
  return `"${sought}" is undefined in ${versions}. Don't invent a term: propose it in a pull request to the domain repo.\n\nDefined terms: ${names.join(", ")}`;
}

export function lookUpTerm(repoDirectory: string, sought: string): string {
  const { domains, problems } = findDomains(repoDirectory);
  if (domains.length === 0) return withProblems("", problems);

  const terms = ownedTerms(domains);
  const defined = terms
    .filter((term) => isSameTerm(term.name, sought))
    .map(describeTerm);
  const replacements = terms.flatMap((term) =>
    term.avoided
      .filter((avoided) => isSameTerm(avoided.word, sought))
      .map((avoided) => describeReplacement(sought, avoided, term)),
  );
  const answers = [...defined, ...replacements];
  const answer =
    answers.length > 0
      ? answers.join("\n\n")
      : describeUnknown(sought, terms, domainVersions(domains));
  return withProblems(answer, problems);
}
