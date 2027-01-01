# Speed

## Sub-features

What this computer has shows before GitLab answers: the last list, a stored merge request, the next files. Until GitLab confirms it, the status bar says “Stored version”. After that `.status-bar .sb-check` has `data-check="confirmed"`, which is what the start probe waits for. Long pages draw only the threads near the screen, and the lines on the screen get their colors first. `./check` holds every wait to a limit.

## How to get to it (user POV)

Sign in, open the parcel link, go back and close cairn. Start it again: the list and the merge request are there at once. Go through the files with v.

## Driving it with Playwright

`tests/speed.spec.ts -g 'heavy: back to a tab'` measures the way back to a [tab](tabs.md), and what five tabs ask in five minutes. Run `npm run test:app -- tests/instant.spec.ts` for what the user sees, and `npx vitest run src/main/budget.test.ts src/main/open-first.test.ts` for what goes to GitLab. `s.wait = 100` makes the fake wait for each request, `s.hold` holds back a path, and `s.graphql = true` lets it answer the two questions for the list.

Run `npm run measure` for the table: 15 runs or more for each number, with [invented loads](../../../../tests/load.ts). It writes `out/measure/`. For one part, build with `CAIRN_CHECK=1 npm run build` and run `CAIRN_MEASURE=1 npx playwright test tests/speed.spec.ts -g 'heavy: the conversation'`.

## Gotchas

Without `s.graphql` the fake knows no GraphQL, and cairn asks the plain lists. A window that nobody draws gets one frame per second, so the measurement checks the frame rate first. Compare two versions one after the other: other work on the computer changes the numbers, so each line has the load.

A thread that is not drawn has `data-later`. It has the name and the words, but no buttons. Scroll to it first.

At most 2 files are read ahead. On a page that is hidden, nothing is.
