# Each repo publishes its mutation score

The check of changed lines (ADR 0004) says nothing about older code. So after every release run on the main branch, a repo measures its **mutation score**: how many of all its mutants the tests catch. `actions/measure-mutation-score` measures it, and `actions/publish-mutation-score` puts it on the repo's `mutation-score` branch, as `mutation-score.json` in the format that a shields.io endpoint badge reads. All five code repos do this. Each repo has its own score, and nothing combines them.

## What counts

- A mutant listed in `exceptions` or `coveredElsewhere` counts neither for nor against the score.
- A mutant that doesn't compile doesn't count, because no test could run with it.
- Unfinished code counts against the score even with a ticket, because its tests are still missing.
- The percentage is rounded down, so 100% means that the tests catch every mutant.
- Files listed in `testedByCommand`, such as the engine's WebAssembly bindings, are part of the same score.
- In a repo with `testsRunInBrowser`, a mutant whose result is unclear is left out and listed in the log, because a browser test sometimes fails for a reason of its own. If more than 5% are unclear, there is no score.

## How it runs

- It is a workflow of its own that starts when the release workflow ends, whatever its result. No release waits for it or fails with it.
- After an automatic upgrade, `package-upgrades/` starts the score run itself. GitHub starts none when its own token started the release, which a trial confirmed.
- If merges come faster than runs, a run that is waiting gives way to a newer one. Each run measures the newest commit.
- `cargo-mutants` tries every mutant each time, which takes a few minutes. Stryker tries only the mutants whose own code or tests changed, and keeps the other results in GitHub's cache. Without them, such as after a week without a merge, it tries every mutant.
- An upgrade of any package, shared or not, makes the next run try every mutant too, because Stryker can't tell which results a package changes. The saved results belong to one `pnpm-lock.yaml`, so this holds whoever upgrades, and the runs after a failed one still start from nothing. A change to `mutation-checks/` does the same.
- Mutants that ran out of time are tried again in the next run, in case a database was only slow.
- A missed mutant of code that runs once, when its file loads, is tried again whenever any test is added or edited. Stryker can't tell which tests cover such code, and would otherwise keep the old result for good.
- The job that runs the repo's code can't write to the repo. A second job, which runs none of it, publishes the score.
- A failed run leaves the last score in place.

## The website

The website's tests run in a browser, where every mutant takes much longer: trying all 2,228 takes about 2.7 hours of machine time, measured on one part of ten on 2026-12-27. So the website uses `actions/measure-browser-mutation-score` instead:

- The **baseline** tries every mutant, split evenly over ten machines, and combines their results. It is refused when a part is missing or the parts don't add up to all the mutants.
- After that, each run tries only the mutants whose own code or tests changed, on one machine.
- A missed mutant is tried again only when a new or edited test reaches it. Some browser tests end while a page is still loading, so on a slower machine they reach more code. Stryker takes that for new coverage, and one run with no changes spent 20 minutes on it.
- For code that runs once, that is any new or edited test. The website has 38 missed mutants of that kind, and any test could catch each of them. A run with nothing changed took 1.5 minutes on 2026-12-28.
- A mutant that was missed before, in a file that didn't change, runs only the tests that are new, edited or didn't reach it before, because the others already passed with it. For a merge that added or edited 19 tests, this cut the run from 37 minutes to 10, with the same results.
- After a package upgrade, it also tries the mutants in the source files that import the package. A file that imports one of those has tests of its own, and every test runs on every upgrade anyway. An upgrade of a package that no source file imports, such as Vite, Vitest or the domain package, adds nothing.
- There is a new baseline when `mutation-checks/` changes, when the saved results are gone, or when someone starts the run by hand and asks for every mutant.

## Considered Options

- **A sample of the website's mutants after each merge**: rejected. It would only estimate the score, and would cost the same after every merge, however small.
- **A new website baseline after every package upgrade**: rejected. The website's packages change about once a day.
- **Try the website mutants covered by tests that use an upgraded package**: rejected. Nearly every page test loads the helper that reads the domain's contracts, so each new domain version would mean a new baseline.

- **A job in the release workflow**: rejected. A slow or failed score would hold up the next release or mark this one as failed.
- **Stryker's own dashboard**: rejected. It would need an account and a key, and doesn't read `cargo-mutants`.
- **Commit the score to the main branch**: rejected. Every merge would cause another commit, and another release.

## Consequences

- An incremental score can be out of date: Stryker doesn't notice when a change in one file affects a mutant in another, or when a test's helpers change. An old test that starts to catch a missed mutant for such a reason isn't run with it again. The next upgrade corrects it. For the website, the next baseline does.
- The log of a score run lists the mutants that the tests miss, and the repos are public.
