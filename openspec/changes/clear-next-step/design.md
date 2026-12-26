# Design

## Decisions

- **The newest version by itself.** cairn already did this for the conversation. Now it also does it for the file of last time, and only when it is certain that nothing on the page changes: the old text, the new text, the diff, the current spec and the threads of that file are the same. A key, a click or a turn of the wheel, a pinned text or any text that is not sent keeps the version and the banner. So does a picture, and Markdown with a picture: as text, two pictures can look the same. So does a file that is too large for a diff from GitLab, because cairn cannot tell whether it is a picture. A file that cannot be read within a second also keeps the banner. The scenario "Push since" of `speed` stays true: a user who already reads keeps the version.
- **While cairn compares.** The answer from GitLab is taken over at once, as every answer. They come in order, so an older one never replaces what the user did since. Only the banner waits, for at most a second. When something came in meanwhile, the version stays.
- **The way to what is new.** The user asked for it with the banner button, so a page that says "Nothing changed in this file" is not the answer. The switch "Since your review" keeps the open file, as before: there the user asks about this file.
- **After the decision.** The card takes the decision from the sentence in the header (`turnOf`), so there is one rule for whose turn it is. For the user's own merge request, and for a draft without an approval, the header does not name a decision. Then nothing changes. While cairn does not know what is new since the review, the button stays "Finish review". That is also so when GitLab does not have the reviewed version anymore.
- **Beside Merge.** `merge` makes Merge the filled button once every file is viewed. A second filled button would compete with it.
- **Read on.** Both pages of a file, text and code, have a `PlaceKeeper` for the box that scrolls. It is made when the file is on the screen, so that is the one place that gives the box the focus. It does so only when nothing has the focus and no panel is open. After a click on a row of the file list, that row keeps the focus, as before: the arrow keys work there.
- **No ring around a page.** The box has no outline, as the box for code already had none. A ring around the whole page would come and go with every `v`.
- **A page without news.** `v` does what the filled button of that page does. A file that the user viewed before keeps its mark and the button to take it away.
- **Next change.** Only side by side. With the lines below each other, the removed line comes first on the screen too, so `n` stays there.
- **Recently opened.** The page is 720 px wide when the user is signed out, also in a wide window. It uses the columns that a narrow window already has.
- **Not on this computer.** The main process knows that there is no stored version, so it writes the sentence. The start screen and Search anything both show it. What GitLab did comes first, because a server error is not a lost connection.

## Left out

- **The focus on the row that the user just left.** A row with the focus counts as "the list is in use", and then no row moves. So after an approval that row would stay under "Waiting for your review", and a new merge request would not come in, until the user lets go of the list.
