# Design

## Context

cairn already places comments, answers, resolves and reopens, and keeps text that is not sent. See `proposal.md` for the scope. This design is about the rest: comments that wait, and one moment where the user sends them with a decision.

The facts below were tried on gitlab.com 19.8, in a private test project on GitLab Free. What the documentation says and we did not try is marked "docs".

- [Draft notes](https://docs.gitlab.com/api/draft_notes/) are private comments. GitLab stores one at almost any place, also at a line that does not exist. Only the answer tells the difference: `line_code` is then empty, and the draft can never be sent.
- Sending many drafts answers 204, also when GitLab refused some of them. Those drafts stay, without a reason.
- Sending without a list of ids sends every draft, also one that the user never saw in cairn. The list of ids exists since GitLab 19.7 (docs).
- A pending answer opens a resolved thread again, unless it has `resolve_discussion`.
- [Approve](https://docs.gitlab.com/api/merge_request_approvals/) with an old `sha` answers 409. It answers 401 when the user may not approve, which looks the same as a login that ended.
- Request changes works on GitLab Free, but does not stop a merge there.

## Goals / Non-Goals

**Goals:**

- A comment goes to other people only after the user saw it in the list, or chose "Send now" for it.
- No text is lost and no text is sent twice, also when the connection stops at any moment.
- The rules are plain functions that can be tested without a window and without GitLab.

**Non-Goals:**

- What happened to a question after a new commit. `return-to-review` does that.
- Merging, suggested code changes, and files in a comment.

## Decisions

### 1. A pending comment is a draft in GitLab, with a copy here

This answers the open question of the proposal. The copy on this computer is written first. Then cairn gives it to GitLab.

```text
typing ──▶ text on this computer          "Not sent"
             │ Add to review      │ Send now
             ▼                    ▼
           pending ◀──sync──▶ private draft in GitLab
             │ Finish review, only what is in the list
             ▼
           comment for everybody
```

Without a connection, the copy here is enough to write, change and delete. The rest follows when the user clicks Refresh, writes another comment, finishes the review or opens the merge request again. cairn never does it while it looks for news by itself, because then it only reads. Only keeping it here is simpler, but then the comments are not on another computer and not in GitLab itself.

### 2. One function compares the two sides

`reconcile` in `src/shared/pending.ts` gets what is here and what GitLab has, and says what to do. It remembers the last text that GitLab had. So it knows which side changed.

| What happened | What cairn does |
| --- | --- |
| Changed in GitLab | Take over the new text |
| Changed here | Give GitLab the new text |
| Changed in both | Keep both, as two comments in the list |
| Deleted in GitLab, not changed here | Delete it here |
| Deleted in GitLab, changed here | Keep it, and make a new draft |
| Deleted here without a connection | Delete it in GitLab later |
| Made in GitLab | Show it in the list, at its place |
| No answer after making a draft | Look for the same text at the same place before making another |

### 3. cairn sends only the list on the screen

The screen gives the ids and the texts of its list to the main process. The main process reads GitLab again. If the list is not the same anymore, it sends nothing and shows the new list.

It always sends the ids. On a GitLab older than 19.7, cairn sends nothing and says why, because that GitLab would publish everything.

### 4. The order of sending

```text
read GitLab again ── newer commit? ──▶ stop, nothing is sent (only for Approve)
      ▼
drafts are the same as the list? ── no ──▶ stop, show the list
      ▼
publish these ids, then read which drafts are left
      ▼
something left? ── yes ──▶ stop, "1 of 2 comments was not sent"
      ▼                     unless the user chooses to go on
the decision: approve with the sha on the screen, or requested_changes
      ▼
the summary, as a general comment
```

- The pending comments are read after the merge request, and not together with it. GitLab publishes what a draft says at that moment, and cairn cannot ask it to check the text. So the last look stays one question before publishing. Reading both at once saves one wait, but then a comment that changed on the website meanwhile goes out unseen.
- Only GitLab 19.7 or newer can publish a list of ids. cairn asks for the version once, at the start of the first review that publishes something. So that question does not stand between the last look and publishing. Without an answer, cairn asks again when it publishes.
- The decision comes after the comments. So an approval never goes out while a comment failed.
- The summary comes last and goes through the same path as "Send now". That path already looks first when an answer is lost. GitLab can also send the summary together with the drafts, but then a second try gives it twice.
- Every step can stop. What was sent is no longer in the list, so trying again is safe. After a lost answer, the user sees the new list and chooses again.
- A commit can arrive between the first check and the approval. Then GitLab refuses the old `sha`. The comments are sent and the approval is not, and cairn says so.

### 5. What the user can choose

`choices` in `src/shared/pending.ts` gives the reason for each choice that is not available.

- The right to approve comes from `user_can_approve`. On GitLab Free, this says "no" to an author who can approve. So cairn looks at it only when the project has approval rules.
- Request changes needs the same right.
- Before the user chooses Request changes, cairn says if it will not stop the merge. GitLab has no field for this. cairn uses `merge_request_approvers_available`, which is true only in Premium and Ultimate.
- The pipeline is in the answer that cairn already reads, so it needs no extra request.

### 6. A comment that GitLab cannot place

A comment with an empty `line_code` stays pending, with the reason and a button to put it on the whole file. The text then starts with the file and the lines. "Send now" offers the same. A general comment was the first plan, but a comment on the file stays closer to its place: it is in the file in GitLab, and cairn still shows it at its lines.

### 7. The list

The list is a panel over the right side of the page, so the page below stays where it is. The summary is stored like any other text. The user can go to a comment and come back, or restart, and nothing is gone.

`Cmd+Enter` adds to the review and `Cmd+Shift+Enter` sends now. The safe choice has the easy key.

### 8. A part of a diagram is a button of the page, over the image

A sandboxed frame draws a diagram, and the page shows the result as one image. So nothing in a diagram can run, and that stays. The frame now also sends a list beside the image: for every part its name, and its place as four numbers between 0 and 1.

```text
frame (sandbox, own origin)                 page
Mermaid draws ──▶ SVG text ───────────────▶ <img>, as before
      └─ measures the parts ─▶ name, x, y, ─▶ check ─▶ one <button> per part,
                               width, height            placed over the image in percent
click or Enter on a button ─▶ a new comment on the lines of the diagram, with the name as quote
```

- **Why not show the SVG in the page.** Then a diagram of a stranger is part of the page, and every rule about untrusted text must hold for SVG too. Names and numbers cannot run.
- **Why not find the part from the place of the click.** The page would need the same list, and the keyboard and a screen reader would have nothing to stand on.
- **What a part is.** Mermaid marks in its drawing what belongs to a part of the source (`data-ast`), and the words on a line (`.edgeLabel`). The frame takes those that have words. This works for flowcharts and for sequence, class, state, entity and mind map diagrams. Other kinds, such as a pie chart or a Gantt chart, give no list, because their marks are axes and legends. A diagram without a list behaves as before.
- **The frame is not trusted.** `partsOf` in `src/shared/diagram.ts` keeps only a name of one line of at most 200 signs, and finite numbers inside the image. A list of more than 200 parts gives none. The name is only ever text: the label of the button, and the quote. The quote goes through `quoteLine` like selected words, so it stays one `>` line and cannot start a command.
- **Places are shares of the image.** So a narrow window or a resize needs no new measuring, and the image keeps its size, so the text does not move.
- **Keyboard.** The parts of one diagram are one Tab stop. The arrow keys, Home and End go from part to part, and Enter or Space starts the comment. Escape in the field brings the focus back to the part. `c` and the button in the margin still comment on the whole diagram.
- **Cost.** The frame measures once after it draws, and the result is kept with the image.

## Risks / Trade-offs

- **A line such as `/close` in a comment runs as a command when it is published.** cairn puts a `\` before it, as it did before. A draft made in GitLab itself is not touched.
- **GitLab gives no reason for a refused comment.** cairn says exactly that.
- **Not tried for real:** GitLab Premium, a GitLab older than 19.7, a project that does not let the author approve, and a decision on a merge request of somebody else. The tests use the answers from the documentation.
- **The marks of Mermaid are not a promise.** Another version can name them differently. Then a diagram has no parts and behaves as before, and `tests/diagram-parts.spec.ts` fails. The version of Mermaid is fixed in `package.json`.
- **A line without words has no name**, so it is not a part. Two parts with the same name give the same quote.
- **A comment on a part that GitLab cannot place** goes on the whole file, like any other. cairn finds its lines again by the words of the quote. A name that Mermaid wrote on two lines with `<br/>` is not in the source in that form, so that comment then stands above the page.
