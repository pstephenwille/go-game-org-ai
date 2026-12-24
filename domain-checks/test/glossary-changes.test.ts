import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, test } from "node:test";
import {
  describeDefinitionsToReview,
  findDefinitionsToReview,
  findGlossariesWithoutNewVersion,
} from "../src/glossary-changes.ts";
import { copySampleDomain } from "./sample-domain.ts";

const GLOSSARY = "contexts/orders/GLOSSARY.md";

const PUBLISHED_TERMS = {
  Item: "One thing a Customer can buy.",
  Order: "The Items a Customer asked for, as one Order Record.",
  "Order Record": "What is stored about an Order.",
  Customer: "A person who pays.",
  Delivery: "Bringing every Item to the Customer.",
  Basket: "The Items a Customer has chosen but not yet ordered.",
};

let published: string;
let candidate: string;

function writeGlossary(directory: string, terms: Record<string, string>) {
  const entries = Object.entries(terms).map(
    ([name, definition]) => `**${name}**:\n${definition}\n_Avoid_: Thing\n`,
  );
  writeFileSync(join(directory, GLOSSARY), `# Orders\n\n${entries.join("\n")}`);
}

function changeTerms(terms: Record<string, string | undefined>) {
  const changed = Object.fromEntries(
    Object.entries({ ...PUBLISHED_TERMS, ...terms }).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  writeGlossary(candidate, changed);
}

beforeEach(() => {
  published = copySampleDomain();
  candidate = copySampleDomain();
  writeGlossary(published, PUBLISHED_TERMS);
  writeGlossary(candidate, PUBLISHED_TERMS);
});

describe("When a pull request changes the glossary, the definitions that use a changed term are listed for review", () => {
  test("an unchanged glossary lists nothing", () => {
    assert.deepEqual(findDefinitionsToReview(published, candidate), []);
  });

  describe("a changed definition", () => {
    test("lists every other definition that uses its term", () => {
      changeTerms({ Customer: "A person or company who pays." });
      assert.deepEqual(findDefinitionsToReview(published, candidate), [
        {
          term: "Customer",
          change: "changed",
          definitionsToReview: ["Basket", "Delivery", "Item", "Order"],
        },
      ]);
    });

    test("lists a definition that uses the term's plural", () => {
      changeTerms({ Item: "One product a Customer can buy." });
      assert.deepEqual(findDefinitionsToReview(published, candidate), [
        {
          term: "Item",
          change: "changed",
          definitionsToReview: ["Basket", "Delivery", "Order"],
        },
      ]);
    });

    test("does not list a definition that uses only a longer term containing its name", () => {
      changeTerms({ Order: "The Items a Customer asked for together." });
      assert.deepEqual(findDefinitionsToReview(published, candidate), [
        {
          term: "Order",
          change: "changed",
          definitionsToReview: ["Order Record"],
        },
      ]);
    });

    test("lists nothing when no other definition uses its term", () => {
      changeTerms({ Basket: "The Items a Customer means to buy." });
      assert.deepEqual(findDefinitionsToReview(published, candidate), [
        { term: "Basket", change: "changed", definitionsToReview: [] },
      ]);
    });
  });

  describe("a removed term", () => {
    test("lists nothing once no definition uses it", () => {
      changeTerms({
        "Order Record": undefined,
        Order: "The Items a Customer asked for together.",
      });
      assert.deepEqual(findDefinitionsToReview(published, candidate), [
        { term: "Order", change: "changed", definitionsToReview: [] },
        { term: "Order Record", change: "removed", definitionsToReview: [] },
      ]);
    });

    test("lists a definition that still names it", () => {
      changeTerms({ Customer: undefined });
      assert.deepEqual(findDefinitionsToReview(published, candidate), [
        {
          term: "Customer",
          change: "removed",
          definitionsToReview: ["Basket", "Delivery", "Item", "Order"],
        },
      ]);
    });
  });
});

describe("The review list is reported for the pull request's reviewer", () => {
  test("names each changed term and the definitions to reread", () => {
    const report = describeDefinitionsToReview("0.17.0", [
      {
        term: "Customer",
        change: "changed",
        definitionsToReview: ["Basket", "Order"],
      },
      { term: "Order Record", change: "removed", definitionsToReview: [] },
    ]);
    assert.equal(
      report,
      [
        "Glossary changes since 0.17.0. Reread the definitions that use each term:",
        "- Customer (changed): Basket, Order",
        "- Order Record (removed): no definition uses it",
      ].join("\n"),
    );
  });

  test("says when no definition changed", () => {
    assert.equal(
      describeDefinitionsToReview("0.17.0", []),
      "No glossary definitions changed since 0.17.0.",
    );
  });
});

describe("Only a new version is published, so a changed glossary needs one to reach the repos that read it", () => {
  function changedGlossariesAt(candidateVersion: string) {
    return findGlossariesWithoutNewVersion(
      { version: "0.17.0", directory: published },
      { version: candidateVersion, directory: candidate },
    );
  }

  describe("with the published version's number", () => {
    test("an unchanged glossary is allowed", () => {
      assert.deepEqual(changedGlossariesAt("0.17.0"), []);
    });

    test("a changed definition is reported", () => {
      changeTerms({ Customer: "A person or company who pays." });
      assert.deepEqual(changedGlossariesAt("0.17.0"), [GLOSSARY]);
    });

    test("an added term is reported", () => {
      changeTerms({ Refund: "Money returned to a Customer." });
      assert.deepEqual(changedGlossariesAt("0.17.0"), [GLOSSARY]);
    });

    test("a removed term is reported", () => {
      changeTerms({ Basket: undefined });
      assert.deepEqual(changedGlossariesAt("0.17.0"), [GLOSSARY]);
    });

    test("a changed list of words to avoid is reported", () => {
      const glossary = join(candidate, GLOSSARY);
      const withOtherWords = readFileSync(glossary, "utf8").replace(
        "_Avoid_: Thing",
        "_Avoid_: Product",
      );
      writeFileSync(glossary, withOtherWords);
      assert.deepEqual(changedGlossariesAt("0.17.0"), [GLOSSARY]);
    });

    test("a glossary that was never published is reported", () => {
      rmSync(join(published, GLOSSARY));
      assert.deepEqual(changedGlossariesAt("0.17.0"), [GLOSSARY]);
    });
  });

  test("with a higher version, a changed glossary is allowed", () => {
    changeTerms({ Customer: "A person or company who pays." });
    assert.deepEqual(changedGlossariesAt("0.17.1"), []);
  });

  test("with a lower version, a changed glossary is reported", () => {
    changeTerms({ Customer: "A person or company who pays." });
    assert.deepEqual(changedGlossariesAt("0.16.9"), [GLOSSARY]);
  });
});
