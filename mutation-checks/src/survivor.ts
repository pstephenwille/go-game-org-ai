/** A mutant that no test caught. */
export interface Survivor {
  file: string;
  lineNumber: number;
  /** What an exception's `line` must name, without indentation. */
  line: string;
  mutation: string;
  /** Whether its function is marked unfinished, with a ticket. */
  isUnfinished: boolean;
  testsRanOutOfTime?: boolean;
  /** The text constant whose whole text it removes. */
  emptiedConstant?: string;
}

export interface TestedCode {
  mutantCount: number;
  survivors: Survivor[];
}

export interface Mutant extends Survivor {
  mutatedSource: string;
}
