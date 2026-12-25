# Design

## Decisions

- **After the decision.** The card takes the decision from the sentence in the header (`turnOf`), so there is one rule for whose turn it is. For the user's own merge request, and for a draft without an approval, the header does not name a decision. Then nothing changes. While cairn does not know yet what is new since the review, the button stays "Finish review".
- **Beside Merge.** `merge` makes Merge the filled button once every file is viewed. A second filled button would compete with it.
- **A page without news.** `v` does what the filled button of that page does. A file that the user viewed before keeps its mark and the button to take it away.
- **Next change.** Only side by side. With the lines below each other, the removed line comes first on the screen too, so `n` stays there.
- **Recently opened.** The page is 720 px wide when the user is signed out, also in a wide window. It uses the columns that a narrow window already has.
