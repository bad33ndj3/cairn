# Login

## Sub-features

Sign in at startup or when opening a link, resume, sign out and handle expiry.

## How to get to it (user POV)

Choose Sign in with GitLab on the start screen or open the invented gitlab.com link first. Return to Merge requests to sign out.

## Driving it with Playwright

Run `npm run test:app -- tests/login.spec.ts`. The [login tests](../../../../tests/login.spec.ts) intercept the browser and visit only the local server. Check Waiting for your browser, Stop, successful login, restart and sign-out. After expiry the open field must keep its words. Only a new sign-in and Send now may create one write. A `glab` on the PATH is never run. Signing in as someone else starts the page again: see [accounts](accounts.md).

## Gotchas

`start()` signs every window in with cairn's own login, against a fake OAuth server on `127.0.0.1`. It replaces the browser and visits only that server. Pass `{ signedOut: true }` as the fourth argument to stay signed out and see the button. A link to another host, such as `gitlab.example.com`, shows the gitlab.com-only message. Never log the callback or tokens. This does not verify a real account.
