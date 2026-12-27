import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { upgradeSharedPackages } from "../src/upgrade-shared-packages.ts";
import { FakeRepo } from "./fake-repo.ts";

const currentEngine = {
  name: "@org/engine",
  installed: "0.7.0",
  newest: "0.7.0",
};
const outdatedDomain = {
  name: "@org/domain",
  installed: "0.17.0",
  newest: "0.23.1",
};

describe("When a repo already has the newest shared packages", () => {
  test("nothing is merged, released or reported", () => {
    const repo = new FakeRepo({ sharedPackages: [currentEngine] });

    assert.equal(upgradeSharedPackages(repo), "up-to-date");

    assert.deepEqual(repo.mainBranch, []);
    assert.equal(repo.releasesStarted, 0);
    assert.deepEqual(repo.issuesOpened, []);
  });
});

describe("When a newer shared package is published and the repo's checks pass with it", () => {
  test("the upgrade is merged and released", () => {
    const repo = new FakeRepo({
      sharedPackages: [currentEngine, outdatedDomain],
    });

    assert.equal(upgradeSharedPackages(repo), "upgraded");

    assert.deepEqual(repo.mainBranch, ["@org/domain@0.23.1"]);
    assert.equal(repo.releasesStarted, 1);
  });

  test("the repo's mutation score is measured again", () => {
    const repo = new FakeRepo({ sharedPackages: [outdatedDomain] });

    upgradeSharedPackages(repo);

    assert.equal(repo.scoreRunsStarted, 1);
  });

  test("the upgrade still succeeds when the mutation score can't be measured", () => {
    const repo = new FakeRepo({
      sharedPackages: [outdatedDomain],
      hasOpenIssue: true,
      startingScoreRunFails: true,
    });

    assert.equal(upgradeSharedPackages(repo), "upgraded");

    assert.equal(repo.releasesStarted, 1);
    assert.equal(repo.issueIsOpen, false);
  });

  test("an issue left open by an earlier failed upgrade is closed", () => {
    const repo = new FakeRepo({
      sharedPackages: [outdatedDomain],
      hasOpenIssue: true,
    });

    upgradeSharedPackages(repo);

    assert.equal(repo.issueIsOpen, false);
  });
});

describe("When the repo's checks fail with a newer shared package", () => {
  const setup = { sharedPackages: [outdatedDomain], checksPass: false };

  test("the repo keeps the version it has, and nothing is released", () => {
    const repo = new FakeRepo(setup);

    assert.equal(upgradeSharedPackages(repo), "failed");

    assert.deepEqual(repo.mainBranch, []);
    assert.equal(repo.releasesStarted, 0);
  });

  test("an issue names the upgrade and links to the failed checks", () => {
    const repo = new FakeRepo(setup);

    upgradeSharedPackages(repo);

    const [issue] = repo.issuesOpened;
    assert.match(issue, /@org\/domain.*0\.17\.0.*0\.23\.1/);
    assert.match(issue, /https:\/\/github\.example\/checks\/1/);
  });

  test("an issue that is already open gets a comment instead of a second issue", () => {
    const repo = new FakeRepo({ ...setup, hasOpenIssue: true });

    upgradeSharedPackages(repo);

    assert.deepEqual(repo.issuesOpened, []);
    assert.equal(repo.issueComments.length, 1);
  });
});

describe("When a newer shared package can't be installed", () => {
  test("the repo keeps the version it has, and an issue gives the reason", () => {
    const repo = new FakeRepo({
      sharedPackages: [outdatedDomain],
      installFails: true,
    });

    assert.equal(upgradeSharedPackages(repo), "failed");

    assert.deepEqual(repo.mainBranch, []);
    assert.match(repo.issuesOpened[0], /pnpm could not install/);
  });
});

describe("When someone changes the main branch while the checks run", () => {
  test("their change is kept, nothing is released, and an issue gives the reason", () => {
    const repo = new FakeRepo({
      sharedPackages: [outdatedDomain],
      mainMovedOn: true,
    });

    assert.equal(upgradeSharedPackages(repo), "failed");

    assert.equal(repo.releasesStarted, 0);
    assert.match(repo.issuesOpened[0], /main has newer commits/);
  });
});
