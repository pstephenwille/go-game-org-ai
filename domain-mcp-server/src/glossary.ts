const TITLE = /^# (.+)$/m;
const TERM_HEADING = /^\*\*([^*]+)\*\*:$/;
const AVOID_LINE = /^_Avoid_:\s*(.+)$/;
const SECTION_HEADING = /^#+ /;
const COMMA_OUTSIDE_PARENTHESES = /,(?![^(]*\))/;
const QUALIFIED_WORD = /^(.+?)\s*\((.+)\)$/;

export interface AvoidedWord {
  word: string;
  note?: string;
}

export interface Term {
  name: string;
  definition: string;
  avoided: AvoidedWord[];
}

export interface Glossary {
  title: string;
  terms: Term[];
}

function parseAvoidedWord(entry: string): AvoidedWord {
  const qualified = QUALIFIED_WORD.exec(entry);
  if (!qualified) return { word: entry };
  return { word: qualified[1], note: qualified[2] };
}

function parseAvoidList(list: string): AvoidedWord[] {
  return list
    .split(COMMA_OUTSIDE_PARENTHESES)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .map(parseAvoidedWord);
}

export function parseGlossary(markdown: string): Glossary {
  const terms: Term[] = [];
  let current: Term | undefined;

  for (const line of markdown.split(/\r?\n/)) {
    const heading = TERM_HEADING.exec(line.trim());
    const avoid = AVOID_LINE.exec(line.trim());
    if (heading) {
      current = { name: heading[1], definition: "", avoided: [] };
      terms.push(current);
    } else if (SECTION_HEADING.test(line)) {
      current = undefined;
    } else if (current && avoid) {
      current.avoided.push(...parseAvoidList(avoid[1]));
    } else if (current) {
      current.definition = `${current.definition} ${line.trim()}`.trim();
    }
  }
  return { title: TITLE.exec(markdown)?.[1].trim() ?? "", terms };
}
