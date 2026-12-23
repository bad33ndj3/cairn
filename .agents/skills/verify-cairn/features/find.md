# Find on the page

## Sub-features

Find words in the open file with its comments, in the conversation, or in the list. Go to the next or previous match. Open folded text that has a match.

## How to get to it (user POV)

Press Cmd+F (Ctrl+F on Linux) on any screen. Type a word. Press Enter or Cmd+G for the next match, with Shift for the previous one. Press Esc to close the bar.

## Driving it with Playwright

Press `ControlOrMeta+f`. Fill the textbox named “Find on this page”. Read the number in `.find [role="status"]`, such as “1 of 3”. After Enter it goes up and the current match is on the screen. After Esc there are no highlights and the focus is back.

## Gotchas

Highlights are not elements. Read them with `CSS.highlights.get("cairn-find-now")`. Code lines stand in a shadow root. A file that is still loading or cannot be searched says so, and does not say “No matches”.
