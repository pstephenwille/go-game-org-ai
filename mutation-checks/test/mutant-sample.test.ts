import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  choosePart,
  chooseSample,
  mayTry,
  putSampleFirst,
  readPart,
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

describe("One part of a repo's mutants, when several machines share them", () => {
  const mutants = [...mutantsOf("shop.ts", 7), ...mutantsOf("cart.ts", 4)];
  const partCount = 3;
  const parts = [1, 2, 3].map((number) =>
    choosePart(mutants, { number, count: partCount }),
  );

  test("holds no mutant of another part, and together the parts hold them all", () => {
    assert.deepEqual(
      parts.flat().toSorted(),
      mutants.map(({ id }) => id).toSorted(),
    );
  });

  test("is as large as the others, give or take one mutant", () => {
    assert.deepEqual(
      parts.map(({ length }) => length),
      [4, 4, 3],
    );
  });

  test("takes mutants from the whole of the source, not from one place", () => {
    assert.deepEqual(parts[0], [
      "shop.ts-1",
      "shop.ts-4",
      "shop.ts-7",
      "cart.ts-3",
    ]);
  });
});

describe("The name of a part", () => {
  test("says which one it is of how many", () => {
    assert.deepEqual(readPart("3/10"), { number: 3, count: 10 });
  });

  for (const name of ["0/10", "11/10", "3", "a/b", "1.5/10"]) {
    test(`is refused when it is ${name}`, () => {
      assert.throws(() => readPart(name), /There is no part/);
    });
  }
});
