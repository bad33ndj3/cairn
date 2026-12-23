# File list

## Sub-features

The reading order beside an open file, in the Files tab only, as a trail of stones. Each row has a stone (filled viewed, a ring around it for the open file, amber edge for high, dotted for skip), the number, the name cut in the middle at 30 characters, and on line two the first reason or else the folder cut at the start. "high" and "skip" stand on the right. The open file has a bold name and no fill; only the row under the pointer has a fill. A tooltip with the full path and the reasons shows on hover and on keyboard focus; Escape closes it. The head has the Reading order / File tree switch, Hide, "N of M viewed" and "N high". Above the rows a card warns when the order was written for an older commit. Without a reading order there is one folded line, "No reading order"; it opens to a text and a button to the skill, and always starts folded. The row rule is `fileRow()` in `src/shared/file-row.ts`; the list is `src/renderer/FileList.tsx`.
 The bar above a file (`.sheet-head`) is a grid: the path in `.bar-line`, what only some files have in `.bar-extra`, and the fixed group `.bar-fixed` (Keys, Open in GitLab, Viewed, next) at the right end. A kind of file hands its own buttons to the bar through `BarTools`.
## How to get to it (user POV)

Open a merge request at 1440 px and click Files, or start reading: the list is 360 px wide. Under 1200 px it is hidden until "Files, 0 of 9 viewed" shows it, and under 1100 px it is 280 px with one line of reason. Tab through the rows to see the tooltip.

## Driving it with Playwright

Call `toFiles(page)` or `openFile(page, name)` from `tests/app.ts` first: the conversation has no list. Rows are `.rail .file[data-path="<path>"]`; the stone is `.stone` with a class `stone-viewed`, `stone-current`, `stone-high`, `stone-skip` or `stone-plain`. The ring of the open file is the `box-shadow` of `.stone-current`; the button has the class `viewed` when its stone stays filled. Line two is `.second.why` or `.second.folder`. The tooltip is `getByRole('tooltip')`. The warning card is `getByRole('status', { name: 'Outdated reading order' })`. The folded line is `.no-order > summary`; click it before you use "Get the skill". The 9-file and long-path samples are in `tests/file-list.spec.ts`.

## Gotchas

The file tree keeps its old rows (the design does not draw it yet). Rows have no `title` any more: the browser's tooltip does not show on focus, so the list draws its own. The tooltip uses `position: fixed` and closes when the list scrolls. "Get the skill" opens the skill on GitHub until Settings has it (package 11).

Above 20 files, use Filter by file name and the three status buttons. The v2 sample in `tests/file-list-steps.spec.ts` has 87 files. Open Files and press Viewed, next. The next step opens, with Show more below its named files. Check “A step names a file that is not changed” and “A file is in no step” for the skipped step warning and the final group. The same test file covers “Group by folder” and “Filter across steps”. The v1 test “Block with steps” still exercises the flat trail.
