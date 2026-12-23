# Proposal

## Why

The file list shows a number, a name, the folder and a level pill on each row. It does not show why a file matters, and progress is a tick beside the number. The new design makes the reading order a trail of stones: one stone per file shows viewed, current, high risk or skip, and the second line of a row gives the reason from the reading order. A long path stays readable, because the name is cut in the middle and the full path shows in a tooltip, also for a keyboard user.

## What Changes

- Each row of the reading order has a stone, the number, the file name on line one and the reason on line two. A file without a reason shows its folder on line two instead, cut at the start.
- Stones: filled for a viewed file, a ring with a halo for the open file, an amber edge for high risk, a dotted edge for skip. A thin line joins the stones; between two viewed files it has the accent colour.
- The risk word right of the row says "high" or "skip". Medium and low have no word in the row; the open file still shows its level above the page.
- A long name is cut in the middle at 30 characters. A tooltip shows the full path and the reasons. It shows on hover and on keyboard focus, and Escape closes it.
- A card above the rows when the order was written for an older commit (with the list hidden it stands above the file, as before), and a card when there is no reading order, with a button to the skill.
- The head of the list: Reading order and File tree as one segmented switch, Hide on the right, and below them "N of M viewed" with "N high" on the right.
- The list is 360 px wide. Under 1100 px it is 280 px and the reason takes one line; the full reason is in the tooltip.

This change is ready when:

- the 9-file sample with a v1 reading order shows nine rows with stones, reasons and folders, as in the artboard;
- the long-path sample shows names cut in the middle and folders cut at the start, and the tooltip shows the full path on hover and on keyboard focus;
- a merge request with no reading order lists its files in the order of cairn, each with its folder;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- Steps, "Show N more" and the file filter (package 6, `file-list-steps`).
- The file tree view. The design does not draw it yet, so it keeps its look.
- The review at 900 px. The design does not draw it; the list stays hidden under 1200 px until the user shows it, as today.
- Resizing the list.
- Comments as a pill and added or removed lines per file: they only show with `lean="0"`.

## Capabilities

### New Capabilities

- `file-list`: rows, stones, reason or folder, tooltip, the head of the list and its width.

### Modified Capabilities

None. The levels of `reading-order` stay; only the row shows fewer of them (see design.md).

## Impact

- New rule file `src/shared/file-row.ts` with unit tests. New screen part `src/renderer/FileList.tsx` and `src/renderer/file-list.css`. `src/renderer/Review.tsx` uses them for the reading order; the file tree keeps its rows.
- Rows carry `data-path` instead of `title`, because the tooltip replaces the title of the browser. Two tests find a row by `data-path` now.
- The level pill in the row is gone. A test that read `.file .level` reads `.file .risk`.
- No new request to GitLab, nothing new stored, no new dependency.

## Open Questions

- Should medium and low show in the row too? Advice: no, as drawn. They are the common case and would make every row busy; the level of the open file shows above the page.
- Should the folder of a file with a reason show somewhere in the row? Advice: no, as drawn. It is in the tooltip and in the path above the page.
