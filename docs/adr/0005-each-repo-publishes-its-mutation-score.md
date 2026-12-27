# Each repo publishes its mutation score

The check of changed lines (ADR 0004) says nothing about older code. So after every release run on the main branch, a repo measures its **mutation score**: how many of all its mutants the tests catch. `actions/measure-mutation-score` measures it, and `actions/publish-mutation-score` puts it on the repo's `mutation-score` branch, as `mutation-score.json` in the format that a shields.io endpoint badge reads. The engine, Players, Gameplay and the Help Bot do this. Each repo has its own score, and nothing combines them.

## What counts

- A mutant listed in `exceptions` or `coveredElsewhere` counts neither for nor against the score.
- A mutant that doesn't compile doesn't count, because no test could run with it.
- Unfinished code counts against the score even with a ticket, because its tests are still missing.
- The percentage is rounded down, so 100% means that the tests catch every mutant.
- Files listed in `testedByCommand`, such as the engine's WebAssembly bindings, are part of the same score.
- A repo with `testsRunInBrowser` gets an error instead of a score, because its check tries only a sample.

## How it runs

- It is a workflow of its own that starts when the release workflow ends, whatever its result. No release waits for it or fails with it.
- After an automatic upgrade, `package-upgrades/` starts the score run itself. GitHub starts none when its own token started the release, which a trial confirmed.
- If merges come faster than runs, a run that is waiting gives way to a newer one. Each run measures the newest commit.
- `cargo-mutants` tries every mutant each time, which takes a few minutes. Stryker tries only the mutants whose own code or tests changed, and keeps the other results in GitHub's cache. Without them, such as after a week without a merge, it tries every mutant.
- An upgrade of any package, shared or not, makes the next run try every mutant too, because Stryker can't tell which results a package changes. The saved results belong to one `pnpm-lock.yaml`, so this holds whoever upgrades, and the runs after a failed one still start from nothing. A change to `mutation-checks/` does the same.
- Mutants that ran out of time are tried again in the next run, in case a database was only slow.
- The job that runs the repo's code can't write to the repo. A second job, which runs none of it, publishes the score.
- A failed run leaves the last score in place.

## Considered Options

- **A job in the release workflow**: rejected. A slow or failed score would hold up the next release or mark this one as failed.
- **Stryker's own dashboard**: rejected. It would need an account and a key, and doesn't read `cargo-mutants`.
- **Commit the score to the main branch**: rejected. Every merge would cause another commit, and another release.

## Consequences

- An incremental score can be out of date: Stryker doesn't notice when a change in one file affects a mutant in another, or when a test's helpers change. The next upgrade corrects it.
- The log of a score run lists the mutants that the tests miss, and the repos are public.
