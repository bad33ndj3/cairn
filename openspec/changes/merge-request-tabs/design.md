# Design

## Decisions

- **One review.** Only the merge request on the screen has a page. A tab is a name and a place. Every open review asks GitLab one question per 30 seconds, and every live tab would add one. Opening a stored merge request again is fast enough for a switch: see the budget in `speed`.
- **A switch is the same as opening again.** So text that is not sent, and the place in a file, come back by what cairn already stores. The pages that the user came from ("Back to worker.ts") and open panels do not come back.
- **The place in the conversation.** It was the one thing that was not stored. It is the thread at the top of the screen with its distance, or the distance from the top of the page when there is no thread. That is what "Back" inside a review already used. It works without tabs too: one rule for coming back is simpler than two.
- **Tabs are stored in the folder of their account, in the database.** A title is text of somebody else. Local storage would be less work, but Chromium keeps removed values in its own files for a while, and "Remove everything of this account" promises that nothing stays. Signing out removes the tabs, as it removes the stored list. Turning the switch off removes them too.
- **A tab belongs to an account.** The same merge request with two accounts is two tabs, because they send as two people. The tooltip then also has the name.
- **The field of the list goes from the band to the top of the list.** In the band it takes the room of two titles, and at 600 px it leaves no room for a tab at all. It also filters the list, so it cannot become a button. With the switch off it stays in the band.
- **The map.** It stands where the tabs come, and stays until the first one.
- **Buttons, not the role `tab`.** A tab with that role cannot have a button inside or beside it in the same list, and every tab has a cross. So it is a list of buttons, and the open one has `aria-current`, as the places in the band have. A switch with the keyboard moves no focus to the band, so a live region says the new title.
- **Tabs in Search anything.** They come first while the field is empty, and after the actions once the user types, so the keys that somebody knows by heart still do the same. A link to one comment opens that comment, and is not a tab.
- **Cmd+W.** On a Mac the menu of cairn has no Cmd+W, so without an open tab nothing happens. On Linux Ctrl+W is "Close" in the menu, and it closes the window. cairn takes the key only when a tab is on the screen. Electron gives a key to the page first, and to the menu when the page did not use it: [keyboard shortcuts](https://www.electronjs.org/docs/latest/tutorial/keyboard-shortcuts). On a Mac the key is Cmd+W only, because Ctrl+W removes a word in a field.
- **Closing while a tab loads.** Cmd+W closes the tab that the user waits for, and the page on the screen stays. A page whose own tab is closed is only there while the neighbour loads, so that the list does not flash at every close. Every other step takes it away.
- **A tab that cannot open.** GitLab can be away, or the login can have ended. The screen then says why, with "Try again" and "Back", as it does for a merge request without access. The tab stays.
- **How many fit.** A title gets 156 px or more. When all tabs do not fit, the first ones stay, the open one takes the last place, and the rest is under "2 more".
- **Small windows.** Below 1000 px the parts around the tabs are only their icon: the mark, search, "Open in GitLab" and the picture of the account. They keep their name and their tooltip.
- **Files left in that menu** come from the list of recent merge requests on this computer. A tab that was never opened has no number.

## Left out

- **Reading ahead after Cmd+click.** The first visit of such a tab waits for GitLab, as the first visit from the list does.
