# Proposal

## Why

The overview on the start screen shows each merge request as a card of three lines. With 50 open merge requests the user scrolls a long way, and the next step hides in the middle of each card. The new design shows the list as rows of 40 px on one line, with the next step as the bold column, one status per row, and a few filters on top.

## What Changes

- Each merge request is one row of 48 px (`size-list-row-double`): the title on a line of its own, and below it `project!number · author`, risk, viewed files and the next step. The face of the author, one status and the age stand in columns. A long title is cut, so the status always stays on the row.
- One status per row, chosen by the order of RULES.md: Ready to merge, Pipeline failed, Conflict, Waiting for approval, Open threads, Pipeline running, Draft. An icon pairs with the word.
- A heading that says how many merge requests need the user.
- A scope switch (All, To review, Mine) and four status filters with counts (Ready to merge, Blocked, Waiting for approval, Open threads). Blocked is a failed pipeline or a conflict. A filter with zero stays visible.
- A project picker that can search, only when the list holds more than one project.
- Groups with heads that stay in place while their rows scroll, and that fold. "Waiting for the author" shows as its own group.
- Up and down move from row to row, also from the field above the list. Enter opens.
- The scope, the filter, the project, the folds and the scroll position stay when the user opens a merge request and comes back.
- When GitLab does not answer or asks to wait, a line above the list says so with the age of the list. The last list stays, and cairn tries again a bit later each time.
- "Recently opened" uses rows of the same height.
- Main asks each merge request of the list on its own for its pipeline, conflicts and merge state, after the list. The list of GitLab does not have the pipeline.

This change is ready when:

- 50 rows in 14 projects scroll with the group heads in place, and each row is 40 px high;
- scroll position and folds are the same after opening a merge request and coming back;
- one project hides the picker;
- a title of 120 characters does not push the next step off the row;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- The size column, sorting and grouping by project. They only show with `lean="0"` in the design (BUILD.md section 1).
- "No reviewer yet". It needs the projects the user chose, which come with the settings (package 11).
- Separate columns for threads, approvals and the pipeline. The design draws them; RULES.md and APP.md ask for one status per row, so the row shows that one status.
- Key hints on the screen (↑ ↓ Move, ↵ Open). They only show with `lean="0"`.
- Merging from the list. "Merge" still opens the merge request.

## Capabilities

### New Capabilities

- `merge-request-list`: the rows, status, filters, picker, groups and keyboard of the list.

### Modified Capabilities

None. The change `merge-request-overview` still holds `overview`. Its scenario "Own merge request is ready" no longer says that this is the only row with a colour: the status words have their colour now.

## Impact

- One more request per merge request in the list, after the list: `GET /projects/:id/merge_requests/:iid`, 6 at a time. With 50 merge requests and 100 ms per request that takes about 1 second, and the rows show before it.
- New window tests in `tests/merge-request-list.spec.ts`. The fake GitLab gets `fifty()` (50 merge requests in 14 projects) and `inOneProject()`.
- No write to GitLab, nothing new stored on disk, no new dependency.

## Open Questions

- The lean build page draws no scope switch and no filters, but BUILD.md (sections 3 and 4) and DIRECTION.md ask for them. Advice: keep them as built; they replace the sort and the group by project of the full design.
- Threads, approvals and pipeline as three columns, or one status? Advice: one status, as built. A later change can add the columns if one word is not enough.
