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
import { containsAnyLine } from "./line-range.ts";
import { VerifiedTestRunner } from "./verified-test-runner.ts";

export { strykerValidationSchema } from "@stryker-mutator/vitest-runner";

export const CHANGED_LINES_IGNORER = "changed-lines";
export const VERIFIED_VITEST_RUNNER = "verified-vitest";
const SHORTEST_TIMEOUT_IN_MILLISECONDS = 30_000;

const NOT_ON_A_CHANGED_LINE = "Not on a changed line";

type ChangedLinesByAbsolutePath = Record<string, number[]>;

export interface ChangedLinesOptions {
  changedLines: ChangedLinesByAbsolutePath;
  searchedFilesLog: string;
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
      appendFileSync(this.#options.searchedFilesLog, `${filename}\n`);
      return undefined;
    }
    const { loc } = node;
    if (!loc) return undefined;
    const hasChangedLine = containsAnyLine(
      { firstLine: loc.start.line, lastLine: loc.end.line },
      this.#options.changedLines[filename],
    );
    return hasChangedLine ? undefined : NOT_ON_A_CHANGED_LINE;
  }
}

interface VitestInternals {
  ctx: {
    projects: {
      config: {
        testTimeout: number;
        hookTimeout: number;
        browser: { enabled: boolean };
      };
    }[];
  };
}

/**
 * Stryker can't pass timeouts to vitest, and a slow test that times out makes its mutant look caught.
 * Browser tests keep their own timeout. One whose element is gone waits for all of it,
 * and after 30 seconds of that the next run sometimes never ended.
 */
function giveSlowTestsTime(vitestRunner: unknown): void {
  for (const { config } of (vitestRunner as VitestInternals).ctx.projects) {
    if (config.browser.enabled) continue;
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
