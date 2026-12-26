# Install cairn for the user

You are a coding agent, and the user asked you to install [cairn](https://github.com/bad33ndj3/cairn), a Mac app for reviewing GitLab.com merge requests. Do these steps in order. Stop and tell the user when a step fails. Do not work around it.

## 1. Install the app

It needs a Mac with Apple silicon and macOS 13 or later. The script checks this. It needs no `sudo`, and only changes `/Applications/cairn.app`.

Download the script to a new folder. This prints where it is:

```sh
dir=$(mktemp -d) && curl -fsSL https://raw.githubusercontent.com/bad33ndj3/cairn/main/install.sh -o "$dir/install-cairn.sh" && echo "$dir/install-cairn.sh"
```

Read it. Then run it, with the path that you got:

```sh
sh <the path>
```

It downloads the newest release from GitHub and checks its checksum and signature. The app has no Apple developer certificate. Tell the user this: macOS does not check an app that is installed this way, so the user trusts this repository.

If cairn is open, the script stops. Ask the user to quit cairn. Do not end it yourself: the user can be writing a comment.

## 2. Open it

```sh
open /Applications/cairn.app
```

The user signs in: **Sign in with GitLab**, then authorize cairn in the browser. Never ask for a password or a token, and do not sign in for the user. cairn installs later versions by itself when the user quits it.

## 3. Offer the reading order skill

Ask the user first. With this skill, you add a reading order to the merge requests you open, and cairn shows it to the reviewer. If the user wants it, copy these two files into a folder `reading-order` in your own skills folder:

- `https://raw.githubusercontent.com/bad33ndj3/cairn/main/skills/reading-order/SKILL.md`
- `https://raw.githubusercontent.com/bad33ndj3/cairn/main/skills/reading-order/reading-order.mjs`

## Tell the user

Say which version you installed, that the user must still sign in, and whether you added the skill.
