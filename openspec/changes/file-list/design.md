# Design

## Decisions

- **The row is a rule.** `fileRow()` in `src/shared/file-row.ts` turns a file of the reading order into what the row shows: name, second line, stone, risk word, tooltip. The screen only draws it. That keeps the choice of stone and text testable without a window.
- **Stone order.** One stone shows one state. The open file wins, then viewed, then skip, then high. A viewed high-risk file is filled: the risk word "high" still stands on the right.
- **Reason length.** The design lets a reason wrap without limit. A reason can be 1000 characters, so the row shows two lines at most (one under 1100 px) and the tooltip has the whole text.
- **Several reasons.** A file can have more than one reason in a v1 block. Line two shows the first; the tooltip shows each one on its own line.
- **Kind of file.** Deleted and renamed files show the word in muted text on the right, beside the risk word. The design does not draw it, but it changes what the user reads. "new" is left out: it is common, it would take room from the name, and the page says it.
- **Tooltip.** The browser's `title` does not show on keyboard focus, so the list draws its own tooltip: one element with `role="tooltip"`, tied to the row with `aria-describedby`. It shows on hover and on focus by keyboard (`:focus-visible`), not after a mouse click. It stays while the pointer moves onto it, so its text can be selected and copied, and Escape closes it ([WCAG 1.4.13](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html)). It uses `position: fixed` and stands in the body, outside the root of the app: the scrolling list does not cut it off, and find on page (which watches the root) does not see it as text of the page.
- **Not explained.** Files outside the reading order sit under the heading "Not in the reading order, not explained". The row keeps the words "not explained" for screen readers only.
- **No reading order.** BUILD.md says "GitLab order". cairn already has its own order without a block (OpenSpec first, then by path; requirement "Order without a block" of `reading-order`), and many tests rely on it. That order stays; the card says so. Settings with the skill comes with package 11, so "Get the skill" opens the skill on GitHub for now.
- **Width.** 360 px (`size-file-list`). Under 1100 px 280 px (D6). The list stays hidden under 1200 px until the user shows it, as today; the 900 px review is not drawn.
