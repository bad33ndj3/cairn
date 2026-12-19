# Review paths

Start at the [verification guide](../SKILL.md). Run commands from the repository root.
Find the named scenario under `openspec/changes/*/specs/<capability>/spec.md`
or `openspec/specs/<capability>/spec.md` after archive.

| User path | Capability | Scenario | Source | Run one test |
| --- | --- | --- | --- | --- |
| [List](list.md) | start-and-connection | Valid link | [Start](../../../../src/renderer/Start.tsx) | `npm run test:app -- tests/app.spec.ts -g 'a wrong link'` |
| [Recent progress](list.md) | start-and-connection | Reading progress | [Recent](../../../../src/main/reviews.ts) | `npm run test:app -- tests/app.spec.ts -g 'Reading progress:'` |
| [Failed pipeline](finish-review.md) | merge-request-conversation | Failed pipeline at the top | [Header](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/review.spec.ts -g 'Failed pipeline at the top:'` |
| [Narrow file list](reading-order.md) | reading-order | Narrow window | [List](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/app.spec.ts -g 'Narrow window:'` |
| [Markdown](markdown.md) | markdown-view | Mermaid diagram | [Page](../../../../src/renderer/MarkdownFile.tsx) | `npm run test:app -- tests/app.spec.ts -g 'everything on a page'` |
| [Compare a spec](spec-compare.md) | markdown-view | Modified requirement | [Match](../../../../src/shared/openspec.ts) | `npm run test:app -- tests/app.spec.ts -g 'Modified requirement:'` |
| [File tree](file-tree.md) | reading-order | Switch to the tree | [List](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/reading-order.spec.ts -g 'Switch to the tree, First time'` |
| [Reading order](reading-order.md) | reading-order | Block with steps | [Order](../../../../src/renderer/ReadingOrder.tsx) | `npm run test:app -- tests/reading-order.spec.ts -g 'Block with steps'` |
| [Continue reading](reading-order.md) | reading-order | Interrupted review | [Place](../../../../src/renderer/keeper.ts) | `npm run test:app -- tests/offline.spec.ts -g 'design.md line'` |
| [Code diff](code-diff.md) | code-diff | Switch layout | [Diff](../../../../src/renderer/CodeDiff.tsx) | `npm run test:app -- tests/code.spec.ts -g 'Switch layout:'` |
| [Comments](comments.md) | writing-comments | Start a thread | [Threads](../../../../src/renderer/Threads.tsx) | `npm run test:app -- tests/app.spec.ts -g 'on a block, with the button'` |
| [Pending comments](finish-review.md) | writing-comments | Add to review | [Pending](../../../../src/shared/pending.ts) | `npm run test:app -- tests/review.spec.ts -g 'Start a thread, and Add'` |
| [Finish review](finish-review.md) | finishing-a-review | Everything is sent | [Finish](../../../../src/renderer/Finish.tsx) | `npm run test:app -- tests/review.spec.ts -g 'Everything is sent:'` |
| [Finish review button](finish-review.md) | finishing-a-review | Reading comes first | [Header](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/review.spec.ts -g 'Reading comes first:'` |
| [Find on the page](find.md) | find-on-page | Next and previous | [Find](../../../../src/renderer/page-search.ts) | `npm run test:app -- tests/search.spec.ts -g 'Next and previous'` |
| [Search anything](search-anything.md) | search-anything | Open at the line | [Window](../../../../src/renderer/SearchAnything.tsx) | `npm run test:app -- tests/search-anything.spec.ts -g 'Open at the line:'` |
| [Coming back to a review](return.md) | return-visit | One new commit | [Since](../../../../src/renderer/Since.tsx) | `npm run test:app -- tests/return.spec.ts -g 'One new commit:'` |
| [Staying up to date](watch.md) | start-and-connection | Something new | [Watch](../../../../src/shared/watch.ts) | `npm run test:app -- tests/watch.spec.ts -g 'Something new:'` |
| [Login](login.md) | start-and-connection | Sign in on gitlab.com | [Login](../../../../src/main/oauth.ts) | `npm run test:app -- tests/login.spec.ts -g 'sign in from the start'` |
| [Login expired](login.md) | start-and-connection | Login expired | [Login](../../../../src/main/oauth.ts) | `npm run test:app -- tests/watch.spec.ts -g 'Login expired:'` |
| [Other server](login.md) | start-and-connection | Link to another server | [Host check](../../../../src/main/oauth.ts) | `npm run test:app -- tests/app.spec.ts -g 'Link to another server:'` |
| [Other server, recent](list.md) | start-and-connection | Recent merge request on another server | [Open](../../../../src/main/reviews.ts) | `npm run test:app -- tests/app.spec.ts -g 'Recent merge request on another server:'` |
| [Other server, pending](list.md) | start-and-connection | Pending comments on another server | [Open](../../../../src/main/reviews.ts) | `npm run test:app -- tests/app.spec.ts -g 'Pending comments on another server:'` |
| [Other server, signed out](login.md) | start-and-connection | Not signed in | [Start](../../../../src/renderer/Start.tsx) | `npm run test:app -- tests/app.spec.ts -g 'Not signed in:'` |
| [Updates](updates.md) | app-updates | Version ready | [Updater](../../../../src/main/updates.ts) | `npm run test:app -- tests/app-updates.spec.ts -g 'Restart now:'` |
| [Check for updates](updates.md) | app-updates | Up to date | [Line](../../../../src/renderer/UpdateLine.tsx) | `npm run test:app -- tests/app-updates.spec.ts -g 'Already the newest:'` |
| [Intact release](updates.md) | app-updates | Damaged or other app | [Updater](../../../../src/main/updates.ts) | `npm run test:app -- tests/app-updates.spec.ts -g 'Damaged or other app:'` |

To add a feature, copy [List](list.md), keep its four headings and add a row.
Use the exact scenario name and a unique Playwright title fragment.
Run `./check --quick` to check links and test discovery, then run that row.
