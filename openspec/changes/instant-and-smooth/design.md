# Design

## Context

See proposal.md for why. All numbers come from invented data and a fake GitLab that waits 100 ms for each request.

- Small: a merge request of 10 files and 6 threads.
- Heavy: 70 open merge requests. One has 300 files, 500 threads, 1,500 comments, a file with 100 threads, a long Markdown file and a diff of 50,000 lines.

## Decisions

### 1. Two GraphQL questions for the list

One question for each list gives the state of the user as a reviewer, the pipeline and the merge state of every merge request in it. The login has the scope `api`, and [`read_api` would be enough](https://docs.gitlab.com/api/graphql/), so the login does not change. cairn sends it with GET, so the network rule of cairn that a check only reads stays the same.

Limits of [GitLab for a question](https://docs.gitlab.com/api/graphql/#limits):

| Limit | GitLab | The heaviest question of cairn |
| --- | --- | --- |
| Points for a signed-in user | 250 | 63 for the reviews, 51 for the own merge requests |
| Items on a page | 100 | 100, and cairn reads every page |
| Length | 10,000 characters | about 640 in the address |
| Time | 30 seconds | not known on gitlab.com |

GitLab documents the limit, not how it counts. The points above follow the rule that a list costs 1% more for each item. So cairn also asks GitLab for the real number (`queryComplexity`). Above 60% of the limit it takes half the page from then on.

An answer with an error is never used, also not when a part of the list is in it: GitLab sends such errors with HTTP 200. Then cairn asks once with smaller pages, and after that one by one. It remembers that for a day.

### 2. One budget for all requests

[GitLab.com counts requests for each user](https://docs.gitlab.com/user/gitlab_com/rate_limits/): 100 a minute on Free, 1,250 on Premium and 2,000 on Ultimate.

- At most 6 requests at once. A click goes first, then the list and the files of a text search, then reading ahead.
- After "too many requests", nobody asks before the time in `Retry-After`.
- Reading ahead stops below 40% of what GitLab still allows, and the list below 15%. A click that waits for an answer that cairn was reading ahead then asks for it itself.
- Reading ahead takes at most 30% of a minute, never more than 200 requests, and 40 while the limit is not known. It never asks for the same thing twice, and not while the window is hidden.

### 3. Stored first

`open` gives the stored version, and the window asks `confirm` after that. Confirming takes four small requests when nothing changed. A newer version takes the place of the stored one only when the user did nothing yet and the text of the page is the same. In every other case the user chooses.

What is read ahead stays in memory. Only what the user opens goes to the disk, so the limit of 20 merge requests with code on the disk stays.

### 4. Long pages

A thread far from the screen is a box with its name and its words, and without buttons. It is drawn 1,500 pixels before it comes on the screen, when it gets the focus, or when Cmd+F or a link goes to it. A list that is not in the page at all was the other option. Then Cmd+F, a screen reader and links do not find the words.

### 5. Colors

The diff library draws lines without colors, and cairn colors the words in those lines, as `colors.ts` describes. Before, the library drew all lines twice. In a diff of more than 5,000 lines, only the lines near the screen get colors. The coloring starts 200 lines above them, so a comment of more than 200 lines can have the wrong color there.

### 6. Loading the part for code

React keeps the fallback of a `Suspense` on the screen for 300 ms. The page now loads the part by itself and shows it when it is there. It starts 300 ms after the review opens, also when the user reads a text. Before, it loaded with the first code file. A page of text still never waits for it. Two old tests expected that the part was not loaded yet, which was only true on a quick computer. They now hold the part back and check that the text shows.

### 7. Search anything

The first 30 results are drawn with the key, and the rest right after. Main keeps what the last words found in each file. Longer words cannot be in a file without the shorter ones, so typing on skips those files. After a word was typed, the file of the chosen result is read ahead.

### 8. The files of a text search in a few questions

The first text search of a review asked GitLab for every changed file, one request each and four at a time. GitLab also answers for many files of one commit in one GraphQL question ([`repository.blobs`](https://docs.gitlab.com/api/graphql/reference/#repositoryblobs)). cairn sends it with GET, so it only reads.

Tried on gitlab.com on 23 December 2026, on a public project and without a login:

| What | Found |
| --- | --- |
| Points | 2 for each path, and 25 more for a page of 100. So 100 files cost 225. A login may spend 250, and no login 200. |
| Items on a page | 100 |
| The text | The same bytes as the file itself, for the 10 files that were compared. One of them has 546 kB. |
| A path that is not there | It is left out of the answer, without an error. |
| Length of the address | GitLab read 7,100 characters. cairn stays below 6,000. |

- cairn uses a text only when it has as many bytes as GitLab says the file has, and no mark for an unknown character. GitLab changes bytes that are not UTF-8 into readable text, and then the search would see other text than the page of the file.
- A file that is not in the answer is asked alone, as before: GitLab does not have it, calls it binary, or changed its bytes. So every message about a file stays the same.
- The first question goes alone. A GitLab that does not know it gets it once, and after that cairn asks file by file. When the list already found that GitLab answers no questions, cairn does not ask this one.
- A question that is too heavy is asked again for half the files.
- One question counts as one request in the budget, in the same lane as a file of a search.

A file that is asked alone after a question costs the request that it always cost. Only the question itself can be extra: at most one for each 100 files, when not one file of it could be used.

Heavy load, 287 files to read. Main (`162e957`) and this change in turn, 9 rounds, with a load between 2.5 and 5.3 on 8 cores:

| Wait | Before | Now |
| --- | --- | --- |
| first text search: all files | 7,640 / 8,803 / 8,803 ms | 344 / 353 / 353 ms |
| first text search: requests | 287 | 3 |
| first text search: the first line | 26 / 30 / 30 ms | 28 / 29 / 29 ms |
| first text search: the longest pause of the window | 29 / 42 / 42 ms | 20 / 34 / 34 ms |

Of the 344 ms, 300 ms is the moment that the window asks again. GitLab needs two turns of 100 ms: the first question, and then the other two together.
On the small load the 10 requests became 4, and the time stays 315 ms.

## Risks / Trade-offs

- [GraphQL on gitlab.com is not tested with a real account] → The plain lists stay, and cairn goes back to them by itself.
- [The window cleans its memory more often] → That costs a little time, and saves about 260 MB on the heaviest pages. Cleaning even more often saves 50 MB more, but made a small merge request slower.
- [The first text search of a review took longer than before] → Opening a review no longer reads the files of all threads, so the search asks for them. Since decision 8 that takes a few questions.
- [The question for many files is not tested with a real login] → It was tried without one. Any answer that cairn cannot use sends it back to file by file.

## Measured

On 22 December 2026, on Linux in the sandbox, with 8 cores, 60 frames per second and a load between 0.3 and 3.4. Before is `d2f5848`. Both versions ran one after the other, test by test, with the same tests. Each cell is the median, the 95% value and the slowest, in the unit of the row. Most numbers come from 15 runs. Idle time, clicking fast, one new comment, and the memory of the small load come from one, and the next file of the small load from 4.

"Promise" is what the owner asked for. `-` means that there was no number for it. "yes" means that the 95% value keeps it, and for a pause the slowest one. "median" means that only the median keeps it.

The fake also counts requests as GitLab does. The old version ran into the 1,250 requests a minute of Premium. That is where its waits of 30 seconds come from.

Heavy load:

| Wait | Promise | Before | Now | Kept |
| --- | --- | --- | --- | --- |
| start: from the click until the start screen | half of before | 151 / 167 / 167 | 173 / 190 / 190 | **no** |
| list after a restart: the rows, after the start screen | 50 ms | 1,616 / 1,689 / 1,689 | 0 / 0 / 0 | yes |
| list after a restart: all rows | 50 ms | 1,616 / 1,689 / 1,689 | 0 / 0 / 0 | yes |
| list after a restart: all statuses | 50 ms | 2,928 / 35,986 / 35,986 | 0 / 0 / 0 | yes |
| list after a restart: requests | 10 requests | 143 / 183 / 183 | 7 / 7 / 7 | yes |
| very first list: the first rows, after the start screen | - | 1,622 / 33,535 / 33,535 | 149 / 156 / 156 | - |
| very first list: all rows | - | 1,622 / 33,535 / 33,535 | 245 / 258 / 258 | - |
| very first list: all statuses | - | 2,970 / 36,020 / 36,020 | 245 / 258 / 258 | - |
| very first list: requests | 10 requests | 143 / 182 / 182 | 7 / 7 / 7 | yes |
| Refresh of the list: all rows | - | 1,500 / 30,034 / 30,034 | 260 / 279 / 279 | - |
| Refresh of the list: all statuses | - | 2,844 / 31,388 / 31,388 | 272 / 297 / 297 | - |
| Refresh of the list: requests | 10 requests | 142 / 173 / 173 | 3 / 3 / 3 | yes |
| first visit: from the top of the overview | 50 ms | 821 / 858 / 858 | 59 / 76 / 76 | **no** |
| first visit by link | - | 821 / 852 / 852 | 458 / 488 / 488 | - |
| back from a review: the first rows | 50 ms | 33 / 37 / 37 | 24 / 28 / 28 | yes |
| back from a review: all rows, checked | - | 1,514 / 30,684 / 30,684 | 265 / 277 / 277 | - |
| back from a review: all statuses, checked | - | 2,880 / 32,644 / 32,644 | 278 / 297 / 297 | - |
| back from a review: requests | 10 requests | 142 / 415 / 415 | 3 / 3 / 3 | yes |
| open a stored merge request again | 50 ms | 796 / 828 / 828 | 60 / 68 / 68 | **no** |
| open a stored merge request again: requests before the text | 0 requests | 20 / 20 / 20 | 0 / 0 / 0 | yes |
| open a stored merge request after a restart | 50 ms | 848 / 871 / 871 | 85 / 95 / 95 | **no** |
| use the list: search | 16 ms | 5.6 / 12.3 / 16 | 5.2 / 11.7 / 16.1 | yes |
| use the list: filter | 16 ms | 4.3 / 17.1 / 18.3 | 4.6 / 13.9 / 16.9 | yes |
| use the list: fold | 16 ms | 0.6 / 0.7 / 0.7 | 0.6 / 0.8 / 0.8 | yes |
| scroll the list: work per frame | 8.3 ms | 2.7 / 5.8 / 11.6 | 2.7 / 6.9 / 16.8 | yes |
| scroll the list: the longest pause | 50 ms | 9.7 / 18.3 / 18.3 | 5.9 / 7.1 / 7.1 | yes |
| the next file in the reading order | 50 ms | 173 / 548 / 548 | 54 / 77 / 77 | **no** |
| file list: switch between tree and reading order | 50 ms | 5.6 / 15.7 / 25 | 16 / 28 / 30 | yes |
| file list: mark as viewed, or not | 50 ms | 7.7 / 9.6 / 9.6 | 9.4 / 10.5 / 10.5 | yes |
| one new comment: requests for files | 0 requests | 3 / 3 / 3 | 0 / 0 / 0 | yes |
| conversation: readable | 100 ms | 221 / 247 / 247 | 28 / 47 / 47 | yes |
| conversation: the longest pause while it opens | 50 ms | 219 / 245 / 245 | 16.4 / 19.8 / 19.8 | yes |
| type one letter in an answer | 16 ms | 5.5 / 7.5 / 22 | 4.9 / 12.4 / 16.5 | yes |
| open an answer field | 16 ms | 27 / 59 / 59 | 22 / 29 / 29 | **no** |
| resolve or reopen: the longest pause of the window | 16 ms | 33 / 40 / 41 | 6.5 / 10.9 / 11.6 | yes |
| scroll the conversation: work per frame | 8.3 ms | 3.3 / 9.8 / 19.0 | 7.0 / 11.8 / 13.9 | **no** |
| scroll the conversation: the longest pause | 50 ms | 10.7 / 14.7 / 14.7 | 10.1 / 13.9 / 13.9 | yes |
| memory after the conversation | 500 MB | 991 / 1,063 / 1,063 | 517 / 520 / 520 | **no** |
| Cmd+K on the start screen: ready to type | 50 ms | 28 / 37 / 37 | 24 / 34 / 34 | yes |
| Cmd+K in a review: ready to type | 50 ms | 83 / 93 / 93 | 44 / 52 / 52 | median |
| Cmd+K: close the window | 16 ms | 65 / 73 / 73 | 30 / 34 / 34 | **no** |
| Cmd+K, each key: actions, merge requests and files | 16 ms | 5 / 25 / 28 | 3.8 / 16.5 / 19.2 | median |
| Cmd+K, typing: the longest pause of the window | 50 ms | 36 / 40 / 40 | 34 / 50 / 50 | yes |
| Cmd+K, text results: a word in every line | 100 ms | 43 / 52 / 52 | 51 / 55 / 55 | yes |
| Cmd+K, text results: a rare word | 100 ms | 46 / 62 / 62 | 52 / 70 / 70 | yes |
| Cmd+K, text results: one letter | 100 ms | 64 / 78 / 78 | 73 / 84 / 84 | yes |
| Cmd+K, arrow key through the results | 16 ms | 4.3 / 6.4 / 24 | 1.3 / 1.9 / 14.5 | yes |
| Cmd+K: open a file from it | 50 ms | 71 / 514 / 514 | 68 / 76 / 76 | **no** |
| Cmd+K: open a stored merge request from it | 50 ms | 840 / 29,929 / 29,929 | 66 / 79 / 79 | **no** |
| Cmd+K in the diff of 50,000 lines: ready to type | 50 ms | 11.5 / 37 / 37 | 35 / 40 / 40 | yes |
| first text search: the first line | - | 34 / 44 / 44 | 30 / 36 / 36 | - |
| first text search: all files | - | 3,973 / 3,993 / 3,993 | 7,628 / 7,641 / 7,641 | - |
| first text search: requests | - | 141 / 141 / 141 | 287 / 287 / 287 | - |
| first text search: the longest pause of the window | 50 ms | 18.6 / 20 / 20 | 28 / 32 / 32 | yes |
| scroll the results of Cmd+K: work per frame | 8.3 ms | 2.2 / 2.5 / 4.4 | 2.8 / 5.9 / 10.7 | yes |
| scroll the results of Cmd+K: the longest pause | 50 ms | 8.2 / 11.9 / 11.9 | 8.4 / 9.6 / 9.6 | yes |
| scroll the long Markdown file: work per frame | 8.3 ms | 4.8 / 9.4 / 21 | 4.6 / 8.7 / 12.8 | **no** |
| scroll the long Markdown file: the longest pause | 50 ms | 11.9 / 13.8 / 13.8 | 8.8 / 9.9 / 9.9 | yes |
| scroll the file with 100 threads: work per frame | 8.3 ms | 0.6 / 16.0 / 22 | 3 / 11 / 18.5 | **no** |
| scroll the file with 100 threads: the longest pause | 50 ms | 22 / 26 / 26 | 16.2 / 18.7 / 18.7 | yes |
| 50,000 lines: the text | - | 2,126 / 2,276 / 2,276 | 192 / 209 / 209 | - |
| 50,000 lines: colors on the visible lines after the text | 100 ms | 4,617 / 4,796 / 4,796 | 17 / 52 / 52 | yes |
| scroll 50,000 lines, side by side, steady: work per frame | 8.3 ms | 10.6 / 21 / 35 | 7.4 / 12.8 / 17.1 | **no** |
| scroll 50,000 lines, side by side, steady: the longest pause | 50 ms | 34 / 44 / 44 | 14 / 15.1 / 15.1 | yes |
| scroll 50,000 lines, side by side, very fast: work per frame | 8.3 ms | 22 / 38 / 101 | 9 / 31 / 78 | **no** |
| scroll 50,000 lines, side by side, very fast: the longest pause | 50 ms | 54 / 120 / 120 | 66 / 92 / 92 | **no** |
| scroll 50,000 lines, inline, steady: work per frame | 8.3 ms | 8.9 / 14.4 / 35 | 4.9 / 14.2 / 27 | **no** |
| scroll 50,000 lines, inline, steady: the longest pause | 50 ms | 18.5 / 22 / 22 | 26 / 28 / 28 | yes |
| scroll 50,000 lines, inline, very fast: work per frame | 8.3 ms | 8 / 24 / 36 | 7.7 / 18.6 / 40 | **no** |
| scroll 50,000 lines, inline, very fast: the longest pause | 50 ms | 35 / 54 / 54 | 37 / 46 / 46 | yes |
| memory after scrolling the heaviest pages | 500 MB | 964 / 1,068 / 1,068 | 702 / 718 / 718 | **no** |

Small load:

| Wait | Promise | Before | Now | Kept |
| --- | --- | --- | --- | --- |
| list after a restart: the rows, after the start screen | 50 ms | 327 / 344 / 344 | 0 / 0 / 0 | yes |
| very first list: the first rows, after the start screen | - | 324 / 348 / 348 | 127 / 132 / 132 | - |
| Refresh of the list: all rows | - | 214 / 247 / 247 | 141 / 160 / 160 | - |
| Refresh of the list: all statuses | - | 328 / 348 / 348 | 153 / 169 / 169 | - |
| Refresh of the list: requests | 10 requests | 4 / 4 / 4 | 2 / 2 / 2 | yes |
| first visit: from the top of the overview | 50 ms | 407 / 450 / 450 | 48 / 57 / 57 | median |
| first visit by link | - | 418 / 448 / 448 | 307 / 325 / 325 | - |
| back from a review: the first rows | 50 ms | 24 / 32 / 32 | 17.9 / 27 / 27 | yes |
| open a stored merge request again | 50 ms | 380 / 401 / 401 | 43 / 55 / 55 | median |
| open a stored merge request after a restart | 50 ms | 428 / 448 / 448 | 67 / 79 / 79 | **no** |
| the next file in the reading order | 50 ms | 170 / 187 / 187 | 52 / 66 / 66 | **no** |
| conversation: readable | 100 ms | 32 / 38 / 38 | 37 / 49 / 49 | yes |
| type one letter in an answer | 16 ms | 2.9 / 6.5 / 12.9 | 1.7 / 5.1 / 9.1 | yes |
| open an answer field | 16 ms | 13.8 / 17.6 / 17.6 | 12.8 / 22 / 22 | median |
| memory after the conversation | 500 MB | 484 / 484 / 484 | 441 / 441 / 441 | yes |
| Cmd+K in a review: ready to type | 50 ms | 27 / 33 / 33 | 27 / 32 / 32 | yes |
| Cmd+K: close the window | 16 ms | 15.9 / 17.6 / 17.6 | 16.2 / 22 / 22 | **no** |
| Cmd+K: open a file from it | 50 ms | 61 / 540 / 540 | 62 / 87 / 87 | **no** |
| Cmd+K: open a stored merge request from it | 50 ms | 397 / 403 / 403 | 47 / 54 / 54 | median |

What does not keep its promise, and why:

- **Start.** On the same display, an empty Electron window needs 120 ms until its first words, and cairn 204 ms, before and now. Half of 204 is less than Electron itself needs.
- **Opening and next file.** What is left is drawing: no request, and one or two frames of 16.7 ms on this screen.
- **Closing Search anything.** The browser makes the whole page usable again and measures it. `dialog.close()` alone takes 7 to 29 ms on the page with 500 threads.
- **Work for a frame.** In a large diff the library measures each line it draws (`reconcileHeights` in `@pierre/diffs` 1.7.3), and draws again when a height differs. Very fast, side by side, its longest task is also longer than before: 66 ms, was 54 ms.
- **An answer field.** It asks for its height, and then the browser measures the page.
- **Memory.** cairn starts with about 330 MB. After scrolling through the large diff the library keeps about 70 MB of measured lines.

Some things take longer than before, and stay below their promise: switching between the tree and the reading order (6 ms, now 16), and Cmd+K on the diff of 50,000 lines (12 ms, now 35). On the small load the conversation is there in 37 ms, was 32. In three other series the difference was 1 to 5 ms, less than one frame. The whole first text search takes 7.6 seconds instead of 4, see Risks.

Requests, for each scenario:

| Scenario | Before | Now |
| --- | --- | --- |
| First load of the list | 143 | 7, with what is read ahead |
| Refresh | 142 | 3 |
| Ten minutes on the start screen | 214 | 6 |
| Quickly through 299 files, for each file | 1.5 | 2.3 |
| Quickly through 299 files, the most in a minute | 442 | 683 |

Going quickly through files asks more than before, because the next files are read ahead. It stays below the 1,250 of Premium. Reading ahead stops when GitLab allows less.

## Checked against the day before, on 23 December 2026

After the features of this day, main (`0e9a09d`) ran against main from before them (`43d17f4`). The whole table of `tests/speed.spec.ts` ran on both, in turn, 2 rounds of 9 runs, on the same Linux sandbox with 8 cores and 60 frames per second. The load was 1.9 to 2.0 for the old version and 2.6 to 3.8 for the new one. Another agent used the machine, so the load is beside the numbers.

Each cell is median / 95% / slowest. Only the rows that changed are here. All other rows are the same within the noise.

| Wait, heavy load | `43d17f4` | Now | What it is |
| --- | --- | --- | --- |
| first text search: all files | 7,622 / 7,624 / 7,624 ms | 352 / 380 / 380 ms | faster, decision 8 |
| first text search: requests | 287 | 3 | fewer, decision 8 |
| first text search: requests, small load | 10 | 4 | fewer, decision 8 |
| use the list: search | 4.0 / 9.4 / 14.8 ms | 3.6 / 6.4 / 6.9 ms | faster |
| start: from the click until the start screen | 175 / 192 / 192 ms | 194 / 216 / 216 ms | open, see below |
| first visit: from the top of the overview | 45 and 52 ms | 63 and 68 ms | open, see below |
| scroll the conversation: work per frame | 7.0 / 12.4 / 20.1 ms | 9.5 / 59.2 / 229 ms | open, see below |
| scroll the conversation: the longest pause | 9 and 17 ms | 41 and 229 ms | noise, see below |
| scroll 50,000 lines, side by side, very fast: work per frame | 8.9 / 40.3 / 92.7 ms | 11.3 / 123 / 373 ms | load, see below |

What these rows are:

- **The long pause in the conversation is noise.** Only that test ran again, 5 times for each version in turn, with a load of 1.9 to 3.8. The longest pause was 31, 13, 9, 15 and 15 ms before, and 16, 16, 22, 29 and 19 ms now. Both stay under the promise of 50 ms.
- **Scrolling the conversation costs about 1.5 ms more work for each frame.** In the same 5 rounds the median was 7.3 to 8.1 ms before and 8.5 to 9.6 ms now. The 95% value went from 12 to 14 ms to 14 to 15 ms. It stays under one frame of 16.7 ms. Which feature costs it is not found yet.
- **The start is not clearly slower.** In the table it is 19 ms slower. When only the start ran, 4 times for each version in turn with a load of 3.0 to 3.7, it was 179, 179, 189 and 185 ms before, and 184 and 186 ms now.
- **The first visit from the overview is 15 to 20 ms slower**, with only 2 runs for each version. It misses its promise of 50 ms, as it did in the table above. Which feature costs it is not found yet.
- **The fast scroll of 50,000 lines side by side follows the load.** With a load of 1.6 the 95% value was 24 ms on the new version. With a load of 6.1 it was 123 ms. The median was 8.9 and 9.5 ms before and 11.3 ms now with a low load. The guard of 12.5 ms in `./check` is close to that, so on a busy computer this row can fail.

Since `#16` the conversation has no file list. The speed test "files, the list and one new comment" still looked for the list there, and failed with the small load. It now goes to the files first.

To check main again, on a quiet computer:

```
CAIRN_CHECK=1 npm run build && CAIRN_MEASURE=now CAIRN_RUNS=9 npx playwright test tests/speed.spec.ts -g "heavy: (start|the overview|the conversation|the large pages)"
```

The rows to read are the five open rows of the table above.

## Scrolling on GitHub's Mac

Old (06e8b67) and new code in turn on one virtual Mac of GitHub, window hidden, 2 rounds each, 2026-12-22. Cells show the medians of round 1 and 2 in ms.
The old code does not reach the scroll limits there either, so `./check` prints these numbers on that Mac and does not hold them. Any other computer holds them.

| Page | Time per frame, old | now | Longest pause, old | now |
|---|---|---|---|---|
| Conversation of 500 threads | 99 and 99 | 83 and 96 | 54 and 118 | 37 and 60 |
| 50,000 lines, side by side, steady | 51 and 52 | 50 and 50 | 122 and 142 | 67 and 78 |
| 50,000 lines, side by side, very fast | 35 and 33 | 17 and 17 | 207 and 110 | 268 and 245 |
| 50,000 lines, inline, steady | 42 and 35 | 37 and 49 | 133 and 56 | 115 and 157 |
| 50,000 lines, inline, very fast | 17 and 17 | 17 and 17 | 189 and 112 | 123 and 154 |

Worse than before: the longest pause side by side, very fast, and the work per frame in the conversation (5.0 and 7.8, now 13.8 and 12.9).
Better: memory after the heaviest pages, 878 and 764 MB, now 536 and 516 MB.

Other times differ a lot between two runs of the same code on that Mac: the start took 964 ms in one run and 1,150 ms in the next.
So there a time may take three times its limit in `./check`. Counts of requests and memory keep their limit.

## A click while the file comes in

A file that comes in draws its bar again, with more buttons, so "Viewed, next" is another button at another place. A click that was halfway got lost.
It also happened before this change. Now the new button gets that click. Proof: "The file comes in while the mouse button is down" in `tests/instant.spec.ts`.
