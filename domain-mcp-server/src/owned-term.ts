import type { Domain } from "./domain-packages.ts";
import type { Term } from "./glossary.ts";

export interface OwnedTerm extends Term {
  owner: string;
}

export function ownedTerms(domains: Domain[]): OwnedTerm[] {
  return domains.flatMap((domain) =>
    domain.glossaries.flatMap((glossary) =>
      glossary.terms.map((term) => ({
        ...term,
        owner: `${glossary.title} context, ${domain.name} ${domain.version}`,
      })),
    ),
  );
}

export function domainVersions(domains: Domain[]): string {
  return domains.map((domain) => `${domain.name} ${domain.version}`).join("; ");
}

export function withProblems(answer: string, problems: string[]): string {
  return [answer, ...problems].filter((part) => part !== "").join("\n\n");
}
