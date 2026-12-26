/** A mutant that no test caught. */
export interface Survivor {
  file: string;
  lineNumber: number;
  /** The unchanged source line where the mutant starts, without its indentation. */
  line: string;
  mutation: string;
}

export interface Mutant extends Survivor {
  mutatedSource: string;
}
