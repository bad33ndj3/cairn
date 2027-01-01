# Tabs for merge requests

## Sub-features

An experiment, off until the user turns it on in Settings. Every open merge request gets a tab in the band, where the map is without tabs. Ctrl+Tab and Ctrl+Shift+Tab go to the next and the previous one. The cross, the middle button and Cmd+W (Ctrl+W on Linux) close one. What does not fit is under "2 more". Cmd+K has all of them under "Open tabs". The tabs come back after a restart as names, and go when the account signs out or the switch goes off.

## How to get to it (user POV)

Open Settings and turn on "Tabs for merge requests" under Experimental. Go to Merge requests and open two of them. Hold Cmd and click a third: it gets a tab, and the list stays. Press Ctrl+Tab. Type half a comment, go to another tab and back: the words are there. Make the window small: "2 more" has the rest, with the project, the number and the files left.

## Driving it with Playwright

Use `tests/tabs.spec.ts`. In the fake, `other(13, { opens: true })` is a second merge request that cairn can open: it has the files of `!12`, and no comments. The row is `getByRole('navigation', { name: 'Open merge requests' })`. A tab is `.mr-tab-name` in `[data-tab$="!13"]`, and the one on the screen has `aria-current="page"`. Its cross is a button "Close" with the title. The menu is the group "More open merge requests". The `role="status"` in the row says "Title, tab 1 of 3". For a slow tab set `hold` in the fake to `merge_requests/13`. What is stored is the row `tabs` of the table `setting` in `cairn.db`.

## Gotchas

With tabs the field of the list stands above the list and not in the band, and it is the same `#link`. The band then has a second field, "Search anything". There is one review on the page, also with five tabs, so a tab in the background never changes. "Opening" comes after 150 ms, so a stored merge request never shows it. Playwright sends a key to the page and not to the menu of the computer: what Cmd+W does without a tab is only proven by `defaultPrevented`. The account of a tab can be another one than the one of the list. Who leaves a file within 60 ms after scrolling comes back at the place before that, with and without tabs.
