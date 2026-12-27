import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  chooseRepresentativeSample,
  chooseSample,
  mayTry,
  putSampleFirst,
} from "../src/mutant-sample.ts";

function mutantsOf(fileName: string, count: number) {
  return Array.from({ length: count }, (_item, index) => ({
    id: `${fileName}-${index + 1}`,
    fileName,
  }));
}

function countIn(sample: string[], fileName: string): number {
  return sample.filter((id) => id.startsWith(`${fileName}-`)).length;
}

describe("The sample of a pull request's mutants", () => {
  test("is all of them when there are no more than the limit", () => {
    assert.deepEqual(chooseSample(mutantsOf("shop.ts", 3), 4), [
      "shop.ts-1",
      "shop.ts-2",
      "shop.ts-3",
    ]);
  });

  test("is never larger than the limit", () => {
    const mutants = [
      ...mutantsOf("shop.ts", 70),
      ...mutantsOf("cart.ts", 5),
      ...mutantsOf("gift.ts", 33),
    ];

    assert.equal(chooseSample(mutants, 40).length, 40);
  });

  test("gives every changed file an equal share, and a small file's spare share to the others", () => {
    const sample = chooseSample(
      [
        ...mutantsOf("shop.ts", 100),
        ...mutantsOf("cart.ts", 2),
        ...mutantsOf("gift.ts", 100),
      ],
      12,
    );

    assert.equal(countIn(sample, "cart.ts"), 2);
    assert.equal(countIn(sample, "shop.ts"), 5);
    assert.equal(countIn(sample, "gift.ts"), 5);
  });

  test("is spread over a file from its beginning to its end", () => {
    assert.deepEqual(chooseSample(mutantsOf("shop.ts", 100), 4), [
      "shop.ts-1",
      "shop.ts-26",
      "shop.ts-51",
      "shop.ts-76",
    ]);
  });

  test("takes turns between the files, so that each gets a try before the time is up", () => {
    const sample = chooseSample(
      [...mutantsOf("shop.ts", 2), ...mutantsOf("cart.ts", 3)],
      5,
    );

    assert.deepEqual(sample, [
      "shop.ts-1",
      "cart.ts-1",
      "shop.ts-2",
      "cart.ts-2",
      "cart.ts-3",
    ]);
  });

  test("is the same every time for the same code", () => {
    const mutants = [...mutantsOf("shop.ts", 50), ...mutantsOf("cart.ts", 50)];

    assert.deepEqual(chooseSample(mutants, 9), chooseSample(mutants, 9));
  });
});

describe("The sample that estimates a mutation score", () => {
  function describedMutantsOf(fileName: string, count: number, firstLine = 1) {
    return Array.from({ length: count }, (_item, index) => ({
      id: `${fileName}-${index + 1}`,
      fileName,
      mutatorName: "BooleanLiteral",
      replacement: "false",
      location: {
        start: { line: firstLine + index, column: 0 },
        end: { line: firstLine + index, column: 4 },
      },
    }));
  }

  test("has the size that was asked for, or every mutant if there are fewer", () => {
    const mutants = describedMutantsOf("shop.ts", 100);

    assert.equal(chooseRepresentativeSample(mutants, 30).length, 30);
    assert.equal(chooseRepresentativeSample(mutants, 200).length, 100);
  });

  test("gives a large file more mutants than a small one, as in the whole repo", () => {
    const sample = chooseRepresentativeSample(
      [
        ...describedMutantsOf("shop.ts", 900),
        ...describedMutantsOf("cart.ts", 100),
      ],
      300,
    );

    const fromSmallFile = countIn(sample, "cart.ts");
    assert.ok(fromSmallFile > 15 && fromSmallFile < 45, `${fromSmallFile}`);
  });

  test("keeps its mutants of a file that didn't change when another file does", () => {
    const unchanged = describedMutantsOf("shop.ts", 100);
    const choose = (firstLine: number) =>
      chooseRepresentativeSample(
        [...describedMutantsOf("cart.ts", 100, firstLine), ...unchanged],
        100,
      ).filter((id) => id.startsWith("shop.ts-"));

    const before = choose(1);
    const after = choose(500);
    const [fewer, more] =
      before.length < after.length ? [before, after] : [after, before];

    assert.deepEqual(more.slice(0, fewer.length), fewer);
  });
});

describe("The order in which Stryker tries mutants", () => {
  test("starts with the sample, in the sample's order", () => {
    const plans = ["1", "2", "3", "4"].map((id) => ({ mutant: { id } }));

    putSampleFirst(plans, ["4", "2"]);

    assert.deepEqual(
      plans.map(({ mutant }) => mutant.id),
      ["4", "2", "1", "3"],
    );
  });
});

describe("A mutant of a pull request whose tests are slow", () => {
  const sample = { mutantIds: ["shop.ts-1"], endsAt: 5000 };

  test("is tried when it is in the sample and there is time left", () => {
    assert.equal(mayTry("shop.ts-1", sample, 4999), true);
  });

  test("is not tried when it isn't in the sample", () => {
    assert.equal(mayTry("shop.ts-2", sample, 0), false);
  });

  test("is not tried once the time is up", () => {
    assert.equal(mayTry("shop.ts-1", sample, 5000), false);
  });
});
