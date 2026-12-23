# Proposal

## Why

cairn waited for GitLab, also for what this computer already had. With 70 open merge requests, the start screen needed 142 requests and almost 3 seconds. Opening a stored merge request again read everything again before one word was on the screen. In a very large diff, the colors came after 5 seconds.

## What Changes

- The last list of merge requests shows at once, also after a restart. It says that it is stored until GitLab confirms it.
- The list and all its statuses come with two questions instead of one for each merge request.
- A stored merge request opens at once, says that it is stored, and GitLab confirms it after that.
- cairn reads the next files and the first merge requests of the list ahead. It only reads, and it stops first when GitLab is busy.
- All requests share one budget: at most 6 at once, and what the user waits for goes first.
- Pages of hundreds of threads draw only the threads near the screen. The rest keeps its place, its name and its words.
- Colors go to the lines on the screen first.
- `./check` measures all of this, and `npm run measure` prints the table.

This change is ready when:

- every number in design.md keeps its promise, or says why it does not;
- every scenario in `specs/` has a test that passes;
- `./check` passes.

Not in this change:

- New functions, or another look.
- A new dependency, or more access to GitLab than the login has now.
- A new version of the diff library. It sets the lowest time for each frame of a large diff.

## Capabilities

### New Capabilities

- `speed`: what cairn shows before GitLab answers, what it reads ahead, and how much it asks.

### Modified Capabilities

None. The rules of the other screens stay the same.

## Impact

- Main: `budget.ts` (new), `gitlab.ts`, `overview.ts`, `reviews.ts`, `search.ts`, `store.ts`.
- Screens: `near.ts`, `colors.ts` and `diff.worker.ts` (new), and the pages for the list, the conversation, code and Search anything.
- Tests: `tests/speed.spec.ts`, `tests/instant.spec.ts`, `src/main/budget.test.ts` and `src/main/open-first.test.ts` (new).
- The stored list is a row in the existing table `setting`. An older cairn ignores it.

## Open Questions

- May a text search use a file that was read ahead? Now it asks for that file again: at most 2 files, because a test of Search anything expects it. Advice: yes, and change that test.
