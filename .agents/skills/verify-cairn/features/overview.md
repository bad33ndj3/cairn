# Overview

## Sub-features

The start screen lists the open merge requests of the user and the ones to review, each with the next step. The [merge request list](merge-request-list.md) has the groups and their order. Drafts wait closed at the bottom. The same field searches the list or opens a pasted link. Refresh in the status bar has the time of the last check in its tooltip, and the bar says "10 min behind" when GitLab has not answered for 10 minutes.

## How to get to it (user POV)

Sign in and look at the start screen. Type words in the field to search, or paste a link.

## Driving it with Playwright

Run `npm run test:app -- tests/overview.spec.ts`. The [overview tests](../../../../tests/overview.spec.ts) add invented merge requests to the fake with `other()` from `tests/fake-gitlab.ts`. With `s.graphql = true` main asks both lists with everything in them in two questions. Without it, main asks two lists, the reviewers of each merge request in the first, and each own merge request on its own for its merge state. See [Speed](speed.md) for the stored list.

## Gotchas

The list asks gitlab.com on every start screen when signed in, so a test that counts requests leaves those out (`nothingAsked` in `tests/app.spec.ts`). Lists of GitLab often say `unchecked` for the merge state; the fake does the same. Titles and descriptions are text of others: shown as text only.
