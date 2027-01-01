# Design

## Context

See proposal.md for why. This design starts from the code after `multiple-accounts`, with steps A to D of the audit on testability done: a stricter fake GitLab, tests that open a merge request as the app does, one owner for "the same version" (`src/shared/refs.ts`), and a `gitlab.ts` that only gives types of cairn itself.

What the code does now:

- `gitlab.ts` holds every question to GitLab. `reviews.ts` holds the rules of cairn: turns, versions, unsent texts, lost answers. `overview.ts` holds the list. `accounts.ts` wires them into one stack for each account.
- A pending comment is also a private draft in GitLab, with a number of its own. Finishing a review publishes those drafts by number, then approves, then sends the summary.
- GitLab keeps a list of versions. cairn finds "the version that the user reviewed" by the time of a system note.
- "GitLab", "merge request", "pipeline" and "!" are in about 200 texts, also in main.

Words used below. A **stack** is all parts of one account: store, login, `gitlab`, `reviews`, `overview` and the rest. **REST** and **GraphQL** are the two ways to ask GitHub something: REST has an address for each thing, and GraphQL takes one question with the fields you want. A **pending review** is a review on GitHub that only its writer can see. A **force push** replaces commits that were already there. The **merge base** is the commit of the target branch where the work started.

All pages of GitHub named here were read on 2026-12-26. "Not proven" means: no page of GitHub says it. Those things are measured first, see "Measure first".

## Goals / Non-Goals

**Goals:**

- GitLab keeps working as it does. Its tests prove it, without new expectations.
- The rules that protect texts stay in one place, for both services.
- No secret in the app, and no permission that reviewing does not need.
- cairn never claims something about GitHub that it cannot know.

**Non-Goals:**

- A plugin layer, or room for a third service.
- An interface with functions that only one service has.
- Making GitHub look like GitLab where it is different. Then cairn says so.

## Decisions

### 1. Sign in: a GitHub App with a code (device flow)

GitHub has two kinds of apps and two ways to sign in.

| | GitHub App | OAuth app |
| --- | --- | --- |
| What it may do | Each permission apart, read or read and write ([permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps)) | For private repositories the scope `repo`: read and write on all code, settings and hooks ([scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps)) |
| Where | Only where somebody installed it, for all or for chosen repositories | Everywhere the user can go |
| Life of the login | 8 hours, renewed for up to 6 months ([renewing](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens)) | Until it is ended |
| Organisations | Blocked until an owner installs it. An administrator of a repository can do it too, when the app asks nothing of the organisation itself | Blocked by default in new organisations, until an owner approves it ([restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions)) |

| | Code (device flow) | Browser that comes back (PKCE) |
| --- | --- | --- |
| Needs a secret | No, also not to renew | **Yes**, `client_secret` is required to get and to renew a login ([signing in](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)) |
| For the user | Paste a code of 8 characters | Only click |

**Chosen: a GitHub App with the device flow.** It has the least access, and it is the only way without a secret. The way that cairn uses for GitLab (PKCE, `127.0.0.1:47823`) works on GitHub too, but [GitHub makes no difference between apps with and without a safe place for a secret](https://github.blog/changelog/2025-07-14-pkce-support-for-oauth-and-github-app-authentication/). cairn is public, so its secret would be public.

The pages of GitHub do not agree. The [page about signing in](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) says that desktop apps should use the device flow. The [best practices](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app) prefer the browser, accept a secret inside the app, and warn that somebody can send a user a code to steal a login. cairn answers that warning with one sentence beside the code (spec "Code that somebody else sends"). A secret that everybody can read protects nobody.

How it goes:

1. cairn asks a code: `POST https://github.com/login/device/code` with the client id. GitHub gives a code, an address, how long it is good (15 minutes) and how often cairn may ask (every 5 seconds).
2. The user pastes the code at `github.com/login/device` and allows cairn. cairn asks until GitHub gives the login. `slow_down` makes the pause 5 seconds longer. `expired_token`, `access_denied` and `device_flow_disabled` each have own words.
3. cairn asks `GET /user` before it uses or stores the login, as decision 3 of `multiple-accounts` says.

**Choose the account.** With PKCE there is `prompt=select_account`. For the device flow no page names such a choice. So cairn says that the account in the browser counts, and offers the address for a private window.

**Renew.** `POST https://github.com/login/oauth/access_token` with the client id and the renewal token. The [page](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens) says that `client_secret` is "Required unless the user access token was generated using the device flow". The whole choice stands on that, so it is also measured (M7). If it is not true, the user signs in again every 8 hours, and then this decision must be made again. The page also says that after renewing "that refresh token and the old user access token will no longer work". So a renewal token works once, and a request that still has the old access token gets a 401. The rule "renew once, for everybody who waits" of `oauth.ts` is needed here too.

**End.** The normal way to end a login needs the secret. `POST https://api.github.com/credentials/revoke` does not: it takes both tokens without a login ([page](https://docs.github.com/en/rest/credentials/revoke)). GitHub made it for tokens that leaked, and using it to sign out is a choice of cairn. The answer 202 means "accepted", not "done". The page says that owners hear about it, "except for agent tokens and stateless user-to-server tokens". Whether that is the token of cairn is measured (M7). If measuring shows that the mail is alarming, cairn only removes the login here and shows the page of GitHub where the user can end it.

**Permissions**, all asked from the first day, because [each installation must approve a new permission again](https://docs.github.com/en/apps/maintaining-github-apps/modifying-a-github-app-registration):

| Permission | Level | For |
| --- | --- | --- |
| Metadata | Read | Always on |
| Pull requests | Read and write | List, conversation, comments, reviews |
| Contents | **Read** | Files, comparing versions |
| Checks, Commit statuses, Actions | Read | Pipelines and logs |

No permission of an organisation and no "Administration", so an administrator of a repository can install it too ([installing](https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party)). Steps 3 to 5 only read, and the code has no function that writes until step 7.

**What a user sees when an organisation did not install it.** Nothing: GitHub answers 404 for private things. So a list can look empty while work waits. That is worse than an error. `GET /user/installations` gives the places that cairn can see. cairn names them below the list, with the link `https://github.com/apps/<name>/installations/new`. It cannot name what it cannot see. An organisation with single sign-on (SAML) can also need a new sign-in there first ([page](https://docs.github.com/en/enterprise-cloud@latest/apps/using-github-apps/saml-and-github-apps)).

Public repositories can be read without an installation ([2023-04-27](https://github.blog/changelog/2023-04-27-graphql-improvements-for-fine-grained-pats-and-github-apps)). Writing there probably fails: the only source is [a question of a user from 2019](https://github.com/orgs/community/discussions/24446). It is measured.

Rejected: a personal token that the user pastes. No app is needed, but the user must choose permissions by hand, and a wrong choice gives far too much access.

### 2. The border in the code: one set of rules, and one file for how each service sends a review

`reviews.ts` calls 30 different functions of `gitlab.ts`. They were read one by one:

| Group | Functions | Same meaning on GitHub? |
| --- | --- | --- |
| Reading | `snapshot`, `read`, `mark`, `targetHead`, `threads`, `commits`, `text`, `texts`, `raw`, `size`, `folder` | Yes |
| Room for requests | `ahead`, `details`, `hurry`, `onlyAhead` | Yes |
| One text | `createThread`, `reply`, `general`, `resolve` | Yes |
| Versions | `versions`, `versionOf` | **No.** GitHub has no list of versions. The question behind it is the same |
| Pending comments | `drafts`, `createDraft`, `changeDraft`, `dropDraft`, `publish` | **No.** GitHub has one pending review for a person, not a number for each comment |
| Decision | `approve`, `review`, `takeBack`, `merge` | **No.** On GitHub the decision, the summary and the comments are one thing. Taking back is not possible, and merging is not in this change |

Three shapes, judged by which files must change together:

| Later change | A. `github.ts` has all functions of `gitlab.ts` | B. Own `reviews.ts` and `overview.ts` for each service | C. Shared rules, own sending |
| --- | --- | --- | --- |
| A lost text is found in another way (`settle`, `sendOne`) | 1 file | 2 files, the same rule twice | 1 file |
| "Newer version" also looks at the target branch (`finish`, `merge`) | 1 file | 2 files | 1 file |
| GitLab changes how drafts are published (`sync`, `push`, `publish`) | `gitlab.ts` and `reviews.ts`, which GitHub also uses | GitLab files only | `gitlab-sending.ts` only |
| GitHub sends a review as one whole | Not possible without lying: `publish(ids)` cannot choose, `approve` is a second review, `review('reviewed')` means nothing | GitHub files only | `github-sending.ts` only |
| New lines since a review (`lookBack`, `isNew`, `reviewedText`) | 1 file, but `versions()` gives an invented list | 2 files, about 75 lines twice | 1 file |
| A row of the list gets another status (`itemOf`, `check`) | 1 file | 2 files | 1 file |

**Chosen: C.** B has the rules that protect texts twice, in files of 1,048 and 249 lines. A makes GitHub pretend. C moves about 110 lines of `reviews.ts` and 55 of `overview.ts`, and leaves the rest where it is:

```text
accounts.ts  chooses by the service of the account
  │
  ├─ GitLab: gitlab.ts ──┬─ reviews.ts ── gitlab-sending.ts   (drafts, publish, approve, take back, merge)
  │                      └─ overview.ts ─ gitlab-lists.ts     (the plain lists, when one question is too heavy)
  │
  └─ GitHub: github.ts ──┬─ reviews.ts ── github-sending.ts   (one pending review, then send it)
                         └─ overview.ts                       (one question)
```

- **The shared type is made from `gitlab.ts`.** `type Forge = Pick<GitLab, 'snapshot' | 'threads' | …>` names only the functions of the first three groups that both really have. It is not an interface that somebody writes and keeps up by hand. It grows with each step, so no function of GitHub is there before something uses it.
- **Sending** is two files that share one function: `deliver`, which sends the review. `finish` in `reviews.ts` keeps its guards: look for a newer version, the list that the user saw, empty comments, what may be chosen, and what to remember. Only what stands between those moves.
- **What only GitLab has stays only in `gitlab-sending.ts`:** `sync` (make the drafts there and the pending comments here the same), `drop` (remove one draft there), `takeBack` and `merge`. `reviews.ts` asks whether this service has them, and TypeScript does not let it call them without that question. On GitHub a pending comment is only here, so `github-sending.ts` has no empty versions of them.
- **Three questions replace the list of versions** in `reviews.ts`: which version did the user review last, which version was there when this comment was written, and what are the files and commits of that version. GitLab answers with its list and the times, as now. GitHub answers with the commit that it keeps with every review and every comment. `gitlab.ts` keeps `versions` for itself.
- **Places.** `positionOf` and `filePosition` are imported from `gitlab.ts` today. They become functions of the service. What they give is stored with the text as now, and only that service reads it. For GitHub it is the path, the lines, the sides and the commit, or nothing when the line is too far from a change. "Nothing" already leads to "put it on the whole file".
- **Status words.** `checks.ts` and `pipelines.ts` know the words of GitLab, such as `need_rebase` and `running`. Those stay as the words of cairn, because they are also stored. `github.ts` has two small tables that turn the words of GitHub into them.
- **The list.** `overview.ts` gets the function that reads all rows. For GitLab that is `atOnce` with its plain lists behind it, in `gitlab-lists.ts`. Only that one also gives a way to ask the state of a row later (`reviewers`). For GitHub it is one question.
- **The login.** The rules of `oauth.ts` stay for both: renew once, store before use, never the login of another person, one try after 401. What differs goes in as a small object: the addresses, how a sign-in goes, how to renew and how to end. GitLab's part stays in `oauth.ts`, and the one of GitHub is in `github-login.ts`.

Hidden rules of GitLab in the shared code, found while reading, and what happens with each:

| Where | What it assumes | What changes |
| --- | --- | --- |
| `findArrived` and `lastNote` in `threads.ts` | One row of numbers for all comments, and a new one is higher | On GitHub, comments on lines, general comments and reviews are three kinds, and no page says that numbers grow. A text that goes to GitHub keeps the numbers of the own comments that already had the same words. Another number means that it arrived. GitLab keeps its rule |
| `reviewOf` in `reviews.ts` | The number of a system note says which review is newer | It goes into the first of the three questions. For GitHub another number of the review is another review |
| `lastDecision` in `since.ts` | A decision is a sentence in a system note | Only `gitlab.ts` calls it. `github.ts` reads `viewerLatestReview` |
| `samePlace` and `imported` in `pending.ts` | Names of fields of GitLab | They belong to `sync`, and only GitLab has work there |
| `choices` in `pending.ts` | The reasons of GitLab why somebody may not approve | It gets the reason with the snapshot, in `standing` |
| `budget.ts` | Limits for a minute, in headers with the names of GitLab | The names of the headers and the length of the period go in. GitHub counts by the hour, so reading ahead gets a sixtieth of its part each minute |
| `faces.ts`, `link.ts`, `onlyOurHost`, `folderName` in `accounts.ts` | gitlab.com | See Files |

### 3. The words: three differ, and one file knows them

| | GitLab | GitHub |
| --- | --- | --- |
| Name | GitLab | GitHub |
| What is reviewed | merge request | pull request |
| Sign | ! | # |

These three are on every page of the website, in every link and in what colleagues say. If cairn used one word for both, the user would have to translate each time they switch. For everything else, one word is easier. So the rule is short: **three words change, all others never do.** Also "pipeline" stays. The tab of GitHub is called "Checks", but cairn already has a card "Checks" with another meaning, and two things with one name are harder to read than one name on two websites.

- `src/shared/words.ts` has this table, by service. `Service` in `connection.ts` gets its values from it. A screen gets the words from the account that it already knows. Messages of main get them from the stack.
- A rule in `scripts/ratchet.mjs` counts "GitLab", "GitHub", "merge request", "pull request" and the sign before a number in texts outside `words.ts`. The number may only go down. What is only true for one service, in `gitlab*.ts` and `github*.ts`, does not count.

Rejected:

- One neutral word, such as "change" or "review". It is a third word to learn, and "review" already means what the user sends.
- The words of the website everywhere: "repository", "base branch", "checks", "conversation". That is about ten words that change at each switch.

### 4. The list: one question

One question in GraphQL with three searches: `review-requested:@me`, `reviewed-by:@me -author:@me` and `author:@me`, each with `is:pr is:open archived:false`. [The first one also finds a request through a team](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests), and a request goes away after the review. That is why the second search is there.

- With each pull request come its last commit, draft, merge state, state of the checks, `reviewDecision`, `viewerLatestReview`, who is asked, and which threads are open. So a row needs no question of its own. With REST it would be about 4 for each row.
- "Asked through a team" is: found by the first search, and the user is not in the list of who is asked. cairn does not show the name of the team, because that can need a permission of the organisation.
- Cost by the [formula of GitHub](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api): 3 searches of 50, with 2 lists in each pull request, is (3 + 300) / 100, so about 3 points. The list looks every 5 minutes. That is about 40 of the 5,000 points in an hour. A test counts it.
- Limits: 100 for each page, 1,000 results for each search, and 10 seconds for an answer. With `incomplete_results`, a time-out or an error beside a part of the data, cairn asks 25 at a time once, and after that shows the stored list.
- Places that cairn can see: `GET /user/installations`, once at the start, when the user asks to check, and once an hour.

### 5. Reading

- **One version.** `GET /pulls/{n}` gives the last commit, and [comparing](https://docs.github.com/en/rest/commits/commits#compare-two-commits) it with the target branch gives the merge base. The page of a pull request also shows the changes from the merge base. The list of files cannot be asked for a commit. So cairn reads the last commit before and after it, and reads again when it differs.
- **Files.** [At most 3,000](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files), 100 for each page. `patch` is missing for a large file and for one that is not text. Then cairn reads both texts and makes the changes itself, as it does now for GitLab. The [limits of GitHub](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits) for one diff: 20,000 lines or 1 MB in all, and 500 KB for a file.
- **Texts.** GraphQL gives up to 100 files with one question, with `isTruncated` and `isBinary`. A text that was cut is asked alone.
- **An older version** (for "since your review"): comparing gives at most 300 files, on the first page only. The commit comes from the review. What cairn stored itself goes first.
- **After a force push**, GitHub keeps the old commit for some time. How long is not in its documentation. The pull request remembers which commits were replaced (`HeadRefForcePushedEvent`). When a commit is gone, the existing words for GitLab are used: cairn cannot tell what is new.
- **Threads** come from GraphQL (`reviewThreads`), because only that knows whether one is resolved, and `viewerCanResolve`. A thread gets two new facts: the user may not resolve it, and nobody can answer it. Without them, all is as now. A thread stays open when the user may not resolve it.
- **"Changed since your last words"**: GitHub does not say when the lines of a thread changed. cairn compares the commit of the thread with the last one. When the user answered later, cairn does not know which version they saw, and does not put the thread in "Go through your threads" for that reason alone.
- **Pipelines.** One pipeline is everything that ran for one commit. The field `statusCheckRollup` of a commit in the [schema](https://docs.github.com/en/graphql/overview/public-schema) gives its state. Runs and jobs of Actions come from REST. A log is [a link that works for 1 minute](https://docs.github.com/en/rest/actions/workflow-jobs#download-job-logs-for-a-workflow-run), on another host. cairn follows it once, without the login, only over https, and with the same limit of 20 MB.
- **Only reading with POST.** GraphQL of GitHub always uses POST. For GitLab, "GET" proves that cairn only reads. Here `github.ts` has two functions: `ask` refuses everything that is not a `query`, and `write` is the only one that can send a `mutation` or a REST request that changes something. The fake GitHub checks both.

### 6. Pending comments stay here, and a review goes out in three steps

GitHub keeps [one pending review](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request) that only the writer sees. That there can be only one is not in the documentation. Other programs report the error 422 "User can only have one pending review per pull request".

**When does a pending comment go to GitHub? Only at the click on "Send".** If cairn did it at "Add to review", as on GitLab, then:

- "Send now" for another comment would probably fail as long as something waits;
- a review has one commit, so comments on two versions would not fit in it;
- cairn and the website would write in the same review.

The price: pending comments are not on another computer. The status bar already says "kept on this computer".

**How a review goes out:**

| Step | Request | Other people see | When the answer gets lost |
| --- | --- | --- | --- |
| 0. Look | The newest version, and whether this user has a pending review | – | Stop. Nothing happened |
| 1. Start | `addPullRequestReview` with `commitOID` = the commit that was read and the summary, **without** a decision | Nothing | Look for the pending review. Empty, with this commit and this summary: it is ours |
| 2. Fill | One request with `addPullRequestReviewThread` for each line or file, and `addPullRequestReviewThreadReply` for each answer | Nothing | Remove our pending review, and start again |
| 3. Send | `submitPullRequestReview` with the decision | **Everything at once** | Read the review by its number. `PENDING`: it did not go out. Anything else: it did |

- The number of the review goes to the disk after step 1. So also after a crash, step 3 can be checked by number, and not by comparing words. Two reviews cannot happen: a second try first looks at that number.
- A pending review that is not ours stops everything at step 0, with words and a link. cairn never sends or removes it.
- When GitHub refuses one comment in step 2, nobody saw anything. cairn removes the pending review and asks what to do.
- General comments that wait go below the summary, each after an empty line. GitHub has no place for them in a review.
- Comments that do not belong to the version on the screen are not sent by themselves. Only their quote and their lines in words can go, on the whole file.

Rejected:

- REST with everything in one request (`POST /pulls/{n}/reviews` with `comments` and `event`). It is one step less. But its comments cannot be an answer in a thread or on a whole file. Then a review with an answer in it goes another way than one without, and each has its own rule for a lost answer.
- Each comment as a request of its own, and the decision after it. The author gets a notification for each, and a stop halfway leaves a half review that everybody sees.

**One comment, "Send now"**: REST, `POST /pulls/{n}/comments` with `commit_id`, `POST …/comments/{id}/replies`, or `POST /issues/{n}/comments`. The existing `sendOne` looks for it after a lost answer.

### 7. Approve what was read: GitHub does not refuse a push in between

GitLab refuses an approval when the commit is not the last one (`sha`). GitHub has a commit with each review (`commitOID`, `commit_id`). The documentation only says that a comment on an older commit can become outdated. It does not say that GitHub refuses. So cairn cannot promise that. It does this:

1. It looks right before sending. A newer version stops everything.
2. It sends with the commit that was read. The website then shows which commit was approved.
3. It looks after sending. If the last commit is another one, it says so at once.

The time between 1 and 2 is under a second or a few seconds. When a project uses ["dismiss stale approvals"](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), GitHub takes the approval away itself after a push. **cairn cannot take an approval back**: that needs the right to dismiss reviews. So the words after a push in between offer "Request changes", which replaces it.

If measuring shows that step 3 of decision 6 puts the review on the newest commit, the approval goes in one REST request (`event: APPROVE` with `commit_id`), after the comments went out as a review with "Comment".

### 8. Merging is not in this change

What it would take, so that question 1 can be answered:

- Permission "Contents: read and write" ([list](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps)). With it, the login on this computer can also push code.
- `PUT /pulls/{n}/merge` has `sha`, and answers 409 when it is not the last commit. So this promise is as strong as on GitLab. [`merge-async`](https://docs.github.com/en/rest/pulls/pulls) is the newer way, also for a merge queue.
- The methods of the project: merge, squash and rebase. The dialog of cairn only knows squash or not.

It would be one more step after step 8, with its own proposal.

### 9. What is different on each screen

| Screen | GitLab | GitHub |
| --- | --- | --- |
| Add an account | Click in the browser | Paste a code in the browser |
| List | All projects of the user | Only places that added cairn, named below the list. Also reviews asked through a team |
| Overview, "Checks" | The reason is always known | Sometimes only "The rules of this project block the merge." |
| Overview, merge | Merge, or when the pipeline passes | "Merge on GitHub" |
| Files | All, or a message | At most 3,000, with a message |
| Since your review | From the list of versions | From the commit of the review. At most 300 files, and it can fail after a force push |
| Commits | All | At most 250 ([REST](https://docs.github.com/en/rest/pulls/pulls#list-commits-on-a-pull-request)), with a message |
| Pipelines | Stages of the project | Each workflow is a stage. "Other checks" have no log in cairn |
| Conversation | Everybody may resolve who may comment | The author, or who may write. A general comment has no answer |
| Comment on a line that did not change | Yes, in a changed file | Only near a change. Otherwise on the whole file, with the lines named |
| Pending comments | Also a private draft in GitLab, on every computer | Only on this computer |
| Finish review | Comments, approval and summary one after the other | All at once. Sometimes a summary is required |
| After approving | "Take back approval" | "GitHub keeps an approval." |

GitHub also has things that cairn does not show: the merge queue, viewed files of the website, dismissed reviews of others (only that they are dismissed), and requests to a team by name.

### 10. A fake GitHub that is as strict as the fake GitLab

`tests/fake-github.ts` keeps its state in a folder, takes the user from the login, logs every request with its user, and can lose, drop or cut an answer once, as `fake-gitlab.ts` does. A request that it does not know gives an error and fails the test.

**It checks against what GitHub publishes.** GitHub has a [description of its REST API](https://github.com/github/rest-api-description) (MIT) and a [GraphQL schema](https://docs.github.com/en/graphql/overview/public-schema).

- `scripts/github-api.mjs` takes only the addresses and types that cairn uses, and writes them to `tests/github-api.json` and `tests/github-schema.graphql`, with the date. The whole files are 14.6 MB and 1.6 MB, and do not go into the repository. The parts are 24 KB and 13 KB. The script runs by hand. A test never needs the network.
- GitHub has a description for [each version of its REST API](https://docs.github.com/en/rest/about-the-rest-api/api-versions). cairn uses 2026-03-10, and every REST request must name it in `X-GitHub-Api-Version`. Without that name, GitHub answers as in 2022.
- For each REST request, the fake checks the address, the method, required and unknown fields, and the allowed values. Its own answers are checked too: a status code that GitHub does not name, or a field with another type, fails.
- Each GraphQL question is checked against the schema with the package `graphql`, only for tests. That is a new development dependency, for the reason that checking a question by hand would be a second, weaker parser.
- The descriptions do not say everything. What was measured (below) is written in the fake with a link to the measurement in this file.

**Rules the fake must keep, or a test would pass by mistake:**

- One pending review for each user and pull request, visible for nobody else, also not in a question of another user.
- A comment on a line outside the changes is refused.
- Private things of an account that did not install cairn give 404, and are not in a search.
- A renewal token works once, and the old access token ends with it. A login of 8 hours ends.
- An approval of the author is refused. A push between two requests can be set up.
- An answer in GraphQL with status 200 can hold errors and a part of the data.
- A fake GitLab and a fake GitHub run in one test, and each fails when it gets a login of the other.

### 11. Two services on one computer

- The key is `github_github.com_<number>`, and `folderName` allows both services. The first folder is only for GitLab, for good, so an older cairn never finds a login of GitHub where it expects one. It ignores the other folders.
- With only a GitHub account, the first folder stays empty and its account does not show, as after signing out.
- `check.ts` keeps its rules for numbers and texts. A pipeline gets the commit as its name, so that call takes a text of letters and numbers.
- cairn gives no name or address of the user to GitHub, apart from the login. The required header `User-Agent` says "cairn".

## Measure first

These things are not proven by documentation, and the design depends on them. The user and the lead measure them once, in step 2, in a free test organisation with two test users, one team and invented texts. It has a private repository where cairn is added after the first run, and a public one where cairn is never added. No agent signs in. `tests/measure-github.ts` runs by hand, only writes in the two repositories named on the command line, keeps the login in memory, and prints results without names or tokens. The results come in the table below.

| # | Question | If it is not as expected |
| --- | --- | --- |
| M1 | With a pending review, does a second one fail with 422? Does "Send now" fail too? Does a failed start leave a pending review behind? | Step 0 of decision 6 already looks. Only the words change |
| M2 | Start a review on commit A, push B, send. Which commit does GitHub keep, and where do the comments stand? Does an approval of A arrive after B? After a force push, can the old commit still be read? | Decision 7 has another way for the approval |
| M3 | Which lines outside the changes does the API take? The website [takes every line of a changed file since 2025-09-25, and the API "is limited"](https://github.blog/changelog/2025-09-25-pull-request-files-changed-public-preview-now-supports-commenting-on-unchanged-lines/). If one comment of ten is refused in one request, do the others stay? | Fill one by one, with a second between them, as GitHub advises |
| M4 | Which decisions need a summary when there are comments? [REST says](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request): Comment and Request changes | The dialog asks for it where GitHub does |
| M5 | Are the permissions of decision 1 enough for the list, resolving and general comments? What works in a public repository without cairn? | Add the missing one before anybody else installs the app |
| M6 | Does the search find a request through a team, and what does it say about a private place before cairn is added? What does the question cost? The team is measured in the public repository, because [teams as reviewers in a private one need a paid plan](https://docs.github.com/en/get-started/learning-about-github/githubs-plans). For private repositories it stays not proven | Say it in the line below the list |
| M7 | Does renewing work without a secret, and does the old renewal token stop? Does the code page show and let the user change the account? What does revoking end, and what mail comes? | Decision 1 says what happens without renewing, and has the other way to sign out |

## Files

"Words" means: texts come from `words.ts`, and nothing else changes.

| File | Step | Reason |
| --- | --- | --- |
| `src/shared/words.ts` and its test (new) | 1 | The table of three words |
| `src/shared/connection.ts`, `src/shared/link.ts`, `checks.ts`, `overview.ts`, `pending.ts`, `header.ts`, `pipelines.ts` in `src/shared/` | 1 | Words |
| The 23 files in `src/renderer/` with such a text, such as `Review.tsx`, `Overview.tsx`, `Start.tsx`, `SearchAnything.tsx` | 1 | Words |
| `src/renderer/account.ts`, `src/renderer/style.css`, `scripts/design.mjs` | 1 | `useWords`, and the label of hidden text, which was in the style |
| `src/main/reviews.ts`, `overview.ts`, `accounts.ts`, `oauth.ts`, `budget.ts`, `search.ts` and `gitlab.ts` in `src/main/` | 1 | Words in messages. `gitlab.ts` gives them to the parts of its stack |
| `scripts/ratchet.mjs`, `scripts/ratchet.json` | 1 | Counts words outside the table |
| `tests/fake-github.ts`, `tests/github-api.json`, `tests/github-schema.graphql`, `scripts/github-api.mjs`, `tests/measure-github.ts` and their tests (new), `package.json` | 2, 7 | The fake, what it checks against, and the measurements |
| `vitest.config.ts`, `playwright.config.ts` | 2 | The tests of the fake open no window, so they run with the other rules in `./check --quick` |
| `src/main/github.ts` and its test (new) | 3, 4, 5, 7 | Every question to GitHub |
| `src/main/github-login.ts` and its test (new), `src/main/oauth.ts` | 3 | The code, renewing and ending. `oauth.ts` keeps the rules and takes the differences |
| `src/main/gitlab-lists.ts` (new), `src/main/overview.ts` | 3 | The plain lists of GitLab move out. The list gets the function that reads it |
| `src/main/accounts.ts`, `src/main/calls.ts`, `src/main/main.ts`, `src/preload/preload.ts`, `src/shared/account.ts`, `src/shared/types.ts` | 3 | A second service: key, folder, stack, the code of a sign-in, the places that cairn can see |
| `src/main/budget.ts` | 3 | Limits for an hour, and the names of the headers |
| `src/main/faces.ts` | 3 | Pictures of `avatars.githubusercontent.com` |
| `src/renderer/SignIn.tsx`, `Settings.tsx`, `Start.tsx`, `Overview.tsx`, `AccountName.tsx` in `src/renderer/` | 3 | Choose the service, the code, the line below the list, the service in the band |
| `src/shared/link.ts` and its test, `src/renderer/NoAccess.tsx` | 3, 4 | Links of GitHub, and who can open one |
| `src/main/reviews.ts`, `src/main/gitlab.ts` | 4, 5, 6 | Places as functions of the service (4), three questions about versions (5), sending moves out (6) |
| `src/shared/threads.ts`, `src/renderer/Threads.tsx`, `src/renderer/Conversation.tsx` | 4, 7 | Who may resolve or answer. Finding a text that arrived |
| `src/shared/pipelines.ts`, `src/renderer/Pipelines.tsx`, `src/main/logs.ts`, `src/main/check.ts` | 5 | A pipeline of a commit, "Other checks", a log on another host |
| `src/main/gitlab-sending.ts` (new) | 6 | `sync`, `push`, publishing, the decision, taking back and merging. Moved, not changed |
| `src/main/github-sending.ts` and its test (new) | 7, 8 | One comment (7), a review as one whole (8) |
| `src/shared/pending.ts`, `src/renderer/Finish.tsx`, `src/renderer/Review.tsx`, `src/renderer/Merge.tsx`, `src/renderer/Checks.tsx` | 8 | What may be chosen, an approval that stays, "Merge on GitHub" |
| `tests/github-*.spec.ts` (new), `tests/start-accounts.ts`, `tests/app.ts` | 3, 4, 5, 7, 8 | The scenarios in the window, with both fakes |
| `.agents/skills/verify-cairn/features/github.md` (new), `README.md` and `accounts.md` there | 3, 4, 5, 7, 8 | The map of the features |

Not touched: `vault.ts`, `keychain.ts`, the colours and sizes in `design/tokens.json`, and every existing expectation about GitLab apart from the two texts in the proposal.

## Risks / Trade-offs

- [**A pull request is missing from the list because its organisation did not add cairn, and the user thinks that nothing waits**] → cairn always names the places that it can see, and never says "nothing waits for you" without them. This is the biggest risk, because cairn cannot see it happen.
- [A push comes between the look and the approval, and the approval cannot be taken back] → Look before, send with the commit, look after, and say it at once. It is not solved, only made visible.
- [An organisation does not allow the app] → Its reviews stay on the website. No other kind of app helps: OAuth apps are blocked by default too.
- [Moving 110 lines of the code that sends to GitLab breaks it] → It is a step of its own, without any change for GitHub in it, after the fake GitLab became stricter. The existing tests must pass without a change.
- [The user types a code that somebody else sent] → The sentence beside the code. cairn never shows a code by itself.
- [Somebody else makes an app with the same look] → The client id is public by nature. The page of GitHub shows the name and the maker of the app before the user allows it.
- [GitHub changes its rules] → From 2027-01-05 [new apps only get logins that end](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation). cairn already uses that kind. The script of the fake shows what changed in the description.
- [The limit of 5,000 requests in an hour is shared with every other program of the user] → cairn reads what is left from each answer, and stops reading ahead first.
- [Pictures inside a text of a private repository need the login of the website] → cairn shows the place of the picture and a link to the website.
- [A text for GitHub loses its place when the author pushes before the review is sent] → The review goes to the commit that is on the screen. Only when the user moves on to the newer version, the comment is of an older one, and cairn offers the whole file.

## Migration Plan

Each step can be merged alone, and the safest goes first:

1. **Words in one table.** Only GitLab. Nothing looks different, apart from two texts. Risk: small. A text on a screen of GitLab changes by mistake.
2. **The fake GitHub and the measurements.** Only tests. The user registers the app and measures with the lead. Risk: none for users. A result can change the plan of steps 3 to 8, and that is why it comes this early.
3. **Sign in, and the list.** Already useful: everything that waits on GitHub is in cairn, and a click opens it on github.com. Risk: medium. It touches the sign-in of GitLab and the choice of an account, and a pull request can be missing without anybody seeing it.
4. **Read a pull request**: overview, files, commits and conversation. Sending happens on GitHub. Risk: small, it only reads. The worst is a file or a line that is shown wrongly.
5. **Since your review, pipelines and logs.** Now reading is as good as for GitLab. Risk: medium. The questions about versions also change for GitLab, and a wrong answer hides new lines.
6. **Sending for GitLab moves to its own file.** Nothing changes for anybody. Risk: high if it goes wrong, because this code sends texts. So it only moves, and the log of the fake must be the same line by line.
7. **Comment, answer and resolve.** Risk: medium. The first texts go to GitHub, and one could go out twice after a lost answer.
8. **Finish a review.** Risk: the highest. An approval cannot be taken back, and three requests must act as one.

The proof of each step is in tasks.md, and its files are in the table above.

After steps 3, 4, 5 and 7, a place where something is not there yet says "Do this on GitHub" with a link. There is no hidden switch in the app.

Going back: an older cairn ignores the folders of GitHub, and GitLab accounts work as before. Unsent texts for GitHub wait in their folder until a newer cairn opens it. Nothing that is stored for GitLab changes its form.
