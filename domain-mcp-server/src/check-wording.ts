import { findDomains } from "./domain-packages.ts";
import {
  domainVersions,
  type OwnedTerm,
  ownedTerms,
  withProblems,
} from "./owned-term.ts";
import { findPhrase, splitPhrases, splitWords, type Word } from "./words.ts";

function positionsInDefinedTerms(
  words: Word[],
  terms: OwnedTerm[],
): Set<number> {
  const positions = new Set<number>();
  for (const term of terms) {
    const phrase = splitWords(term.name);
    for (const start of findPhrase(words, phrase)) {
      phrase.forEach((_, offset) => {
        positions.add(start + offset);
      });
    }
  }
  return positions;
}

function findAvoidedWords(words: Word[], terms: OwnedTerm[]): string[] {
  const masked = positionsInDefinedTerms(words, terms);
  return terms.flatMap((term) =>
    term.avoided.flatMap(({ word, note }) => {
      const phrase = splitWords(word);
      const isUsed = findPhrase(words, phrase).some((start) =>
        phrase.some((_, offset) => !masked.has(start + offset)),
      );
      if (!isUsed) return [];
      const qualification = note ? ` The glossary notes: ${note}.` : "";
      return [
        `- "${word.toLowerCase()}": use ${term.name} (${term.owner}).${qualification}`,
      ];
    }),
  );
}

export function checkWording(repoDirectory: string, text: string): string {
  const { domains, problems } = findDomains(repoDirectory);
  if (domains.length === 0) return withProblems("", problems);

  const terms = ownedTerms(domains);
  const findings = new Set(
    splitPhrases(text).flatMap((words) => findAvoidedWords(words, terms)),
  );
  const answer =
    findings.size > 0
      ? `Candidates to judge in context. A word may be fine if it does not refer to the term shown.\n\n${[...findings].join("\n")}`
      : `No avoided words found, checked against ${domainVersions(domains)}.`;
  return withProblems(answer, problems);
}
