import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { AgentReport } from "../src/agent-report.ts";
import type { RepairAgent } from "../src/repair-upgrade.ts";
import { upgradeSharedPackages } from "../src/upgrade-shared-packages.ts";
import { FakeRepo } from "./fake-repo.ts";

const failingUpgrade = {
  sharedPackages: [
    { name: "@org/domain", installed: "0.23.0", newest: "0.24.0" },
  ],
  checksPass: false,
};

class FakeAgent implements RepairAgent {
  runs = 0;
  readonly #report: AgentReport;

  constructor(report: Partial<AgentReport> = {}) {
    this.#report = {
      repaired: true,
      summary: "Renamed the field the package renamed.",
      testChanges: "",
      costInDollars: 1.234,
      ...report,
    };
  }

  repair() {
    this.runs += 1;
    return this.#report;
  }
}

describe("When an upgrade fails its checks and the agent repairs the repo", () => {
  test("the upgrade and the repair are merged and released", () => {
    const repo = new FakeRepo(failingUpgrade);

    assert.equal(upgradeSharedPackages(repo, new FakeAgent()), "repaired");

    assert.deepEqual(repo.mainBranch, ["@org/domain@0.24.0", "the repair"]);
    assert.equal(repo.releasesStarted, 1);
  });

  test("an issue is opened first, and closed after the merge without assigning the owner", () => {
    const repo = new FakeRepo(failingUpgrade);

    upgradeSharedPackages(repo, new FakeAgent());

    assert.equal(repo.issuesOpened.length, 1);
    assert.equal(repo.issueIsOpen, false);
    assert.equal(repo.issueIsAssignedToOwner, false);
  });

  test("the pull request says what broke and what changed", () => {
    const repo = new FakeRepo(failingUpgrade);

    upgradeSharedPackages(repo, new FakeAgent());

    const [{ body }] = repo.pullRequests;
    assert.match(body, /Renamed the field the package renamed/);
    assert.match(body, /@org\/domain.*0\.23\.0.*0\.24\.0/);
  });

  test("the owner is not notified again when no existing test changed", () => {
    const repo = new FakeRepo(failingUpgrade);

    upgradeSharedPackages(repo, new FakeAgent());

    assert.deepEqual(repo.pullRequests[0].ownerNotifications, []);
  });
});

describe("When the agent changes an existing test to repair the repo", () => {
  test("the pull request names the test and why, and the owner is notified after the merge", () => {
    const repo = new FakeRepo({
      ...failingUpgrade,
      repair: {
        changes: { files: [{ path: "test/game.test.ts", status: "modified" }] },
      },
    });

    upgradeSharedPackages(
      repo,
      new FakeAgent({ testChanges: "It expected the old field name." }),
    );

    const [{ body, ownerNotifications, state }] = repo.pullRequests;
    assert.equal(state, "merged");
    assert.match(body, /test\/game\.test\.ts/);
    assert.match(body, /It expected the old field name/);
    assert.match(ownerNotifications[0], /test\/game\.test\.ts/);
  });

  test("the merged repair is still released when the owner can't be notified", () => {
    const repo = new FakeRepo({
      ...failingUpgrade,
      repair: {
        changes: { files: [{ path: "test/game.test.ts", status: "modified" }] },
        notifyingFails: true,
      },
    });

    assert.throws(() => upgradeSharedPackages(repo, new FakeAgent()));

    assert.equal(repo.releasesStarted, 1);
  });
});

describe("When the agent can't repair the repo", () => {
  const cases = {
    "it gives up": {
      repo: new FakeRepo(failingUpgrade),
      agent: new FakeAgent({ repaired: false, summary: "No replacement." }),
      reason: /No replacement/,
    },
    "its repair fails the checks": {
      repo: new FakeRepo({ ...failingUpgrade, repair: { checksPass: false } }),
      agent: new FakeAgent(),
      reason: /https:\/\/github\.example\/checks\/2/,
    },
    "its repair changes how the repo is checked": {
      repo: new FakeRepo({
        ...failingUpgrade,
        repair: {
          changes: {
            files: [{ path: ".github/workflows/check.yml", status: "deleted" }],
          },
        },
      }),
      agent: new FakeAgent(),
      reason: /check\.yml/,
    },
    "GitHub refuses the repair": {
      repo: new FakeRepo({ ...failingUpgrade, repair: { pushFails: true } }),
      agent: new FakeAgent(),
      reason: /the push was refused/,
    },
  };

  for (const [situation, { repo, agent, reason }] of Object.entries(cases)) {
    test(`because ${situation}, the repo keeps its versions and the owner gets an open issue with the reason`, () => {
      assert.equal(upgradeSharedPackages(repo, agent), "failed");

      assert.deepEqual(repo.mainBranch, []);
      assert.equal(repo.releasesStarted, 0);
      assert.equal(repo.issueIsOpen, true);
      assert.equal(repo.issueIsAssignedToOwner, true);
      assert.match(repo.issueComments.join("\n"), reason);
      assert.equal(
        repo.pullRequests.some(({ state }) => state === "open"),
        false,
      );
    });
  }
});

describe("When the agent stops for a decision that only the owner can make", () => {
  test("the issue says what the run cost", () => {
    const repo = new FakeRepo(failingUpgrade);

    upgradeSharedPackages(
      repo,
      new FakeAgent({ repaired: false, summary: "What should a Player see?" }),
    );

    assert.match(repo.issueComments[0], /What should a Player see\?/);
    assert.match(repo.issueComments[0], /The agent's run cost about \$1\.23/);
  });
});

describe("When the agent is stopped before it can say what it spent", () => {
  test("the issue says the cost is unknown instead of naming an amount", () => {
    const repo = new FakeRepo(failingUpgrade);

    upgradeSharedPackages(
      repo,
      new FakeAgent({ repaired: false, costInDollars: undefined }),
    );

    assert.match(repo.issueComments[0], /cost is unknown/);
  });
});

describe("When the same upgrade is started again after a repair failed", () => {
  test("the agent does not try, or spend, a second time", () => {
    const repo = new FakeRepo(failingUpgrade);
    const agent = new FakeAgent({ repaired: false });

    upgradeSharedPackages(repo, agent);
    upgradeSharedPackages(repo, agent);

    assert.equal(agent.runs, 1);
  });
});

describe("When an upgrade fails for a reason that is not in the repo's code", () => {
  test("the agent is not started, and the owner is assigned the issue", () => {
    const repo = new FakeRepo({ ...failingUpgrade, installFails: true });
    const agent = new FakeAgent();

    upgradeSharedPackages(repo, agent);

    assert.equal(agent.runs, 0);
    assert.equal(repo.issueIsAssignedToOwner, true);
  });
});
