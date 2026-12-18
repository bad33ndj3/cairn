# Login

## Sub-features

Sign in at startup or when opening a link, resume, sign out and handle expiry.

## How to get to it (user POV)

Choose Sign in with GitLab on the start screen or open the invented gitlab.com link first. Return to Merge requests to sign out.

## Driving it with Playwright

Run `npm run test:app -- tests/login.spec.ts`. The [login tests](../../../../tests/login.spec.ts) intercept the browser and visit only the local server. Check Waiting for your browser, Stop, successful login, restart and sign-out. After expiry the open field must keep its words. Only a new sign-in and Send now may create one write.

## Gotchas

The normal parcel host uses fake glab and has no login button. Use `createFakeOAuth` and the test client. Never log the callback or tokens. This does not verify a real account.
