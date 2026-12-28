# Design

## Context

See proposal.md for why. What exists now:

- `Find.tsx` and `page-search.ts` are the Cmd+F bar. Its listener runs on the window before everything else, because the diff library listens for keys too. The rules for a match are plain functions in `src/shared/find.ts`, such as `matcher()`.
- The window knows the actions only as code in several screens: `Review.tsx` (`b`, `v`, `t`), `MarkdownFile.tsx` and `CodeDiff.tsx` (`n`, `c`, `o`, arrows). The Keys panel in `Review.tsx` is a separate, written list.
- Main reads the text of a file with `text(ref, path, commit)` in `src/main/reviews.ts`. It asks the local store first, then GitLab, and keeps the answer per commit. Text above `textLimit` (2 MB) is not read.
- `Review.tsx` opens a page with a `Target`, which can already be `{ line: number }`.
- The preload API only has questions (`ask`) and messages (`tell`). Main never pushes to the window. The window looks for news by asking again, as `look` does every 30 seconds.

## Goals / Non-Goals

**Goals:** one window for everything, Cmd+K and Cmd+F that agree on what a match is, and a text search that never hides that it is incomplete.

**Non-Goals:** an index on disk, a search in GitLab itself, and a new dependency.

## Decisions

### 1. A modal dialog with the combobox pattern

The window is a [`<dialog>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog) opened with `showModal()`. The page behind it is then inert, Escape closes it, and the browser gives the focus back.

The field and the list follow the [combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) of WAI-ARIA, the rules for accessible widgets:

- The field has `role="combobox"` and points to the list with `aria-controls`.
- The list is a `listbox`. Each group is a `group` with a name, and each result an `option`.
- The chosen result is named with `aria-activedescendant`, so the focus stays in the field and the user can type on.
- One `status` element says the number of results. It is polite, so a screen reader waits until it is done speaking, as the Cmd+F bar does.

A popover was the other option. It does not make the page inert, so Tab could leave the window.

### 2. One list of actions

Each screen registers its actions while it is on the screen: a name, its keys, and what it does. The Keys panel and the window both read this list. So an action that cannot be done is not offered, and the Keys panel cannot drift from the keys.

A fixed list in the window was the other option. It would not know which actions fit the screen, and it would drift from the code of the keys.

### 3. Names are matched in the window

Actions, merge requests and files are short lists that the window already has. A plain function in `src/shared/` ranks them:

- every word must stand in the name, without a difference between upper and lower case;
- a word at the start of a name or a path part comes first, then a shorter name.

"send ts" so finds `src/send.ts`. A fuzzy library was the other option. It is a new dependency, and its order is hard to explain.

### 4. Text is searched in main

Main gets one question, `searchText(ref, head, words)`. `src/main/check.ts` checks its arguments, as for every other message, and the words are at most 1,000 characters. Its answer has:

- the lines with a match, at most 500, each with its path, line number, the line and where the words stand;
- the number of all matching lines;
- the number of files searched, and of all changed files;
- the files that are not searched, each with its reason.

Main reads each changed file of that version with the existing `text()`. For a deleted file that is the old text at the base commit, for all others the new text at the head. Binary files and files above `textLimit` are skipped with their reason. Main reads at most four files at a time, in the reading order. GitLab gives the text with the [raw file API](https://docs.gitlab.com/api/repository_files/#get-raw-file-from-repository), one request per file. When a request gives a problem with `wait`, the reading pauses that long.

While files are still being read, the window asks again every 300 ms with the same words. A new question with other words replaces the old one. `stopSearch(ref)`, a message, ends the reading when the window closes.

The match uses `matcher()` of `src/shared/find.ts`, on the whole text of a file. So a space also matches a line break, as in the Cmd+F bar, and both count the same words.

Other options:

- The window reads every file with `file()` and searches itself. That sends all text of a merge request through the bridge, and `file()` also reads the old side and the current spec, which the search does not need.
- Main pushes new results to the window. There is no such channel yet, and asking again keeps the preload API small.

Main only reads after the user types, and only while the window is open. While files still need to be read, the text search starts 100 ms after the last key, so a fast typist does not start a request per letter. When every file is stored, it starts at once. So the search itself has about 200 ms of the 300 ms.

### 5. A text result opens the Cmd+F bar

Choosing a line opens its file with the target `{ line }` and opens the Cmd+F bar with the same words. The bar takes the first match from that line, as it does from the place the user reads. The Cmd+F bar then does the highlights and the next and previous match. So that code is not written twice.

The text search reads the source of a file. A Markdown file is shown as a page, so words in a link address or in markup are not on the page. `MarkdownFile.tsx` already opens the block that holds a line. The Cmd+F bar then counts what is on the page, and says "No matches" there when the words only stand in the source.

### 6. Keys

The window listens for Cmd+K on the window before everything else, as the Cmd+F bar does. With the window open, Cmd+F closes it and lets the Cmd+F bar open. The arrows, Enter and Escape are handled in the field.

### 7. Text of others stays text

Titles, paths and lines are React text, never HTML. The words in a line are marked by cutting the string into pieces, not by building markup. Each line stands in a `<bdi>` element, so characters that change the direction stay inside that line. A line longer than 200 characters is cut around the match.

### 8. Settings lies over a review

A review that is closed and opened again loses its trail for Back. So Settings lies over it, and the review is `inert` and unseen below. Its keys, its offer and the Cmd+F bar leave an inert screen alone.

## Measured

On this Mac (Apple silicon), 18 December. No worker thread is needed: the slowest search takes 14 ms, far below 200 ms.

- Main, 200 stored files of 250 lines, 50,000 lines in all (`src/main/search.test.ts`, "Large merge request"): the first search from the store 13 to 14 ms; a word in every line 4 ms; a rare word 1 ms; one letter 4 ms.
- The running app, the same merge request after one search read every file (`tests/search-anything.spec.ts`, "Large merge request"): the window changes 0 to 9 ms after each key, and the text results are complete 14 to 18 ms after the last key. The limit is 300 ms.
- Ranking 200 files and 50 merge requests (`src/shared/rank.test.ts`, "speed"): 0.15 ms a key. The limit is 100 ms. cairn keeps at most 20 recent merge requests, so the running app was measured with 1 and the 50 are invented in the rule test.

## Risks / Trade-offs

- [The first text search in a large merge request asks GitLab for hundreds of files] → It reads only after a key, four at a time, and stores each file. The window shows what it searched so far.
- [Searching 50,000 lines on every key blocks main, which also answers the other questions] → Measure it first (task 1.3). Above 200 ms, the search moves to a worker thread of Node.
- [A screen forgets to register an action] → The Keys panel is made from the same list. A test checks that the Keys panel shows each key of the Keys list of today.
- [A new commit arrives during a search] → The question carries the head of the version on the screen, so the results stay those of that version.
- [A very common letter matches almost every line] → Main counts all matches, but sends at most 500 lines.
