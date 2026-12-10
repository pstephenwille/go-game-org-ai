import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { findBreakingChanges } from "../src/breaking-changes.ts";
import { copySampleDomain, replaceInFile } from "./sample-domain.ts";

const OPENAPI = "contracts/orders/openapi.yaml";
const ASYNCAPI = "contracts/orders/asyncapi.yaml";
const ORDER = "contracts/orders/schemas/order.schema.json";
const NOTE_PROPERTY = '"note": { "type": "string" },';

let published: string;
let candidate: string;

beforeEach(() => {
  published = copySampleDomain();
  candidate = copySampleDomain();
});

async function changedFiles(): Promise<string[]> {
  const problems = await findBreakingChanges(published, candidate);
  return problems.map((problem) => problem.file);
}

test("identical contracts have no breaking changes", async () => {
  assert.deepEqual(await changedFiles(), []);
});

test("a new contract version number alone is compatible", async () => {
  replaceInFile(candidate, OPENAPI, "version: 1.0.0", "version: 1.0.1");
  replaceInFile(candidate, ASYNCAPI, "version: 1.0.0", "version: 1.0.1");
  assert.deepEqual(await changedFiles(), []);
});

test("a new optional request field is compatible", async () => {
  replaceInFile(
    candidate,
    OPENAPI,
    "                note:\n",
    "                color:\n                  type: string\n                note:\n",
  );
  assert.deepEqual(await changedFiles(), []);
});

test("a new required request field is breaking", async () => {
  replaceInFile(
    candidate,
    OPENAPI,
    "              type: object\n",
    "              type: object\n              required: [note]\n",
  );
  assert.deepEqual(await changedFiles(), [OPENAPI]);
});

test("a removed field in a shared schema breaks the response and the event", async () => {
  replaceInFile(candidate, ORDER, NOTE_PROPERTY, "");
  assert.deepEqual(await changedFiles(), [ASYNCAPI, OPENAPI]);
});

test("a changed field type is breaking", async () => {
  replaceInFile(
    candidate,
    ORDER,
    NOTE_PROPERTY,
    '"note": { "type": "integer" },',
  );
  assert.deepEqual(await changedFiles(), [ASYNCAPI, OPENAPI]);
});

test("a field that stops being guaranteed is breaking", async () => {
  replaceInFile(candidate, ORDER, '["orderId", "line"]', '["orderId"]');
  assert.deepEqual(await changedFiles(), [ASYNCAPI, OPENAPI]);
});

test("a new field in an event is compatible", async () => {
  replaceInFile(
    candidate,
    ORDER,
    NOTE_PROPERTY,
    `${NOTE_PROPERTY} "color": { "type": "string" },`,
  );
  assert.deepEqual(await changedFiles(), []);
});

test("a renamed event is breaking", async () => {
  replaceInFile(candidate, ASYNCAPI, "OrderPlaced", "OrderMade");
  assert.deepEqual(await changedFiles(), [ASYNCAPI]);
});

test("a changed channel address is breaking", async () => {
  replaceInFile(candidate, ASYNCAPI, "address: orders", "address: purchases");
  assert.deepEqual(await changedFiles(), [ASYNCAPI]);
});

test("a removed contract is breaking", async () => {
  rmSync(join(candidate, ASYNCAPI));
  assert.deepEqual(await changedFiles(), [ASYNCAPI]);
});
