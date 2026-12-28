# Repos upgrade shared packages themselves

Repos pin exact versions of the org's packages, such as a domain package or an engine, so that a build never changes on its own. Upgrading by hand let them drift: one repo fell six minor versions behind before anyone noticed. So publishing a shared package now starts an upgrade in every repo that installs it. Each repo puts the newest versions on a branch, runs its own checks there, and merges and releases them if they pass.

When the checks fail, the new version stays published, the other repos keep it, and the failing repo stays on the versions it has. An issue says what failed, and an agent tries to repair the repo before the owner has to (ADR 0003).

## Considered Options

- **No repo upgrades until all of them pass**: rejected. One failing repo would hold back the rest, and it ties together services that were split so that each can be deployed alone.
- **Rolling every repo back when one fails**: rejected for the same reason.
- **Renovate or Dependabot**: rejected for the org's own packages. They look for versions on a schedule and need their own access to the registry, while publishing already knows the moment a version exists.
- **Version ranges instead of pins**: rejected. The version in use would depend on when a repo was last built, and a break would surface in an unrelated change.

## Consequences

- Repos match within minutes of a release, unless an open issue says why not.
- After a breaking contract change, an upgraded service and one still waiting may disagree. Contract changes should add the new form before removing the old.
- An upgrade reaches the live site with nobody reviewing it, so it is only as safe as the repo's checks.
- Repos call `actions/upgrade-shared-packages` and `actions/start-package-upgrades` at `main` rather than at a tag. Pinning them would bring back the drift they exist to end, so a change to either reaches every repo as soon as it merges.
- A repo may require its checks on the main branch, so that GitHub refuses a merge without them. GitHub doesn't count checks that `workflow_dispatch` started, which is the only way an upgrade can start them. So once they pass, the upgrade records the required ones as statuses on its commit, and its workflow needs the permission `statuses: write`. GitHub can't exempt the workflow's token in a repo of a personal account.
- One token, the secret `GO_GAME_CI_ACTIONS` in each publishing repo, can start workflows in the repos that upgrade. Upgrades stop starting when it expires.
