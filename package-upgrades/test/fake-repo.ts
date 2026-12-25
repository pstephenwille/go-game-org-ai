import type { Repo, SharedPackage, Upgrade } from "../src/repo.ts";

interface FakeRepoSetup {
  sharedPackages: SharedPackage[];
  checksPass?: boolean;
  installFails?: boolean;
  hasOpenIssue?: boolean;
  mainMovedOn?: boolean;
}

/** Records what a person would see on GitHub after an upgrade. */
export class FakeRepo implements Repo {
  readonly mainBranch: string[] = [];
  readonly issuesOpened: string[] = [];
  readonly issueComments: string[] = [];
  releasesStarted = 0;
  issueIsOpen: boolean;
  readonly #setup: FakeRepoSetup;
  #upgradeBranch: string[] = [];

  constructor(setup: FakeRepoSetup) {
    this.#setup = setup;
    this.issueIsOpen = setup.hasOpenIssue ?? false;
  }

  findSharedPackages() {
    return this.#setup.sharedPackages;
  }

  putOnBranch(upgrades: Upgrade[]) {
    if (this.#setup.installFails) throw new Error("pnpm could not install");
    this.#upgradeBranch = upgrades.map(({ name, to }) => `${name}@${to}`);
  }

  runChecks() {
    return {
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

  hasOpenIssue() {
    return this.issueIsOpen;
  }

  openIssue(body: string) {
    this.issuesOpened.push(body);
    this.issueIsOpen = true;
  }

  commentOnIssue(body: string) {
    this.issueComments.push(body);
  }

  closeIssue() {
    this.issueIsOpen = false;
  }
}
