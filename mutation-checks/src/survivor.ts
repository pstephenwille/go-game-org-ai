/** A mutant that no test caught. */
export interface Survivor {
  file: string;
  lineNumber: number;
  /** The unchanged source line where the mutant starts, without its indentation. */
  line: string;
  mutation: string;
  /** Whether its function is marked unfinished, with a ticket. */
  isUnfinished: boolean;
  /** Whether its tests ran out of time, which doesn't show that they catch it. */
  timedOut?: boolean;
}

export interface Mutant extends Survivor {
  mutatedSource: string;
}
