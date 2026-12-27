import type {
  RepairChanges,
  Repo,
  SharedPackage,
  Upgrade,
} from "../src/repo.ts";

interface FakeRepoSetup {
  sharedPackages: SharedPackage[];
  checksPass?: boolean;
  installFails?: boolean;
  hasOpenIssue?: boolean;
  startingScoreRunFails?: boolean;
  mainMovedOn?: boolean;
  repair?: {
    changes?: Partial<RepairChanges>;
    checksPass?: boolean;
    pushFails?: boolean;
    notifyingFails?: boolean;
    commentingFails?: boolean;
  };
}

interface FakePullRequest {
  body: string;
  comments: string[];
  ownerNotifications: string[];
  state: "open" | "merged" | "closed";
}

/** Records what a person would see on GitHub after an upgrade. */
export class FakeRepo implements Repo {
  readonly mainBranch: string[] = [];
  readonly issuesOpened: string[] = [];
  readonly issueComments: string[] = [];
  readonly pullRequests: FakePullRequest[] = [];
  releasesStarted = 0;
  scoreRunsStarted = 0;
  issueIsOpen: boolean;
  issueIsAssignedToOwner = false;
  readonly #setup: FakeRepoSetup;
  #upgradeBranch: string[] = [];
  #upgrades: Upgrade[] = [];
  #isRepaired = false;

  constructor(setup: FakeRepoSetup) {
    this.#setup = setup;
    this.issueIsOpen = setup.hasOpenIssue ?? false;
  }

  findSharedPackages() {
    return this.#setup.sharedPackages;
  }

  putOnBranch(upgrades: Upgrade[]) {
    if (this.#setup.installFails) throw new Error("pnpm could not install");
    this.#upgrades = upgrades;
    this.#upgradeBranch = upgrades.map(({ name, to }) => `${name}@${to}`);
    this.#isRepaired = false;
  }

  runChecks() {
    return this.#isRepaired
      ? {
          passed: this.#setup.repair?.checksPass ?? true,
          url: "https://github.example/checks/2",
        }
      : {
          passed: this.#setup.checksPass ?? true,
          url: "https://github.example/checks/1",
        };
  }

  mergeBranch() {
    if (this.#setup.mainMovedOn) throw new Error("main has newer commits");
    this.mainBranch.push(...this.#upgradeBranch);
  }

  startRelease() {
    this.releasesStarted += 1;
  }

  startScoreRun() {
    if (this.#setup.startingScoreRunFails) {
      throw new Error("GitHub could not start the workflow");
    }
    this.scoreRunsStarted += 1;
  }

  hasOpenIssue() {
    return this.issueIsOpen;
  }

  issueMentions(text: string) {
    return [...this.issuesOpened, ...this.issueComments].some((post) =>
      post.includes(text),
    );
  }

  openIssue(body: string) {
    this.issuesOpened.push(body);
    this.issueIsOpen = true;
  }

  commentOnIssue(body: string) {
    this.issueComments.push(body);
  }

  assignIssueToOwner() {
    this.issueIsAssignedToOwner = true;
  }

  closeIssue() {
    this.issueIsOpen = false;
  }

  prepareForRepair() {
    return "/logs/failed-checks.log";
  }

  commitRepair(): RepairChanges {
    this.#isRepaired = true;
    const packageFile = JSON.stringify({
      dependencies: Object.fromEntries(
        this.#upgrades.map(({ name, to }) => [name, to]),
      ),
    });
    return {
      files: [{ path: "src/game.ts", status: "modified" }],
      packageFileBefore: packageFile,
      packageFileAfter: packageFile,
      addedLines: [],
      filesCoveredElsewhere: [],
      ...this.#setup.repair?.changes,
    };
  }

  openPullRequest(body: string) {
    if (this.#setup.repair?.pushFails) throw new Error("the push was refused");
    this.pullRequests.push({
      body,
      comments: [],
      ownerNotifications: [],
      state: "open",
    });
  }

  mergePullRequest() {
    this.#pullRequest.state = "merged";
    this.mainBranch.push(...this.#upgradeBranch, "the repair");
  }

  closePullRequest() {
    this.#pullRequest.state = "closed";
  }

  commentOnPullRequest(body: string) {
    if (this.#setup.repair?.commentingFails) throw new Error("no comment");
    this.#pullRequest.comments.push(body);
  }

  notifyOwnerOnPullRequest(body: string) {
    if (this.#setup.repair?.notifyingFails) throw new Error("no comment");
    this.#pullRequest.ownerNotifications.push(body);
  }

  get #pullRequest() {
    const pullRequest = this.pullRequests.at(-1);
    if (!pullRequest) throw new Error("No pull request is open");
    return pullRequest;
  }
}
