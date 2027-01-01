# Tasks

Names between quotes are scenarios in `specs/`. All data is invented.

## 1. The place in the conversation

- [x] 1.1 Store it, and open there. Verify "Back in the conversation", "Something new above it" and "No place stored". Proof: "The place in the conversation" in `tests/return.spec.ts`, and `src/main/check.test.ts`.

## 2. The switch and the tabs

- [x] 2.1 The rules of the row. Proof: `src/shared/tabs.test.ts`.
- [x] 2.2 The switch. Verify "Tabs for merge requests", "Find the experiments", "The switch is off", "On with a merge request open" and "Off with tabs open". Proof: "The switch" in `tests/tabs.spec.ts`.
- [x] 2.3 A tab for each open merge request. Verify "Open from the list, from Search anything and by a link", "Open a merge request that has a tab", "Open a tab and stay in the list", "Places keep their place" and "Title with odd text". Proof: "Every open merge request has a tab" in `tests/tabs.spec.ts`.
- [x] 2.4 Going to another tab. Verify "Next and previous tab", "Fast switching", "Slow tab", "Tab that cannot open", "Text that is not sent", "Text after closing a tab" and "Same line". Proof: "Going from tab to tab" and "Nothing is lost by a switch" in `tests/tabs.spec.ts`.
- [x] 2.5 Closing. Verify "Close the current tab", "Close the last tab", "Close another tab", "Cmd+W without a tab on the screen" and "Focus after closing". Proof: "Closing a tab" in `tests/tabs.spec.ts`.
- [x] 2.6 Small windows. Verify "The menu", "Narrow and wide windows" and "Keyboard and screen reader". Proof: "More tabs than fit" in `tests/tabs.spec.ts`.
- [x] 2.7 Restart and accounts. Verify "Restart", "Two accounts" and "Sign out or remove an account". Proof: "Tabs after a restart, and accounts" in `tests/tabs.spec.ts`.
- [x] 2.8 Limits. Verify "Back to a tab" and "Five tabs". Proof: "heavy: back to a tab" in `tests/speed.spec.ts`.
- [ ] 2.9 Press Cmd+W and Ctrl+Tab on a real keyboard, on a Mac and on Linux. Playwright sends keys to the page only.

## 3. Open tabs in Search anything

- [x] 3.1 The group, and the choice to turn tabs on or off. Verify "Open tabs with an empty field", "Type a word of a tab", "Once in the results" and "Turn tabs on or off from Search anything". Proof: "Open tabs in Search anything" in `tests/tabs.spec.ts`.
- [x] 3.2 Verify "Search with open tabs". Proof: "heavy: back to a tab" in `tests/speed.spec.ts`.
