import { readFileSync } from "node:fs";
import { listFiles } from "../../mutation-checks/src/source-files.ts";
import {
  inSourceFolder,
  SCRIPT_FILES,
} from "../../mutation-checks/src/source-patterns.ts";

const CHECK_WORKFLOW = ".github/workflows/check.yml";
const MUTATION_CHECK_ACTION = "actions/check-changed-mutants@";

export function needsStryker(): boolean {
  const usesMutationCheck = readFileSync(CHECK_WORKFLOW, "utf8").includes(
    MUTATION_CHECK_ACTION,
  );
  const hasScripts = listFiles(SCRIPT_FILES.map(inSourceFolder)).length > 0;
  return usesMutationCheck && hasScripts;
}
