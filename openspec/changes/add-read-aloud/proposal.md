# Proposal

## Why

Reviewing means a lot of reading. Merge request descriptions and Markdown files can be long, and reading all day is tiring. Some people also read faster by ear, or want to rest their eyes. cairn should be able to read a page aloud, with a voice that is pleasant to listen to and does not send the text anywhere.

## What Changes

- During the first setup, ask once: "Do you want cairn to read aloud?" The default is no.
- If yes, let the user pick a voice:
  - **Kokoro 82M** (recommended): a small, fast voice that runs on this computer.
  - **Voxtral 4B**: a larger voice that sounds more natural. Its licence allows non-commercial use only, and cairn says so.
  - **macOS voice**: built in, fast, but robotic. Nothing to download.
- Offer the same choice on the settings page, together with speed, and a way to remove downloaded voices.
- When read aloud is on, a play button appears on every Markdown file and on every merge request description. It reads the page as a person would read it.
- Play, pause, continue, stop and speed work with the mouse and the keyboard. cairn never starts reading by itself.
- Nice to have, built last: the word being spoken is highlighted.

This change is ready when, on an Apple M1 Pro:

- With Kokoro, a 3,000 word description starts speaking within 5 seconds of pressing play, and plays to the end without gaps.
- After a pause, reading continues at the same word.
- While reading, no text leaves the computer. The only network use is the one-time download of a voice, after the user said yes.

Not in this change:

- Languages other than English. cairn does not detect the language. A Dutch text is read with an English voice.
- Reading code, diffs, or comments on code. Only Markdown files and merge request descriptions.
- Reading comments in the conversation. This can follow later.
- Saving audio, or exporting it as a file.
- Choosing between several voices of one engine, cloning a voice, or fixing the pronunciation of single words.
- Cloud voices. Text never goes to an outside service.
- Highlighting with the macOS voice. Its words have no timing. It marks the current paragraph instead.

## Capabilities

### New Capabilities

- `voice-setup`: the question in the first setup, the choice of voice, downloading and removing voices, and the same choice on the settings page.
- `read-aloud`: playing Markdown files and merge request descriptions aloud, the controls, what is read and what is skipped, and the highlight.

### Modified Capabilities

None.

## Impact

- Depends on the first setup and the settings page of `merge-request-overview`. That change is not built yet. If this change comes first, it adds a small version of both, and `merge-request-overview` takes them over.
- Reads the same rendered text as `markdown-view`, so the highlight can find each word on the page.
- New helper process that makes the speech, started by the main process. Nothing in the renderer gets network or file access.
- Kokoro and Voxtral run through `mlx-audio` and need an Apple silicon Mac. Other computers can only use the macOS voice, and only on macOS. See `design.md`.
- Downloads: a voice is a large file. Kokoro is small, Voxtral is several gigabytes. The size is measured in task group 1 and shown before the download.
- The rule "no AI runs inside cairn" needs one clarification. A voice is a speech model on this computer. It turns text into sound. It does not read, judge or rewrite the text. Update `openspec/config.yaml` when this change is approved.

## Open questions

- **Where does the helper come from?** Kokoro and Voxtral run through Python (`mlx-audio`). Advice: cairn makes its own private Python environment in its data folder, after the user said yes. Group 1 checks that this works and how long it takes. If it is too heavy, we look at a Kokoro-only route without Python.
- **Is Voxtral allowed at work?** Its licence is CC BY-NC 4.0, so non-commercial. Advice: keep it in the list with the warning, and keep Kokoro as the recommended voice. The user decides.
- **Is Voxtral fast enough on a computer with 16 GB?** Not measured yet. Advice: measure in group 1. If it is slower than real time, show "may be slow on this computer" and do not hide it.
