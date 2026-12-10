import { resolve } from "node:path";
import { formatProblem } from "./problem.ts";
import { validateDomain } from "./validate-domain.ts";

const domainDirectory = resolve(process.argv[2] ?? ".");
const problems = await validateDomain(domainDirectory);

if (problems.length > 0) {
  console.error(problems.map(formatProblem).join("\n"));
  process.exit(1);
}
console.log("Domain package matches its layout.");
