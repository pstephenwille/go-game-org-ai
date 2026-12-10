const CASE_CHANGE = /(\p{Ll}|\p{N})(\p{Lu})/gu;
const ACRONYM_END = /(\p{Lu})(\p{Lu}\p{Ll})/gu;
const PHRASE_BREAK = /[.,;:!?()]\s+|\n\s*\n/;
const WORD = /[\p{L}\p{N}]+/gu;
const SHORTEST_PLURAL = 3;

export interface Word {
  written: string;
  normalized: string;
}

function normalize(written: string): string {
  const lowered = written.toLowerCase();
  const isPlural =
    lowered.length >= SHORTEST_PLURAL &&
    lowered.endsWith("s") &&
    !lowered.endsWith("ss");
  return isPlural ? lowered.slice(0, -1) : lowered;
}

export function splitWords(text: string): Word[] {
  const separated = text
    .replace(CASE_CHANGE, "$1 $2")
    .replace(ACRONYM_END, "$1 $2");
  return (separated.match(WORD) ?? []).map((written) => ({
    written,
    normalized: normalize(written),
  }));
}

export function splitPhrases(text: string): Word[][] {
  return text.split(PHRASE_BREAK).map(splitWords);
}

export function isSameTerm(left: string, right: string): boolean {
  const normalized = (text: string) =>
    splitWords(text)
      .map((word) => word.normalized)
      .join(" ");
  return normalized(left) === normalized(right);
}

/** Positions in `words` where the phrase starts. */
export function findPhrase(words: Word[], phrase: Word[]): number[] {
  if (phrase.length === 0) return [];
  return words
    .map((_, start) => start)
    .filter((start) =>
      phrase.every(
        (word, offset) => words[start + offset]?.normalized === word.normalized,
      ),
    );
}
