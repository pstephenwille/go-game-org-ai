import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findPinnedVersions, pinVersions } from "../src/package-versions.ts";

const packageFile = `{
  "name": "@org/website",
  "dependencies": {
    "@org/engine": "0.7.0",
    "react": "19.3.1"
  },
  "devDependencies": {
    "@org/domain": "0.23.0"
  }
}
`;

describe("The org's packages in a package.json", () => {
  test("are found among both kinds of dependencies, and other packages are left out", () => {
    assert.deepEqual(findPinnedVersions(packageFile, "@org/"), {
      "@org/engine": "0.7.0",
      "@org/domain": "0.23.0",
    });
  });

  test("move to a new version where they are, and nothing else in the file changes", () => {
    const upgraded = pinVersions(packageFile, [
      { name: "@org/domain", from: "0.23.0", to: "0.24.0" },
    ]);

    assert.equal(
      upgraded,
      packageFile.replace(`"@org/domain": "0.23.0"`, `"@org/domain": "0.24.0"`),
    );
  });
});
