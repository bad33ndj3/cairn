# Design

## Start with the existing app

Keep the npm lockfile, Vitest rules, Playwright tests and fake GitLab.
Setup installs local OpenSpec and downloads Electron before going offline.
The quick check discovers tests without opening a window. The full check
adds the existing app build and tests. Compare the generated reading-order
script in the output folder so a check cannot overwrite someone's edits.

## Separate runs

Use a private temporary parent per test run and a fresh profile per review.
Reuse that profile only for its restart. Only local sign-in uses a free
callback port. The production callback stays fixed. Intercept the clipboard,
browser, and outside fetches at the desktop boundary. Keep real storage and
the real app controls.

Base the nine reading stops on the parcel sample. Keep the image as a
repository asset and include a long page and wrapped code. Use scrollable
files so there is room to compensate for the offline banner. The app now
supports writing. The offline review permits only GET. Separate tests check
writes requested through the window against the fake.

## Staying up to date

[Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference)
of GitHub opens the pull requests. It needs no other service and no token.
`.github/dependabot.yml` holds the rules:

```text
Monday 06:00 ─▶ packages: small updates, at least 7 days old ─▶ one pull request
              ─▶ a big version, at least 30 days old           ─▶ one pull request each
              ─▶ Electron, no waiting                           ─▶ its own pull request
              ─▶ actions of GitHub, at least 7 days old        ─▶ one pull request
never         ─▶ @pierre/diffs and Shiki: by hand
```

- A week of waiting: a stolen package is mostly found and removed within days.
- Electron does not wait. It brings the security fixes of Chrome. It stays at 44 until
  [a window can get another size on a second screen of a Mac](https://github.com/electron/electron/issues/55518) in a newer one.
- cairn has code around `@pierre/diffs`, and the viewer picks the Shiki it works
  with. GitHub does not run the speed tests, so a pull request cannot
  show that a new viewer is as fast. A person moves these two.
- `@types/node` follows the Node.js inside Electron, so its big versions are skipped.
- `.npmrc` turns off the scripts that a package may run at install. No package
  needs one today: Electron downloads its program at first use, which `./setup` does.

The window tests on Linux cover the screens and so most packages. They do not
cover the packaged app, the Intel build, the speed, or what only macOS does.
The Mac jobs of a release, and their rehearsal "Disk image", are the first to show the last two.

## Proof and cost

Keep [Playwright](https://playwright.dev/docs/test-reporters) evidence outside
the temporary parent. Resolve scenarios by capability and name so archiving
does not break the map. Only dark is available in the app. Check token values
for all themes and use the normal text color on highlighted code words.

Every update of a pull request gets the quick checks and the window tests on
Linux, in twelve parts at once. Each part runs one window at a time. Two at a
time gave little speed on a computer of GitHub, and a test that measures time
came close to its limit. Playwright deals out single tests, so the parts take
about as long. A draft that becomes ready has the same commit, so nothing runs
again.

Why twelve: GitHub runs at most 20 jobs of one account at the same time on the
Free plan ([limits](https://docs.github.com/en/actions/reference/limits)), and
there are often 3 to 5 pull requests. One run with sixteen parts has 18 jobs.
On 23-12, five pull requests were pushed within three minutes with sixteen
parts. Exactly 20 jobs ran at the same time for four minutes, a job waited up
to 111 seconds for a computer, and the runs took 141 to 199 seconds, 179 on
average. Alone, such a run took 97 to 103 seconds.

A part costs 26 seconds besides its tests, so more parts are more work, and the
last job waits in the same line. The seconds for a run, as average and slowest,
worked out from the measured times (588 seconds of tests, the slowest part 1.3
times the mean, 7 seconds to get a free computer). For the five real pushes
this gives 157 and 200 with sixteen parts, so it is about right:

| Parts | Jobs | Alone | Two, 30 s apart | Three, 30 s apart | The five real pushes |
| --- | --- | --- | --- | --- | --- |
| 16 | 18 | 91 | 111, 131 | 142, 157 | 157, 200 |
| 12 | 14 | 107 | 127, 147 | 136, 148 | 139, 172 |
| 8 | 10 | 139 | 139, 139 | 152, 179 | 147, 180 |
| 6 | 8 | 171 | 171, 171 | 171, 171 | 171, 171 |

Twelve is 16 seconds slower alone, and the fastest from three pull requests on.
Eight is 48 seconds slower alone and never clearly faster than twelve.

The speed tests are not in there: on a shared
computer the times differ too much. They run in `./check` on a computer of a developer. A release tests on a Mac
only what needs one: `npm run test:release`. "Disk image" in Actions does the
same for a branch.
Use [concurrency](https://docs.github.com/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
to cancel old runs. The repository owner requires `Quick` and
`Window tests (Linux)` before merge.

## Workflows that others can change

A pull request can change the workflows, and so can every agent. Tests in
`src/main/release-feed.test.ts` keep the rules that must not slip:

- Every workflow starts with read rights. Only the publish job of the release may write.
- No workflow runs for a pull request with the rights of main (`pull_request_target`).
- Every action is one of GitHub, at a
  [full commit hash](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions).
  A tag can move to other code, a hash cannot.
- A step reads a name from its environment, and never as
  [text in its shell line](https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks).
- The build of a release uses no cache. Every package comes from npm and is checked against the lock file.

On GitHub a forgotten `test.only` fails the run. Without that, all twelve parts
pass with one test.
