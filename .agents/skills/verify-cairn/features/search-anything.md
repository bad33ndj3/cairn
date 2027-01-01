# Search anything

## Sub-features

Cmd+K (Ctrl+K on Linux) opens one window for an action, a recent merge request, a changed file or words in all changed files. Arrows choose, Enter does it. A text result opens its file at the line, with the Cmd+F bar on the same words. With [tabs](tabs.md) on, the open tabs are a group of their own, "Open tabs": the first one while the field is empty. Typed words also find Settings, each part of it, its choices, "Check for updates" and, with two accounts, "Switch to @name". From a review, Settings lies over it and "Back to the review" returns. After a file or a text result, Back (`b`) returns to the same place in the page before it.

## How to get to it (user POV)

Open the parcel link. Press Cmd+K anywhere, also in a diff or a comment field. Type "next th", "!12", "send ts" or a word such as "parcel". Escape closes the window and puts the focus back. After a text result, close the Cmd+F bar with Escape before you press `b`, because the bar has the focus.

## Driving it with Playwright

Use `tests/search-anything.spec.ts`. Press `ControlOrMeta+k`, then fill `getByRole('combobox', { name: 'Search anything' })`. Read the results in `getByRole('listbox', { name: 'Results' })`, one `group` each for Actions, Merge requests, Files and Text. The chosen result has `aria-selected="true"` and its id is the field's `aria-activedescendant`. The progress of the text search is `getByLabel('Text in all files')`. To keep "Searched X of Y files" on the screen, set `hold` in the fake to a part of the path of the files that GitLab must hold back, and remove it after.

## Gotchas

A link that cairn cannot open gives the same words here and on the start screen, with an example of a link: `notALink` in `src/shared/link.ts`.

The first 30 results come at once and the rest a moment later, so wait for a count and do not read it once. After a word was typed, the file of the chosen result is read ahead. The words stay, so a test that opens the window a second time sees the words of last time. Fill the field with an empty string for all results. The recent list is empty until a merge request was opened once. A merge request from the recent list opens at the file of last time, not at the conversation. A file that is not text counts as not searched, so "No matches" never shows in the sample, which has a picture.
