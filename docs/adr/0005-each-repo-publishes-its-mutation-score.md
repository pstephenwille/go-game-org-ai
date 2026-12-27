# Each repo publishes its mutation score

The check of changed lines (ADR 0004) says nothing about older code. So after every release run on the main branch, a repo measures its **mutation score**: how many of all its mutants the tests catch. `actions/measure-mutation-score` measures it, and `actions/publish-mutation-score` puts it on the repo's `mutation-score` branch, as `mutation-score.json` in the format that a shields.io endpoint badge reads. All five code repos do this. Each repo has its own score, and nothing combines them.

## What counts

- A mutant listed in `exceptions` or `coveredElsewhere` counts neither for nor against the score.
- A mutant that doesn't compile doesn't count, because no test could run with it.
- Unfinished code counts against the score even with a ticket, because its tests are still missing.
- The percentage is rounded down, so 100% means that the tests catch every mutant.
- Files listed in `testedByCommand`, such as the engine's WebAssembly bindings, are part of the same score.

## How it runs

- It is a workflow of its own that starts when the release workflow ends, whatever its result. No release waits for it or fails with it.
- After an automatic upgrade, `package-upgrades/` starts the score run itself. GitHub starts none when its own token started the release, which a trial confirmed.
- If merges come faster than runs, a run that is waiting gives way to a newer one. Each run measures the newest commit.
- `cargo-mutants` tries every mutant each time, which takes a few minutes. Stryker tries only the mutants whose own code or tests changed, and keeps the other results in GitHub's cache. Without them, such as after a week without a merge, it tries every mutant.
- An upgrade of any package, shared or not, makes the next run try every mutant too, because Stryker can't tell which results a package changes. The saved results belong to one `pnpm-lock.yaml`, so this holds whoever upgrades, and the runs after a failed one still start from nothing. A change to `mutation-checks/` does the same.
- Mutants that ran out of time are tried again in the next run, in case a database was only slow.
- The job that runs the repo's code can't write to the repo. A second job, which runs none of it, publishes the score.
- A failed run leaves the last score in place.

## The website's score is an estimate

The website has 2,228 mutants, and its browser tests are slow. Trying all of them would take about 2.5 hours of machine time, after every upgrade too, and its packages change about once a day. So the owner chose a sample. Where `testsRunInBrowser` is set in `mutation-testing.json`:

- A run tries 300 mutants, which takes about 20 minutes. The badge says "about", because the score of all mutants can be about 4 points higher or lower.
- Every mutant is as likely to be in the sample as any other. This differs from the sample that checks a pull request (ADR 0004), which gives small files a larger share to find more gaps.
- The choice depends only on the mutant itself: its file, place and change. So a file that didn't change keeps its mutants in the sample, and the score doesn't move because of a change elsewhere.
- No result is kept from an earlier run, so an upgrade needs nothing extra.
- Browser tests are sometimes unreliable, and fail without the mutant too. Such a mutant is left out of the score and listed in the log. If more than a tenth are unclear, the run fails and the last score stays.
- It runs only on GitHub, because it breaks the files in place.

## Considered Options

- **Try all of the website's mutants**: rejected. It takes too long and uses too many resources for a number that nothing waits for.

- **A job in the release workflow**: rejected. A slow or failed score would hold up the next release or mark this one as failed.
- **Stryker's own dashboard**: rejected. It would need an account and a key, and doesn't read `cargo-mutants`.
- **Commit the score to the main branch**: rejected. Every merge would cause another commit, and another release.

## Consequences

- Tests added only for the mutants that the website's log lists would raise its score more than they raise the share of all mutants caught.
- An incremental score can be out of date: Stryker doesn't notice when a change in one file affects a mutant in another, or when a test's helpers change. The next upgrade corrects it.
- The log of a score run lists the mutants that the tests miss, and the repos are public.
