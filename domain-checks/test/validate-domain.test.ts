import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { validateDomain } from "../src/validate-domain.ts";
import { copySampleDomain, replaceInFile } from "./sample-domain.ts";

let domain: string;

beforeEach(() => {
  domain = copySampleDomain();
});

async function assertSingleProblem(file: string, reason: RegExp) {
  const problems = await validateDomain(domain);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.equal(problems[0].file, file);
  assert.match(problems[0].reason, reason);
}

test("a valid domain has no problems", async () => {
  assert.deepEqual(await validateDomain(domain), []);
});

test("a missing manifest is reported", async () => {
  rmSync(join(domain, "domain.json"));
  await assertSingleProblem("domain.json", /cannot be read/);
});

test("an unsupported layout version lists the supported ones", async () => {
  replaceInFile(
    domain,
    "domain.json",
    '"layoutVersion": 1',
    '"layoutVersion": 9',
  );
  await assertSingleProblem("domain.json", /9 is not supported.*: 1/);
});

test("a manifest without contexts is reported", async () => {
  writeFileSync(
    join(domain, "domain.json"),
    '{ "name": "sample", "layoutVersion": 1 }',
  );
  await assertSingleProblem("domain.json", /contexts/);
});

test("a declared context without a glossary is reported", async () => {
  rmSync(join(domain, "contexts/orders/GLOSSARY.md"));
  await assertSingleProblem("contexts/orders/GLOSSARY.md", /missing/);
});

test("a glossary without terms is reported", async () => {
  writeFileSync(join(domain, "contexts/orders/GLOSSARY.md"), "# Orders\n");
  await assertSingleProblem("contexts/orders/GLOSSARY.md", /no terms/);
});

test("a missing glossary map is reported", async () => {
  rmSync(join(domain, "GLOSSARY-MAP.md"));
  await assertSingleProblem("GLOSSARY-MAP.md", /missing/);
});

test("an undeclared context is reported", async () => {
  mkdirSync(join(domain, "contracts/billing"));
  await assertSingleProblem("contracts/billing", /not a context/);
});

test("a misnamed ADR is reported", async () => {
  writeFileSync(join(domain, "docs/adr/second.md"), "# Second\n");
  await assertSingleProblem("docs/adr/second.md", /NNNN/);
});

test("a reused ADR number is reported", async () => {
  writeFileSync(join(domain, "docs/adr/0001-second.md"), "# Second\n");
  await assertSingleProblem("docs/adr/0001-second.md", /0001/);
});

test("an invalid OpenAPI contract is reported", async () => {
  replaceInFile(
    domain,
    "contracts/orders/openapi.yaml",
    "description: Created",
    "summry: Created",
  );
  await assertSingleProblem("contracts/orders/openapi.yaml", /summry/);
});

test("an OpenAPI contract with a broken reference is reported", async () => {
  replaceInFile(
    domain,
    "contracts/orders/openapi.yaml",
    "order.schema.json",
    "absent.schema.json",
  );
  await assertSingleProblem("contracts/orders/openapi.yaml", /resolve/i);
});

test("an invalid AsyncAPI contract is reported", async () => {
  replaceInFile(
    domain,
    "contracts/orders/asyncapi.yaml",
    "action: send",
    "action: shout",
  );
  await assertSingleProblem("contracts/orders/asyncapi.yaml", /action/);
});

test("a fixture that does not match its schema is reported", async () => {
  replaceInFile(
    domain,
    "fixtures/order/one-line.json",
    '"quantity": 2',
    '"quantity": "two"',
  );
  await assertSingleProblem("fixtures/order/one-line.json", /quantity/);
});

test("a fixture without a schema is reported", async () => {
  mkdirSync(join(domain, "fixtures/refund"));
  writeFileSync(join(domain, "fixtures/refund/one.json"), "{}");
  await assertSingleProblem("fixtures/refund/one.json", /no usable schema/);
});
