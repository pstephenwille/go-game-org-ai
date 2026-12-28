import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, test } from "node:test";
import { findBreakingChanges } from "../src/breaking-changes.ts";
import { findTermsRemovedTooEarly } from "../src/formal-model-changes.ts";
import { copySampleDomain } from "./sample-domain.ts";

const MODEL = "contexts/orders/model.ttl";
const ORDER = "https://example.com/domain/orders#Order";
const RECEIPT = "https://example.com/domain/orders#Receipt";

const ontology = `
@prefix orders: <https://example.com/domain/orders#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .

<https://example.com/domain/orders> a owl:Ontology .
`;
const order = `orders:Order a owl:Class ; skos:prefLabel "Order" .\n`;
const receipt = `orders:Receipt a owl:Class ; skos:prefLabel "Receipt" .\n`;
const deprecatedReceipt = `orders:Receipt a owl:Class ; owl:deprecated true .\n`;

let published: string;
let candidate: string;

beforeEach(() => {
  published = copySampleDomain();
  candidate = copySampleDomain();
});

function writeModel(directory: string, ...terms: string[]): void {
  writeFileSync(join(directory, MODEL), ontology + terms.join(""));
}

function namesOfTermsRemovedTooEarly(): string[] {
  return findTermsRemovedTooEarly(published, candidate).map(
    ({ reason }) => reason.split(" ")[0],
  );
}

describe("A published term that nobody deprecated", () => {
  beforeEach(() => writeModel(published, order, receipt));

  test("can stay", () => {
    writeModel(candidate, order, receipt);

    assert.deepEqual(namesOfTermsRemovedTooEarly(), []);
  });

  test("can be deprecated", () => {
    writeModel(candidate, order, deprecatedReceipt);

    assert.deepEqual(namesOfTermsRemovedTooEarly(), []);
  });

  test("can't be removed, and the failure says what to do", () => {
    writeModel(candidate, order);

    const [problem] = findTermsRemovedTooEarly(published, candidate);

    assert.equal(problem.file, MODEL);
    assert.match(problem.reason, new RegExp(`^${RECEIPT} `));
    assert.match(problem.reason, /owl:deprecated true/);
  });

  test("can't be renamed, because whoever uses the old name loses it", () => {
    writeModel(
      candidate,
      order,
      receipt.replace("orders:Receipt", "orders:Bill"),
    );

    assert.deepEqual(namesOfTermsRemovedTooEarly(), [RECEIPT]);
  });

  test("can't disappear by being only mentioned by another term", () => {
    writeModel(
      candidate,
      `orders:Order a owl:Class ; owl:disjointWith orders:Receipt .\n`,
    );

    assert.deepEqual(namesOfTermsRemovedTooEarly(), [RECEIPT]);
  });

  test("can't disappear with its whole model, where every term is named", () => {
    rmSync(join(candidate, MODEL), { force: true });

    assert.deepEqual(namesOfTermsRemovedTooEarly(), [ORDER, RECEIPT]);
  });
});

describe("A published term that was already deprecated", () => {
  beforeEach(() => writeModel(published, order, deprecatedReceipt));

  test("can be removed, as a breaking change that the version has to signal", async () => {
    writeModel(candidate, order);

    assert.deepEqual(namesOfTermsRemovedTooEarly(), []);
    const problems = await findBreakingChanges(published, candidate);
    assert.deepEqual(
      problems.map(({ file, reason }) => [file, reason.split(" ")[0]]),
      [[MODEL, RECEIPT]],
    );
  });

  test("breaks nothing while it stays", async () => {
    writeModel(candidate, order, deprecatedReceipt);

    assert.deepEqual(await findBreakingChanges(published, candidate), []);
  });
});

describe("What a model says about something it doesn't define itself", () => {
  test("can be removed, such as a borrowed term or example data", () => {
    writeModel(
      published,
      order,
      `skos:prefLabel a owl:AnnotationProperty .\n<https://example.com/data/order/1> a orders:Order .\n`,
    );
    writeModel(candidate, order);

    assert.deepEqual(namesOfTermsRemovedTooEarly(), []);
  });
});

describe("A domain package without a formal model", () => {
  test("has no terms to remove", () => {
    assert.deepEqual(namesOfTermsRemovedTooEarly(), []);
  });

  test("can add one", () => {
    writeModel(candidate, order);

    assert.deepEqual(namesOfTermsRemovedTooEarly(), []);
  });
});
