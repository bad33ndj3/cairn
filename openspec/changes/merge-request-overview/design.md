# Design

## Context

See proposal.md for why. What exists now:

- `src/main/gitlab.ts` asks GitLab through one `get()`, with at most 6 requests at once and a wait after a 429. `list()` reads every page of a list, and one failed page fails the list. `me()` knows the signed-in user.
- The OAuth login asks for the scope `api`, so it can read lists of merge requests and projects.
- `src/main/store.ts` keeps per merge request the snapshot, the viewed files (`viewed`), the last review (`review`) and the recent list. Only main opens the database.
- `Start.tsx` shows the sign-in, the field for a link and the recent list. Choices such as the code layout live in `localStorage` of the window.
- `tests/fake-gitlab.ts` answers for one merge request only. It has no lists of merge requests or projects.
- The window asks; main never pushes, except for updates. A screen looks for news by asking again.

## Goals / Non-Goals

**Goals:** a list that is there within 2 seconds for a user with 30 open merge requests, grouping rules that are plain functions with tests, and no request for a project the user did not choose.

**Non-Goals:** a cache of the list on disk, a webhook or push from GitLab, and a new dependency.

## Decisions

### 1. Two lists for the first groups, not one per project

The first two groups need no project choice. Main asks two lists of [open merge requests](https://docs.gitlab.com/api/merge_requests/#list-merge-requests) on all of gitlab.com:

- `merge_requests?scope=all&state=opened&reviewer_id=<me>` for "Waiting for your review".
- `merge_requests?scope=created_by_me&state=opened` for "Your merge requests".

Each item already holds the title, number, project, author, reviewers, draft state, the time of the last change and the description. The description gives the risk, through `readingOrder()` in `src/shared/reading-order.ts`.

One list per chosen project was the other option. It needs a project choice before anything shows, and it asks many more pages.

### 2. The reviewer state decides "Waiting for your review"

The list does not say whether the user reviewed. Per merge request in the first list, main asks [its reviewers](https://docs.gitlab.com/api/merge_requests/#get-single-merge-request-reviewers), which holds a state per reviewer such as `unreviewed`, `reviewed`, `requested_changes` and `approved`.

- `unreviewed` or `review_started`: "Waiting for your review".
- `reviewed` or `requested_changes`, with a newer commit than the review that cairn stored: "Waiting for your review" again. Without a stored review, it goes to "Waiting for the author" in the second part.
- `approved`: not in the list.

These calls go through `get()`, so at most 6 run at once. The rules are one function in `src/shared/overview.ts`, tested with invented merge requests.

### 3. Next step and progress from what cairn already stores

"Continue, 8 files left" uses the `viewed` table and the file count in `recent`. "Look at 3 new commits" uses the stored `review`. A merge request that was never opened in cairn gets "Start reading". Main adds these to each item before it answers, so the window never reads the store.

### 3b. The merge state comes from the merge request itself

The list of merge requests often says `unchecked` in `detailed_merge_status`. GitLab only checks a merge request when someone asks for it on its own ([merge status](https://docs.gitlab.com/api/merge_requests/#merge-status)). So main asks each own merge request on its own, also 6 at a time, and only then says "Merge". The tool mrdash of the same owner learned this first.

### 4. Chosen projects are stored in main

The chosen projects are a new table `setting` in SQLite with a key and a JSON value, so later settings fit too. Searching a project uses [the projects list](https://docs.gitlab.com/api/projects/#list-all-projects) with `membership=true`, `simple=true` and `search=`. The project choice is used for the filter and for "No reviewer yet" in the second part.

`localStorage` was the other option. Then main could not know which projects to ask, and the first setup could not continue after a restart.

### 5. One new question for the window

The preload gets `overview()` and `projects(search)`, plus `chooseProjects(ids)`. `overview()` answers with the groups, the time of the check, and the projects that did not answer. The window asks it when the start screen opens, when the window gets focus, and every 5 minutes while the start screen is open. It never asks while a review is open.

### 6. The fake GitLab learns lists

`tests/fake-gitlab.ts` gets several merge requests in its state, the two list paths, the reviewers path for each, and a projects list. The existing single merge request stays the first one, so the old tests keep working.

## Risks / Trade-offs

- [Many merge requests as reviewer make many reviewer calls] → Only the first list needs them, 6 at a time. The window shows the list without states first, and fills the groups when the calls are done.
- [The list on all of gitlab.com can hold merge requests from projects the user forgot] → That is wanted: the user is the author or a reviewer. The spec says so in "Turn off a project".
- [A reviewer state that GitLab adds later] → An unknown state counts as "Waiting for your review", so nothing disappears.
- [Text from others in titles and descriptions] → It is shown as text only, as everywhere in cairn.

## Migration Plan

The `setting` table is created when it is missing, as the other tables are. An older cairn ignores it. Nothing to roll back.

## Measured

`overview()` with 50 merge requests to review and 20 of the user's own, on a fake GitLab that waits 100 ms per request: 1,444 ms on Linux in the sandbox. That is 1 request for the user, 2 lists at once, then 50 reviewer calls and 20 merge states, 6 at a time. Proof: the last test in `src/main/overview.test.ts`.

The owner sometimes has 50 merge requests. On gitlab.com a request takes longer than 100 ms, so a check can take a few seconds. So the window keeps the last list while a review is open, and shows it at once when the user comes back, with "Checking GitLab…". Only the first start waits. If that is too slow, one [GraphQL](https://docs.gitlab.com/api/graphql/) query can give all reviewer states at once, as mrdash does; that needs the login to allow the GraphQL address too.

That is built now, and the last list is stored: see `openspec/changes/instant-and-smooth/design.md`. With the same 70 merge requests, a check takes 2 or 3 requests. The way above stays for a GitLab that does not answer that question.
