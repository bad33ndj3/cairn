---
name: reading-order
description: Add or update a reading order in a merge or pull request description.
---

# Reading order

Help the reviewer build a mental model one step at a time. Order files so each makes the next easier to understand. Give one short reason per step explaining why it comes now or what could go wrong. Mark risk **low**, **medium** or **high** to guide attention. Use **skip** for files that need no review.

Keep one block at the end of the description, with the current head commit and one numbered entry per changed file.

```markdown
<!-- cairn:v2 head=3efa7e048bdcb40be91fce5fb27a35790b17de52 -->
<details>
<summary>Reading order</summary>

### Retries: Check that a late response cannot trigger a second delivery.
1. **medium** `docs/retries.md`: Start with the delivery guarantee.
2. **high** `src/retry.ts:12,32-38`: The confirmation can arrive while the timer runs.
3. **low** `tests/retry.ts`

</details>
<!-- /cairn -->
```

Keep the `<details>` lines and the empty lines around the list. They fold the block, so people who read the description without cairn see one line.

A `### Name: reason` heading lets related files share a reason. Files with their own reasons appear first in the group. Optional line numbers and ranges refer to the new file.
