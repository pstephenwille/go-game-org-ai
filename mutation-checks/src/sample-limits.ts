export interface SampleLimits {
  mutants: number;
  milliseconds: number;
  /** Whether it stands for all the mutants, instead of giving every file a turn. */
  isRepresentative: boolean;
}

/** Browser tests are too slow to try every mutant (ADR 0004). */
export const PULL_REQUEST_SAMPLE: SampleLimits = {
  mutants: 40,
  milliseconds: 5 * 60_000,
  isRepresentative: false,
};

const LONGER_THAN_ANY_JOB = 24 * 60 * 60_000;

/** Stopping early would leave out slow mutants more often than others, so only the job's own time limit applies (ADR 0005). */
export const SCORE_SAMPLE: SampleLimits = {
  mutants: 300,
  milliseconds: LONGER_THAN_ANY_JOB,
  isRepresentative: true,
};
