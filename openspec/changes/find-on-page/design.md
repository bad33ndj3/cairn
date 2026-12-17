# Design

## Context

A page of cairn is not one piece of HTML that a browser can search:

- `CodeView` of `@pierre/diffs` draws only the lines near the screen. Unchanged lines far from a change are not in the diff at all.
- Old text and resolved threads are not on the page until the user opens them.
- The lines of a diff stand in a shadow root.

Electron has [`findInPage`](https://www.electronjs.org/docs/latest/api/web-contents#contentsfindinpagetext-options). It searches what is on the page now, so it misses all of this.

`@pierre/diffs` has its own search panel. It knows one diff, and not the comments of cairn, the unchanged lines that are hidden, or a page of text. So it stays off.

## Goals / Non-Goals

**Goals:** one way to search for every screen, few changes in the existing pages, and no search that says "No matches" while it did not look everywhere.

**Non-Goals:** searching in other files, and an index. The text of one page is small enough to read again with every key.

## Decisions

### 1. The page is a list of units

A unit is a piece of text with a fixed name: a block, a line of code, a thread or a field. A match is known by the name of its unit and its number inside that unit, not by its number on the page. So a new comment above it changes "3 of 17" into "4 of 18", and the same match stays the current one.

### 2. Two ways to get the units

- **A page that is drawn completely** (a document, the conversation, the list): the units come from the page itself. What is folded gives its words through `holds`, a small function at the button that opens it. Going to such a match clicks that button.
- **A diff**: the units come from the two texts and the comments. The page tells how to bring a line on the screen.

The rules for matches are plain functions in `src/shared/find.ts`. They work on the words of a page and on the words of the data, so the second match in a unit is the same one before and after it opens.

### 3. Old and new words of one block

An opened block shows old and new words mixed. "5 times" can stand there as ~~8~~ 5 times. So cairn searches the new words and the old words apart. A match in the old words counts only when it contains a removed word, otherwise it is the same text twice.

### 4. Highlights without changing the page

The [CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API) colors a range of text without new elements. React and the diff library do not notice it. It also works in a shadow root, when the rule stands in there.

Colors of code come later and replace the text. A [`MutationObserver`](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver) sees that and paints the highlights again. It only runs while the bar is open.

A text field and a drawn diagram have no text to color. They get an outline.

### 5. Scrolling

`PlaceKeeper` holds the text of the user in place and corrects every other movement. The search tells it that the user moves, as the other keys do. It never takes the focus from the bar.

### 6. Keys

The bar listens on the window before everything else. The diff library also listens for Cmd+F and would open its own panel. That is turned off too.

### 7. Where the bar stands

At the top right, below the bar with the file name. It lies over the page, so the text does not move when it opens. A match that is not visible comes to the middle of the screen, so the bar does not cover it. When the page cannot scroll that far, the bar moves to the bottom.

## Measured

Typing in a diff of 50,000 lines, from a key to the new highlights on the screen, on an Apple laptop. Several runs of "Large diff" in `tests/search.spec.ts`:

- most keys: 6 to 18 ms
- the slowest key of all runs: 29 ms. The limit is 100 ms.

So the search runs in the window itself and needs no worker.

## Risks / Trade-offs

- A picture without a file, a link card or a button is not text of the author. The search skips buttons and messages of cairn.
- A very common letter has hundreds of thousands of matches in a large diff. Only their number is kept per unit, not each match.
