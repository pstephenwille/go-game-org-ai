import { appendFileSync } from "node:fs";
import type { StrykerOptions } from "@stryker-mutator/api/core";
import type { Ignorer } from "@stryker-mutator/api/ignore";
import {
  commonTokens,
  declareClassPlugin,
  declareFactoryPlugin,
  type Injector,
  type PluginContext,
  PluginKind,
  tokens,
} from "@stryker-mutator/api/plugin";
import { strykerPlugins as vitestPlugins } from "@stryker-mutator/vitest-runner";
import { NOT_ON_A_CHANGED_LINE } from "./stryker-report.ts";
import { VerifiedTestRunner } from "./verified-test-runner.ts";

export { strykerValidationSchema } from "@stryker-mutator/vitest-runner";

export const CHANGED_LINES_IGNORER = "changed-lines";
export const VERIFIED_VITEST_RUNNER = "verified-vitest";
const SHORTEST_TIMEOUT_IN_MILLISECONDS = 30_000;

export interface ChangedLinesOptions {
  /** The numbers of the changed lines, by absolute path. */
  changedLines: Record<string, number[]>;
  /** Lists each file that Stryker looked for mutants in. */
  searchedFilesList: string;
}

interface SyntaxPath {
  node: {
    type: string;
    loc?: { start: { line: number }; end: { line: number } } | null;
  };
  hub: { file: { opts: { filename: string } } };
}

class ChangedLinesIgnorer implements Ignorer {
  static inject = tokens(commonTokens.options);
  readonly #options: ChangedLinesOptions;

  constructor(options: StrykerOptions) {
    this.#options = options as unknown as ChangedLinesOptions;
  }

  shouldIgnore(path: unknown): string | undefined {
    const { node, hub } = path as SyntaxPath;
    const { filename } = hub.file.opts;
    if (node.type === "Program") {
      appendFileSync(this.#options.searchedFilesList, `${filename}\n`);
      return undefined;
    }
    const { loc } = node;
    if (!loc) return undefined;
    const hasChangedLine = this.#options.changedLines[filename].some(
      (line) => loc.start.line <= line && line <= loc.end.line,
    );
    return hasChangedLine ? undefined : NOT_ON_A_CHANGED_LINE;
  }
}

interface VitestInternals {
  ctx: {
    projects: { config: { testTimeout: number; hookTimeout: number } }[];
  };
}

/** Stryker can't pass timeouts to vitest, and a slow test that times out makes its mutant look caught. */
function giveSlowTestsTime(vitestRunner: unknown): void {
  for (const { config } of (vitestRunner as VitestInternals).ctx.projects) {
    config.testTimeout = Math.max(
      config.testTimeout,
      SHORTEST_TIMEOUT_IN_MILLISECONDS,
    );
    config.hookTimeout = Math.max(
      config.hookTimeout,
      SHORTEST_TIMEOUT_IN_MILLISECONDS,
    );
  }
}

class PatientVitestRunner extends VerifiedTestRunner {
  readonly #vitestRunner: unknown;

  constructor(vitestRunner: ReturnType<(typeof vitestPlugins)[0]["factory"]>) {
    super(vitestRunner);
    this.#vitestRunner = vitestRunner;
  }

  override async init(): Promise<void> {
    await super.init();
    giveSlowTestsTime(this.#vitestRunner);
  }
}

function createPatientVitestRunner(
  injector: Injector<PluginContext>,
): PatientVitestRunner {
  return new PatientVitestRunner(vitestPlugins[0].factory(injector));
}
createPatientVitestRunner.inject = tokens(commonTokens.injector);

export const strykerPlugins = [
  declareClassPlugin(
    PluginKind.Ignore,
    CHANGED_LINES_IGNORER,
    ChangedLinesIgnorer,
  ),
  declareFactoryPlugin(
    PluginKind.TestRunner,
    VERIFIED_VITEST_RUNNER,
    createPatientVitestRunner,
  ),
];
