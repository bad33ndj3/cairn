# Review paths

Start at the [verification guide](../SKILL.md). Run commands from the repository root.
Find the named scenario under `openspec/changes/*/specs/<capability>/spec.md`
or `openspec/specs/<capability>/spec.md` after archive.

| User path | Capability | Scenario | Source | Run one test |
| --- | --- | --- | --- | --- |
| [List](list.md) | start-and-connection | Valid link | [Start](../../../../src/renderer/Start.tsx) | `npm run test:app -- tests/app.spec.ts -g 'a wrong link'` |
| [App frame](frame.md) | app-frame | Network off | [Frame](../../../../src/renderer/Frame.tsx) | `npm run test:app -- tests/frame.spec.ts -g 'Network off:'` |
| [Button family](themes.md) | design-tokens | One family of buttons | [Styles](../../../../src/renderer/style.css) | `npm run test:app -- tests/frame.spec.ts -g 'One family of buttons'` |
| [Search field](frame.md) | service-words | Search field | [Frame](../../../../src/renderer/Frame.tsx) | `npm run test:app -- tests/frame.spec.ts -g 'Start screen, In a merge request'` |
| [Places and tabs](frame.md) | app-frame | Places and tabs keep their place | [Style](../../../../src/renderer/style.css) | `npm run test:app -- tests/frame.spec.ts -g 'Places and tabs keep their place'` |
| [Map in the band](frame.md) | app-frame | A strip of a hiking map | [Map](../../../../src/shared/height-map.ts) | `npm run test:app -- tests/frame.spec.ts -g 'A strip of a hiking map, Reduced motion'` |
| [Themes](themes.md) | design-tokens | Open the app | [Styles](../../../../src/renderer/style.css) | `npm run test:app -- tests/app.spec.ts -g 'Open the app:'` |
| [Merge request list](merge-request-list.md) | merge-request-list | Fifty rows | [List](../../../../src/renderer/Overview.tsx) | `npm run test:app -- tests/merge-request-list.spec.ts -g '50 rows scroll'` |
| [Groups of the list](merge-request-list.md) | merge-request-list | Something is wrong with a merge request of somebody else | [Rules](../../../../src/shared/overview.ts) | `npm run test:app -- tests/merge-request-list.spec.ts -g 'Every section:'` |
| [Updates from bots](merge-request-list.md) | merge-request-list | Updates from bots | [List](../../../../src/renderer/Overview.tsx) | `npm run test:app -- tests/merge-request-list.spec.ts -g 'Updates from bots:'` |
| [List in use](merge-request-list.md) | merge-request-list | Status arrives while the list is in use | [List](../../../../src/renderer/Overview.tsx) | `npm run test:app -- tests/merge-request-list.spec.ts -g 'A new status does not move'` |
| [Faces in the list](merge-request-list.md) | merge-request-list | Faces | [Pictures](../../../../src/main/faces.ts) | `npm run test:app -- tests/merge-request-list.spec.ts -g 'Faces: letters first'` |
| [Mark of a reading order](merge-request-list.md) | merge-request-list | With a reading order | [Rules](../../../../src/shared/overview.ts) | `npm run test:app -- tests/merge-request-list.spec.ts -g 'With a reading order:'` |
| [Merge request header](merge-request-header.md) | merge-request-header | Your turn | [Header](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/merge-request-header.spec.ts -g 'Your turn, then You approved'` |
| [Copy links](copy-links.md) | copy-links | Copy the link of a comment | [Button](../../../../src/renderer/CopyButton.tsx) | `npm run test:app -- tests/copy-links.spec.ts -g 'Copy the link of a comment:'` |
| [Overview](overview.md) | overview | Your review is needed | [Overview](../../../../src/renderer/Overview.tsx) | `npm run test:app -- tests/overview.spec.ts -g 'your own that can be merged'` |
| [Recent progress](list.md) | start-and-connection | Reading progress | [Recent](../../../../src/main/reviews.ts) | `npm run test:app -- tests/app.spec.ts -g 'Reading progress:'` |
| [Recent while signed out](list.md) | start-and-connection | Recently opened while signed out | [Style](../../../../src/renderer/list.css) | `npm run test:app -- tests/settings.spec.ts -g 'Recently opened while signed out:'` |
| [Failed pipeline](finish-review.md) | merge-request-conversation | Failed pipeline in the status bar | [Bar](../../../../src/renderer/Frame.tsx) | `npm run test:app -- tests/review.spec.ts -g 'Failed pipeline in the status bar:'` |
| [Narrow file list](reading-order.md) | reading-order | Narrow window | [List](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/app.spec.ts -g 'Narrow window:'` |
| [Read on with the keyboard](reading-order.md) | appearance | Read on in a file that just opened | [Keeper](../../../../src/renderer/keeper.ts) | `npm run test:app -- tests/clear-next-step.spec.ts -g 'Space reads on in a file'` |
| [Markdown](markdown.md) | markdown-view | Mermaid diagram | [Page](../../../../src/renderer/MarkdownFile.tsx) | `npm run test:app -- tests/app.spec.ts -g 'everything on a page'` |
| [Hidden in GitLab](markdown.md) | markdown-view | Comment in a changed file | [Text](../../../../src/renderer/render.tsx) | `npm run test:app -- tests/odd-text.spec.ts -g 'Comment in a changed file:'` |
| [Another address](markdown.md) | markdown-view | Another address | [Words](../../../../src/shared/blocks.ts) | `npm run test:app -- tests/odd-text.spec.ts -g 'Another address:'` |
| [HTML in a comment](markdown.md) | markdown-view | Comment of a review bot | [Tags](../../../../src/shared/html.ts) | `npm run test:app -- tests/html-in-comments.spec.ts -g 'Comment of a review bot:'` |
| [Script in a comment](markdown.md) | markdown-view | Script in a comment | [Tags](../../../../src/shared/html.ts) | `npm run test:app -- tests/html-in-comments.spec.ts -g 'Hostile HTML:'` |
| [Too much to lay out](markdown.md) | markdown-view | Too many levels | [Limits](../../../../src/shared/markdown-tree.ts) | `npm run test:app -- tests/odd-text.spec.ts -g 'Too many levels:'` |
| [Compare a spec](spec-compare.md) | markdown-view | Modified requirement | [Match](../../../../src/shared/openspec.ts) | `npm run test:app -- tests/app.spec.ts -g 'Modified requirement:'` |
| [File tree](file-tree.md) | reading-order | Switch to the tree | [List](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/reading-order.spec.ts -g 'Switch to the tree, First time'` |
| [File type icons](file-tree.md) | reading-order | Icons for known types | [Icon](../../../../src/renderer/FileIcon.tsx) | `npm run test:app -- tests/file-type-icons.spec.ts -g 'Icons for known types'` |
| [Reading order](reading-order.md) | reading-order | Block with steps | [Order](../../../../src/renderer/ReadingOrder.tsx) | `npm run test:app -- tests/reading-order.spec.ts -g 'Block with steps'` |
| [File with any name](reading-order.md) | reading-order | File with the name of a word of JavaScript | [Tables](../../../../src/shared/table.ts) | `npm run test:app -- tests/odd-text.spec.ts -g 'File with the name of a word of JavaScript:'` |
| [Reading order skill](reading-order.md) | reading-order | Local reading order check | [Checker](../../../../src/skill/reading-order.ts) | `npm run test:app -- tests/skill.spec.ts -g 'Local reading order check'` |
| [Continue reading](reading-order.md) | reading-order | Interrupted review | [Place](../../../../src/renderer/keeper.ts) | `npm run test:app -- tests/offline.spec.ts -g 'design.md line'` |
| [Mode of a file](code-diff.md) | file-modes | New link | [Words](../../../../src/shared/files.ts) | `npm run test:app -- tests/safer-reading.spec.ts -g 'New link, New program'` |
| [Certificate of GitLab](login.md) | start-and-connection | Certificates | [Main](../../../../src/main/main.ts) | `npm run test:app -- tests/safer-reading.spec.ts -g 'Certificates:'` |
| [Code diff](code-diff.md) | code-diff | Switch layout | [Diff](../../../../src/renderer/CodeDiff.tsx) | `npm run test:app -- tests/code.spec.ts -g 'Switch layout:'` |
| [Hidden lines](code-diff.md) | code-diff | Hidden lines | [Row](../../../../src/renderer/CodeFile.tsx) | `npm run test:app -- tests/code.spec.ts -g 'Hidden lines, Inline'` |
| [Next change](code-diff.md) | code-diff | Next change side by side | [Diff](../../../../src/renderer/CodeDiff.tsx) | `npm run test:app -- tests/clear-next-step.spec.ts -g 'Side by side: n goes'` |
| [Comments](comments.md) | writing-comments | Start a thread | [Threads](../../../../src/renderer/Threads.tsx) | `npm run test:app -- tests/app.spec.ts -g 'on a block, with the button'` |
| ["Not sent" in the list](comments.md) | writing-comments | The list says "Not sent" | [Review](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/code.spec.ts -g 'comes with the first word'` |
| [Typing while sending](comments.md) | writing-comments | Typing while a comment is on its way | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Typing while a comment'` |
| [More lines after a lost answer](comments.md) | writing-comments | More lines after a lost answer | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'More lines after'` |
| [Comment after another target branch](comments.md) | writing-comments | Comment after another target branch | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Comment on the version before'` |
| [Removed line after another target branch](comments.md) | writing-comments | Comment on a removed line after another target branch | [Places](../../../../src/shared/threads.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Removed line after'` |
| [Number of a removed line without its texts](comments.md) | writing-comments | Number of a removed line without its texts | [Names](../../../../src/renderer/review-context.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Number of a removed line without its texts'` |
| [Quote after another target branch](comments.md) | writing-comments | Quote after another target branch | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Quote after a new target branch, code that moved:'` |
| [Viewed after another target branch](watch.md) | reading-order | Viewed on the version before | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Viewed on the version before'` |
| [Part of a diagram](comments.md) | writing-comments | Part of a diagram | [Diagram](../../../../src/renderer/render.tsx) | `npm run test:app -- tests/diagram-parts.spec.ts -g 'a click on a box'` |
| [Pending comments](finish-review.md) | writing-comments | Add to review | [Pending](../../../../src/shared/pending.ts) | `npm run test:app -- tests/review.spec.ts -g 'Start a thread, and Add'` |
| [Finish review](finish-review.md) | finishing-a-review | Everything is sent | [Finish](../../../../src/renderer/Finish.tsx) | `npm run test:app -- tests/review.spec.ts -g 'Everything is sent:'` |
| [Summary after a lost answer](finish-review.md) | finishing-a-review | Summary that arrived after all | [Review](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Summary that arrived'` |
| [Approve after another target branch](finish-review.md) | finishing-a-review | Another target branch just before approving | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Another target branch'` |
| [Approval only in GitLab](finish-review.md) | finishing-a-review | Approval that GitLab refuses until the next push | [Finish](../../../../src/renderer/Finish.tsx) | `npm run test:app -- tests/text-never-lost.spec.ts -g 'Approval that GitLab refuses'` |
| [Finish review button](finish-review.md) | finishing-a-review | Reading comes first | [Header](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/review.spec.ts -g 'Reading comes first:'` |
| [After the decision](finish-review.md) | finishing-a-review | Back to the list after a decision | [Card](../../../../src/renderer/ReadingOrder.tsx) | `npm run test:app -- tests/clear-next-step.spec.ts -g 'Approve with every file viewed:'` |
| [Find on the page](find.md) | find-on-page | Next and previous | [Find](../../../../src/renderer/page-search.ts) | `npm run test:app -- tests/search.spec.ts -g 'Next and previous'` |
| [Search anything](search-anything.md) | search-anything | Open at the line | [Window](../../../../src/renderer/SearchAnything.tsx) | `npm run test:app -- tests/search-anything.spec.ts -g 'Open at the line:'` |
| [Unknown link](search-anything.md) | service-words | Link of something else | [Words](../../../../src/shared/link.ts) | `npm run test:app -- tests/search-anything.spec.ts -g 'Pasted link:'` |
| [Search anything](search-anything.md) | search-anything | Go to Settings | [Choices](../../../../src/renderer/appActions.ts) | `npm run test:app -- tests/search-anything.spec.ts -g 'Go to Settings:'` |
| [Speed](speed.md) | speed | List after a restart | [Budget](../../../../src/main/budget.ts) | `npm run test:app -- tests/instant.spec.ts -g 'After a restart it is there'` |
| [Stored merge request](speed.md) | speed | Slow GitLab | [Open](../../../../src/main/reviews.ts) | `npm run test:app -- tests/instant.spec.ts -g 'Slow GitLab:'` |
| [Long conversation](speed.md) | speed | Find a comment that is not drawn | [Near](../../../../src/renderer/near.ts) | `npm run test:app -- tests/instant.spec.ts -g 'finds a comment that is not drawn yet'` |
| [Pinned requirement](pinned-requirement.md) | pinned-requirement | Pin a scenario | [Strip](../../../../src/renderer/Pin.tsx) | `npm run test:app -- tests/pinned-requirement.spec.ts -g 'Pin a scenario, and read it above'` |
| [Coming back to a review](return.md) | return-visit | One new commit | [Since](../../../../src/renderer/Since.tsx) | `npm run test:app -- tests/return.spec.ts -g 'One new commit:'` |
| [Back in the conversation](return.md) | return-visit | Back in the conversation | [Conversation](../../../../src/renderer/Conversation.tsx) | `npm run test:app -- tests/return.spec.ts -g 'Back in the conversation, Something new above it'` |
| [Many threads to look up](return.md) | return-visit | Many threads to look up | [Turns](../../../../src/renderer/turns.ts) | `npm run test:app -- tests/return.spec.ts -g 'Many comments, and many commits since:'` |
| [Back in the file of last time](return.md) | return-visit | Push in another file | [Review](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/clear-next-step.spec.ts -g 'A push in another file, and'` |
| [A file without news](return.md) | return-visit | Viewed on a page without news | [Review](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/clear-next-step.spec.ts -g 'File that is not new:'` |
| [Staying up to date](watch.md) | start-and-connection | Something new | [Watch](../../../../src/shared/watch.ts) | `npm run test:app -- tests/watch.spec.ts -g 'Something new:'` |
| [Login](login.md) | start-and-connection | Sign in on gitlab.com | [Login](../../../../src/main/oauth.ts) | `npm run test:app -- tests/login.spec.ts -g 'sign in from the start'` |
| [Accounts](accounts.md) | accounts | Same merge request with two accounts | [Accounts](../../../../src/main/accounts.ts) | `npm run test:app -- tests/accounts.spec.ts -g 'Same merge request with two accounts:'` |
| [Add an account](accounts.md) | accounts | Add a second account | [Settings](../../../../src/renderer/Settings.tsx) | `npm run test:app -- tests/choose-account.spec.ts -g 'Add a second account,'` |
| [Name of the account](accounts.md) | accounts | Name on every screen | [Name](../../../../src/renderer/AccountName.tsx) | `npm run test:app -- tests/choose-account.spec.ts -g 'at 700 px it stands'` |
| [Choose an account](accounts.md) | accounts | Choose another account | [Name](../../../../src/renderer/AccountName.tsx) | `npm run test:app -- tests/choose-account.spec.ts -g 'Choose another account,'` |
| [Send as an account](accounts.md) | accounts | Finish review | [Finish](../../../../src/renderer/Finish.tsx) | `npm run test:app -- tests/choose-account.spec.ts -g 'Comment, Finish review:'` |
| [Link for another account](accounts.md) | accounts | Another account has access | [No access](../../../../src/renderer/NoAccess.tsx) | `npm run test:app -- tests/choose-account.spec.ts -g 'Another account has access,'` |
| [Sign out](accounts.md) | accounts | Sign out of the account on the screen | [Settings](../../../../src/renderer/Settings.tsx) | `npm run test:app -- tests/choose-account.spec.ts -g 'What signing out leaves,'` |
| [Remove an account](accounts.md) | accounts | Remove one of two accounts | [Accounts](../../../../src/main/accounts.ts) | `npm run test:app -- tests/remove-account.spec.ts -g 'Question before it goes, Remove one'` |
| [Data of an older cairn](accounts.md) | accounts | Update without a connection | [Store](../../../../src/main/store.ts) | `npm run test:app -- tests/accounts.spec.ts -g 'Update without a connection:'` |
| [Login expired](login.md) | start-and-connection | Login expired | [Login](../../../../src/main/oauth.ts) | `npm run test:app -- tests/watch.spec.ts -g 'Login expired:'` |
| [Other server](login.md) | start-and-connection | Link to another server | [Host check](../../../../src/main/oauth.ts) | `npm run test:app -- tests/app.spec.ts -g 'Link to another server:'` |
| [Other server, recent](list.md) | start-and-connection | Recent merge request on another server | [Open](../../../../src/main/reviews.ts) | `npm run test:app -- tests/app.spec.ts -g 'Recent merge request on another server:'` |
| [Other server, pending](list.md) | start-and-connection | Pending comments on another server | [Open](../../../../src/main/reviews.ts) | `npm run test:app -- tests/app.spec.ts -g 'Pending comments on another server:'` |
| [Other server, signed out](login.md) | start-and-connection | Not signed in | [Start](../../../../src/renderer/Start.tsx) | `npm run test:app -- tests/app.spec.ts -g 'Not signed in:'` |
| [Updates](updates.md) | app-updates | Version ready | [Updater](../../../../src/main/updates.ts) | `npm run test:app -- tests/app-updates.spec.ts -g 'Restart now:'` |
| [Check for updates](updates.md) | app-updates | Up to date | [Line](../../../../src/renderer/UpdateLine.tsx) | `npm run test:app -- tests/app-updates.spec.ts -g 'Already the newest:'` |
| [Intact release](updates.md) | app-updates | Damaged or other app | [Updater](../../../../src/main/updates.ts) | `npm run test:app -- tests/app-updates.spec.ts -g 'Damaged or other app:'` |
| [Settings](settings.md) | settings-page | Pick a theme | [Settings](../../../../src/renderer/Settings.tsx) | `npm run test:app -- tests/settings.spec.ts -g 'Open settings, Pick a theme'` |
| [Experiments](settings.md) | settings-page | Tabs for merge requests | [Settings](../../../../src/renderer/Settings.tsx) | `npm run test:app -- tests/tabs.spec.ts -g 'Find the experiments:'` |
| [Tabs off](tabs.md) | merge-request-tabs | The switch is off | [Tabs](../../../../src/renderer/tabs.ts) | `npm run test:app -- tests/tabs.spec.ts -g 'The switch is off at 1440 px'` |
| [Open in a tab](tabs.md) | merge-request-tabs | Open from the list, from Search anything and by a link | [App](../../../../src/renderer/main.tsx) | `npm run test:app -- tests/tabs.spec.ts -g 'Open from the list, from Search'` |
| [Go from tab to tab](tabs.md) | merge-request-tabs | Fast switching | [Rules](../../../../src/shared/tabs.ts) | `npm run test:app -- tests/tabs.spec.ts -g 'Fast switching:'` |
| [Text in another tab](tabs.md) | merge-request-tabs | Text that is not sent | [App](../../../../src/renderer/main.tsx) | `npm run test:app -- tests/tabs.spec.ts -g 'Text that is not sent, Text after'` |
| [Close a tab](tabs.md) | merge-request-tabs | Close the current tab | [Row](../../../../src/renderer/TabStrip.tsx) | `npm run test:app -- tests/tabs.spec.ts -g 'Close the current tab, Close another'` |
| [More tabs than fit](tabs.md) | merge-request-tabs | The menu | [Row](../../../../src/renderer/TabStrip.tsx) | `npm run test:app -- tests/tabs.spec.ts -g 'The menu: title'` |
| [Find an open tab](tabs.md) | merge-request-tabs | Type a word of a tab | [Window](../../../../src/renderer/SearchAnything.tsx) | `npm run test:app -- tests/tabs.spec.ts -g 'Open tabs with an empty field, Type a word'` |
| [Tabs after a restart](tabs.md) | merge-request-tabs | Restart | [Store](../../../../src/main/store.ts) | `npm run test:app -- tests/tabs.spec.ts -g 'Restart: the same tabs'` |
| [Tabs of an account](tabs.md) | merge-request-tabs | Sign out or remove an account | [Calls](../../../../src/main/calls.ts) | `npm run test:app -- tests/tabs.spec.ts -g 'Sign out or remove an account:'` |
| [No access](states.md) | states-and-failures | Merge request that GitLab does not give | [No access](../../../../src/renderer/NoAccess.tsx) | `npm run test:app -- tests/states.spec.ts -g 'No access:'` |
| [Page that stopped](states.md) | states-and-failures | Page that cannot be drawn | [Boundary](../../../../src/renderer/Boundary.tsx) | `npm run test:app -- tests/odd-text.spec.ts -g 'Page that cannot be drawn:'` |
| [Offline](states.md) | states-and-failures | Offline | [Status bar](../../../../src/renderer/Frame.tsx) | `npm run test:app -- tests/states.spec.ts -g 'Offline:'` |
| [Not on this computer](states.md) | start-and-connection | Never opened, and GitLab does not answer | [Open](../../../../src/main/reviews.ts) | `npm run test:app -- tests/clear-next-step.spec.ts -g 'Not on this computer:'` |
| [Too many requests](states.md) | states-and-failures | Too many requests | [List](../../../../src/renderer/Overview.tsx) | `npm run test:app -- tests/states.spec.ts -g 'Too many requests:'` |
| [Commits](commits-and-pipelines.md) | commits-and-pipelines | Commits by day | [Commits](../../../../src/renderer/Commits.tsx) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g 'Commits by day:'` |
| [Commits after another target branch](commits-and-pipelines.md) | commits-and-pipelines | Commits after another target branch | [Review](../../../../src/renderer/Review.tsx) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g 'Commits after another target branch:'` |
| [Pipelines](commits-and-pipelines.md) | commits-and-pipelines | 15 pipelines | [Pipelines](../../../../src/renderer/Pipelines.tsx) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g '15 pipelines:'` |
| [Job not run](commits-and-pipelines.md) | commits-and-pipelines | A manual job | [Pipelines](../../../../src/renderer/Pipelines.tsx) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g 'A job that has not run:'` |
| [Large job log](commits-and-pipelines.md) | commits-and-pipelines | A log of 10,000 lines | [Logs](../../../../src/main/logs.ts) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g 'A log of 10,000 lines:'` |
| [Long line in a log](commits-and-pipelines.md) | commits-and-pipelines | Very long line in a log | [Rules](../../../../src/shared/pipelines.ts) | `npm run test:app -- tests/odd-text.spec.ts -g 'Very long line in a log:'` |
| [Pipelines offline](commits-and-pipelines.md) | commits-and-pipelines | GitLab does not answer | [Pipelines](../../../../src/renderer/Pipelines.tsx) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g 'GitLab does not answer:'` |
| [Pipeline failed in the bar](commits-and-pipelines.md) | commits-and-pipelines | From the status bar | [Bar](../../../../src/renderer/Frame.tsx) | `npm run test:app -- tests/commits-and-pipelines.spec.ts -g 'From the status bar:'` |
| [Conversation](conversation.md) | conversation | The description as a page | [Conversation](../../../../src/renderer/Conversation.tsx) | `npm run test:app -- tests/conversation.spec.ts -g 'The description as a page'` |
| [Wide text](conversation.md) | conversation | Wide text in the description | [Style](../../../../src/renderer/conversation.css) | `npm run test:app -- tests/conversation.spec.ts -g 'Wide text in the description:'` |
| [Pictures of people](conversation.md) | conversation | Pictures of people | [Faces](../../../../src/main/faces.ts) | `npm run test:app -- tests/faces.spec.ts -g 'Pictures of people:'` |
| [Checks card](conversation.md) | conversation | Not mergeable | [Checks](../../../../src/shared/checks.ts) | `npm run test:app -- tests/conversation.spec.ts -g 'Not mergeable:'` |
| [Comments not sent](conversation.md) | conversation | One of several comments not sent | [Finish](../../../../src/renderer/Finish.tsx) | `npm run test:app -- tests/conversation.spec.ts -g 'One of several comments not sent'` |
| [File list](file-list.md) | file-list | Long path | [List](../../../../src/renderer/FileList.tsx) | `npm run test:app -- tests/file-list.spec.ts -g 'Long path, Tooltip'` |
| [Bar above a file](file-list.md) | file-list | Viewed, next in one place | [Bar](../../../../src/renderer/BarTools.tsx) | `npm run test:app -- tests/file-list.spec.ts -g 'Viewed, next in one place at 1440'` |
| [Open file in the list](file-list.md) | file-list | Stone of the open file | [Style](../../../../src/renderer/file-list.css) | `npm run test:app -- tests/file-list.spec.ts -g 'Stone of the open file'` |
| [Quiet Merge](merge.md) | merging | Quiet Merge until every file is viewed | [Checks](../../../../src/renderer/Checks.tsx) | `npm run test:app -- tests/merge.spec.ts -g 'Quiet Merge until every file is viewed'` |
| [Merge](merge.md) | merging | Merge after the dialog | [Merge](../../../../src/renderer/Merge.tsx) | `npm run test:app -- tests/merge.spec.ts -g 'Merge after the dialog:'` |
| [Merge, newer commit](merge.md) | merging | New commits between opening the Merge dialog and confirming | [Reviews](../../../../src/main/reviews.ts) | `npm run test:app -- tests/merge.spec.ts -g 'New commits between opening'` |
| [Merge when ready](merge.md) | merging | Merge when ready | [Merge rule](../../../../src/shared/merge.ts) | `npm run test:app -- tests/merge.spec.ts -g 'Merge when ready:'` |
| [Merged or closed](merge.md) | merging | Merged or closed | [Checks](../../../../src/renderer/Checks.tsx) | `npm run test:app -- tests/merge.spec.ts -g 'Merged or closed:'` |
| [Actions in GitLab](merge.md) | merging | Other actions open GitLab | [Checks](../../../../src/renderer/Checks.tsx) | `npm run test:app -- tests/merge.spec.ts -g 'Other actions open GitLab:'` |
| [Named steps](file-list.md) | file-list-steps | Eighty-seven files | [List](../../../../src/renderer/FileList.tsx) | `npm run test:app -- tests/file-list-steps.spec.ts -g 'Eighty-seven files:'` |
| [File filter](file-list.md) | file-list-steps | Filter across steps | [Groups](../../../../src/shared/file-groups.ts) | `npm run test:app -- tests/file-list-steps.spec.ts -g 'Filter across steps:'` |
| [Read it once](read-once.md) | read-once | The counted example | [Groups](../../../../src/shared/same-edit.ts) | `npm run test:app -- tests/read-once.spec.ts -g 'The counted example'` |
| [Reading themes](code-diff.md) | reading-restyle | Reading at 1440 pixels | [Diff](../../../../src/renderer/CodeDiff.tsx) | `npm run test:app -- tests/reading-restyle.spec.ts -g 'Reading at 1440 pixels in Light'` |

To add a feature, copy [List](list.md), keep its four headings and add a row.
Use the exact scenario name and a unique Playwright title fragment.
Run `./check --quick` to check links and test discovery, then run that row.
