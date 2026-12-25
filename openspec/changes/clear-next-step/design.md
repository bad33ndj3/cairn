# Design

## Decisions

- **After the decision.** The card takes the decision from the sentence in the header (`turnOf`), so there is one rule for whose turn it is. For the user's own merge request, and for a draft without an approval, the header does not name a decision. Then nothing changes. While cairn does not know yet what is new since the review, the button stays "Finish review".
- **Beside Merge.** `merge` makes Merge the filled button once every file is viewed. A second filled button would compete with it.
- **Read on.** Both pages of a file, text and code, have a `PlaceKeeper` for the box that scrolls. It is made when the file is on the screen, so that is the one place that gives the box the focus. It does so only when nothing has the focus and no panel is open. After a click on a row of the file list, that row keeps the focus, as before: the arrow keys work there.
- **No ring around a page.** The box has no outline, as the box for code already had none. A ring around the whole page would come and go with every `v`.
- **A page without news.** `v` does what the filled button of that page does. A file that the user viewed before keeps its mark and the button to take it away.
- **Next change.** Only side by side. With the lines below each other, the removed line comes first on the screen too, so `n` stays there.
- **Recently opened.** The page is 720 px wide when the user is signed out, also in a wide window. It uses the columns that a narrow window already has.
- **Not on this computer.** The main process knows that there is no stored version, so it writes the sentence. The start screen and Search anything both show it. What GitLab did comes first, because a server error is not a lost connection.
