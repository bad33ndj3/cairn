---
name: reading-order
description: Tell the reviewer of a GitLab merge request what to read first and why, in a block at the end of the description that cairn can read. Use after you create a merge request, after you write or rewrite its description, after you push new commits to it, or when someone asks for a reading order.
---

# Reading order

You know this change best. Say where a reviewer should start, what is risky, and what they can skip. This is not a review: say where to look, not whether the code is good.

You need `glab` with a login, and Node 22 or newer. The script `reading-order.mjs` is in the same folder as this file. Below, `SKILL` is that folder and `LINK` is the link of the merge request (`glab mr view` prints it).

## Steps

1. **Finish the description first.** If another skill writes the description, such as `visual-pr`, let it save first. It replaces the whole text, and with it your block.

2. **See what changed:**

   ```bash
   node SKILL/reading-order.mjs show LINK
   ```

   It prints the first line for your order, every changed file with its new lines, and the order that is there now. Read the diff too. Do not write a reason for a file that you did not look at. If the description already has an order, start from that one and change what the new commits changed.

3. **Write the order** in a file outside the repository, next to the saved description if there is one:

   ```markdown
   <!-- cairn:v1 head=3efa7e048bdcb40be91fce5fb76c9792355d062f -->
   ## Reading order

   1. **medium** `openspec/changes/retry/specs/delivery/spec.md`: The new limit is 8 attempts. Check that this is what the team wants.
   2. **high** `internal/delivery/worker.go:32-38`: The lock ends before the parcel is marked as sent. Check that two workers cannot send the same parcel.
   3. **low** `internal/delivery/worker_test.go`: Covers one worker. I am not sure how to test two at once.
   4. **skip** `go.sum`: Generated.

   <!-- /cairn -->
   ```

   Each step is one line: a number, the level in bold, the path between backticks, a colon, and the reason. Copy the first line and the paths from `show`.

4. **Check it, and fix what it says:**

   ```bash
   node SKILL/reading-order.mjs check LINK order.md
   ```

5. **Save it:**

   ```bash
   node SKILL/reading-order.mjs save LINK order.md
   ```

   This reads the description again, changes only this block, and leaves all other text as it is. Never put the block in the description yourself.

## The order

Put the files in the order that explains the change best: first what should happen (proposal, specs), then the code that does it, then the tests and the rest. Start the code where the story starts, not at the first path of the alphabet. Every changed file gets exactly one step, also every generated file.

Many files with the same small change? Put the few that differ first, and the others together at the end. These may share one short reason.

## The level

- **high**: a mistake here hurts, or you are not sure. Name the lines.
- **medium**: the reviewer needs this to understand or approve the change.
- **low**: a quick look is enough.
- **skip**: nothing to read, such as a generated or only moved file.

Choose. At most about one in three files is `high`, because a level that everything has does not help. If more than that feels risky, ask yourself where you would look with ten minutes.

## The reason

- Say what to check in this file, in one or two plain sentences. "Check that two workers cannot send the same parcel" helps. "Updates the worker" does not, because the diff already shows that.
- Is the risk in certain lines? Name them: `path:12,32-38`. Use line numbers of the new version. A deleted file has none.
- Be honest. If you did not test something or are not sure, write that. It is the most useful thing a reviewer can read.
- Write no names with an `@`. GitLab would send those people a message.

## Later

Run this again after every push, and after every time the description is written again. New commits can move the lines, so check each line number, not only the first line of the order.
