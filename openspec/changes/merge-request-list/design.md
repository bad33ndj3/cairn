# Design

## Context

- `src/main/overview.ts` asks two lists of open merge requests, the reviewers of each in the first list, and each own merge request on its own for its merge state. It answers in about 1.5 s for 70 merge requests on a fake GitLab with 100 ms per request (`src/main/overview.test.ts`).
- `src/renderer/Overview.tsx` keeps the last list in memory while a review is open, and shows it at once when the user comes back.
- The status bar of package `app-frame` already says "GitLab does not answer. cairn keeps trying." for a failed check.

## Decisions

### 1. The status comes after the list

The [list of merge requests](https://docs.gitlab.com/api/merge_requests/#list-merge-requests) has `draft`, `has_conflicts` and `blocking_discussions_resolved`, but no pipeline, and its `detailed_merge_status` often says `unchecked`. A [single merge request](https://docs.gitlab.com/api/merge_requests/#get-single-mr) has `head_pipeline` and a checked `detailed_merge_status`.

So the window asks `overviewStates()` right after `overview()`. Main asks each merge request of the last list on its own, through the same `get()` with at most 6 requests at once, and answers one status per merge request. The rows show at once; the status fills in about a second later. The last states stay on the screen until the new ones are there.

Asking inside `overview()` was the other option. It adds 50 requests to the list and takes it past the 2 seconds that `merge-request-overview` promised.

### 2. One status, in the order of RULES.md

`statusOf()` in `src/shared/overview.ts` takes what one merge request says and gives the first status that fits:

| Status | When |
| --- | --- |
| Ready to merge | `detailed_merge_status` is `mergeable` |
| Pipeline failed | `head_pipeline.status` is `failed` |
| Conflict | `has_conflicts`, or the status is `conflict` |
| Waiting for approval | the status is `not_approved` |
| Open threads | `blocking_discussions_resolved` is false, or the status is `discussions_not_resolved` |
| Pipeline running | the pipeline is created, pending, running or waiting, or the status is `ci_still_running` |
| Draft | `draft`, or the status is `draft_status` |

GitLab names [one reason](https://docs.gitlab.com/api/merge_requests/#merge-status) in `detailed_merge_status`. So "Waiting for approval" can hide behind another reason of GitLab, such as `need_rebase`. The [approvals call](https://docs.gitlab.com/api/merge_request_approvals/#for-a-merge-request) would say it for sure, at the cost of one more request per merge request. Not now.

A status that cairn does not know, or a merge request that did not answer, shows no status. It is never shown as ready.

### 3. Filters count what the scope and the project leave

The counts follow the scope, the project and the search, but not the status filter itself, so the user sees what each filter would show. Blocked is Pipeline failed plus Conflict. Pipeline running and Draft have no filter.

### 4. The place stays in memory

The scope, the filter, the project, the folds and the scroll position live in one object in `Overview.tsx`, next to the last list. Signing out clears them. The scroll position is set again when the list mounts with the last list.

### 5. Group heads stick to the edge of the window

`.start.home` has 16 px padding on top. A sticky head with `top: 0` stops 16 px under the edge, with rows showing above it. The head uses `top: calc(-1 * var(--space-16))`.

### 6. The line above the list

For `offline` and `too-many` the line says "GitLab does not answer." or "GitLab asks cairn to wait.", then "The list is from 3 min ago." and "cairn tries again by itself.". The bar says the same in a few words and says it out loud; the line is not a live region, so nothing is said twice. After a failure the next try waits `pauseAfter()` of `src/shared/watch.ts` (30 s, doubling to 5 min), or longer when GitLab asks.

### 7. Two lines, and groups that follow the status (2026-12-24)

Rows on one line cut a title after about 25 letters in a window of 1000 px, and the title is how the user knows the work. So the title has its own line, and a row is 48 px instead of 40. About 10 rows fit where 15 did, and the groups put the ones that matter there.

`sectionOf()` and `arrange()` in `src/shared/overview.ts` decide the group and the order. The window and main use the same function, so what cairn reads ahead is what stands on top. The groups of `groupOf()` stay: they say who has to act.

- A failed pipeline or a conflict of somebody else stays with the reviews. The user can still read it, so the heading counts it. It comes after the reviews that are fine.
- GitLab does not say in the lists who is a bot, so the username does: `renovate-bot`, `dependabot[bot]`. A bot with another name stands between the people. The other way round costs more: a person in a closed group.
- What stands still under the pointer or the focus is the place of a row and the status that a filter looks at. The words of the status are always the newest.

### 8. Faces come with the lists

The question to GraphQL has `avatarUrl` of the author, and the plain lists have `avatar_url`. Both go to `faces.hear()`. That is one point per list of 250 more, and no request more.

## Measured

`overviewStates()` for 50 merge requests in 14 projects, 100 ms per request on the fake: 985 ms, at most 6 requests at once (`src/main/overview.test.ts`). `overview()` for 70 merge requests: 1,532 ms, unchanged.

## Risks / Trade-offs

- [One request per merge request on every check] → Only on the start screen, every 5 minutes and on focus, as the list itself. 6 at a time.
- [GitLab names one reason only] → "Waiting for approval" can be missing for a merge request that also needs a rebase. The row then shows no status or a lower one; it never shows ready.
- [Titles and project names of others] → Shown as text only.
