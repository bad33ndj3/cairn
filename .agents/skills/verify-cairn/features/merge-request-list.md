# Merge request list

## Sub-features

The start screen shows the merge requests as rows of 48 px on two lines: the title, and below it `project!number · author`, risk, viewed files and the next step in bold. The face of the author, one status and the age stand in columns. A small icon of numbered steps after the author (`.mr-order`) says that the description has a reading order; it and the risk come from one `orderOf()`. The usual steps ("Start reading", "Open", "Merge") are only for a screen reader and in the tooltip of the row.

The groups follow the status and whose turn it is: "Ready to merge", "Yours to fix", "Waiting for your review", "Waiting for others", "Updates from bots" and the drafts. `arrange()` in `src/shared/overview.ts` decides the group and the order, for the window and for what main reads ahead. Reviews that the user began come first, a failed pipeline or a conflict last. The last two groups start folded; a folded group says which statuses are in it.

A heading says how many need you. A scope switch (All, To review, Mine) and four status filters with counts sit above the list. A project picker shows only with more than one project. Group heads stay in place while their rows scroll, and fold. Up and down move through the rows, Enter opens. The place in the list stays while a merge request is open. When GitLab does not answer, a line above the list says how old the list is.
The list is at most 1200 px wide, with any number of rows. Without room on the second line, the number (`.mr-ref`) stays whole and the author (`.mr-by`) is cut first. An empty list has the title "Nothing waits for you" (`.list-empty`).
## How to get to it (user POV)

Sign in and look at the start screen. Press down in the field to go into the list.

## Driving it with Playwright

Run `npm run test:app -- tests/merge-request-list.spec.ts`. The [list tests](../../../../tests/merge-request-list.spec.ts) fill the fake with `fifty()` (50 merge requests in 14 projects, the first title as long as `width`) or `inOneProject()` from `tests/fake-gitlab.ts`. Pipeline, conflict and threads are only on the merge request on its own, as in GitLab: the status shows after `overviewStates()`.

## Gotchas

Only the sample merge request !12 can be opened in the fake; set `s.reviewers` to put it in the list. Below 860 px the dots of the viewed files hide. The scroller is `main.start`, not the page. Titles and project names are text of others: shown as text only.

While the pointer or the focus is on a row, no row moves or hides. A test that waits for a new order moves the pointer away first. `everyGroup()` in the tests fills every group.

“Overlapping refreshes” holds the reviewer request for !30 while a focus event loads a list without it.

Run `npx vitest run src/main/overview.test.ts` for an expired login and a rate limit while loading statuses.

Use the search field in the band to filter or open a link. “Progress after reading” marks three files, returns to the list and checks the dots and risk count. Sign out uses the labelled exit icon beside search.
