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
import type {
  MutantRunOptions,
  MutantRunResult,
} from "@stryker-mutator/api/test-runner";
import { strykerPlugins as vitestPlugins } from "@stryker-mutator/vitest-runner";
import { containsAnyLine } from "./line-range.ts";
import {
  allowSlowTests,
  limitBrowserTests,
  type TestTimeouts,
} from "./test-timeouts.ts";
import { VerifiedTestRunner } from "./verified-test-runner.ts";

export { strykerValidationSchema } from "@stryker-mutator/vitest-runner";

export const CHANGED_LINES_IGNORER = "changed-lines";
export const VERIFIED_VITEST_RUNNER = "verified-vitest";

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
  ctx: { projects: { config: TestTimeouts }[] };
}

/** Stryker can't pass timeouts to vitest. */
function listTestConfigs(vitestRunner: unknown): TestTimeouts[] {
  return (vitestRunner as VitestInternals).ctx.projects.map(
    ({ config }) => config,
  );
}

class TimedVitestRunner extends VerifiedTestRunner {
  readonly #vitestRunner: unknown;

  constructor(vitestRunner: ReturnType<(typeof vitestPlugins)[0]["factory"]>) {
    super(vitestRunner);
    this.#vitestRunner = vitestRunner;
  }

  override async init(): Promise<void> {
    await super.init();
    listTestConfigs(this.#vitestRunner).forEach(allowSlowTests);
  }

  override mutantRun(options: MutantRunOptions): Promise<MutantRunResult> {
    listTestConfigs(this.#vitestRunner).forEach(limitBrowserTests);
    return super.mutantRun(options);
  }
}

function createTimedVitestRunner(
  injector: Injector<PluginContext>,
): TimedVitestRunner {
  return new TimedVitestRunner(vitestPlugins[0].factory(injector));
}
createTimedVitestRunner.inject = tokens(commonTokens.injector);

export const strykerPlugins = [
  declareClassPlugin(
    PluginKind.Ignore,
    CHANGED_LINES_IGNORER,
    ChangedLinesIgnorer,
  ),
  declareFactoryPlugin(
    PluginKind.TestRunner,
    VERIFIED_VITEST_RUNNER,
    createTimedVitestRunner,
  ),
];
