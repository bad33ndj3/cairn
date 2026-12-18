# Proposal

## Why

A reviewer often knows what they want, but not where it is: a file, a word in some file, or a key they forgot. Today Cmd+F finds words only on the page on the screen. The change `find-on-page` left a search through all files out, and said that it needs its own window. This is that window.

## What Changes

- Cmd+K (Ctrl+K on Linux) opens "Search anything". This is a command palette: one field with a list of results below it, like the one in the T3 Code app.
- The results come in four groups, in this order:
  - **Actions**: what the keys and buttons of cairn do, such as "Viewed, next", "Next thread", "Finish review" and "Open in GitLab". Each shows its key.
  - **Merge requests**: the ones in the recent list of cairn. A pasted link to a merge request also gives "Open this merge request".
  - **Files**: the changed files of the open merge request, found by their path.
  - **Text**: lines in all changed files of the open merge request that contain the words.
- Arrow keys choose a result, Enter does it, Escape closes the window and gives the focus back.
- Choosing a line of text opens that file at that line, with the Cmd+F bar open on the same words. From there Enter goes to the next match in that file.
- The window says how many results there are, and how many files it searched. It says "No matches" only when it searched every file.
- An action does exactly what its button does. Nothing goes to GitLab from this window: "Finish review" opens the screen to finish a review, and sends nothing.
- The Keys list gets a line for Cmd+K.

Cmd+F stays as it is: it finds on the page on the screen. There was never a search over all files under Cmd+F in the code. It was only kept out of `find-on-page`, so nothing is removed.

This change is ready when:

- every action of the Keys list, every recent merge request, every changed file and every line of new text in the open merge request can be found and chosen with only the keyboard;
- after each key, actions, merge requests and files are shown within 100 ms;
- in a merge request of 200 changed files and 50,000 lines that cairn has read before, the text results are complete within 300 ms after the last key;
- VoiceOver reads the number of results without interrupting the typing.

Not in this change:

- Searching GitLab for merge requests that are not in the recent list.
- Searching files that the merge request does not change, or other branches.
- Searching comments and the description. Cmd+F on the conversation already finds them.
- Regular expressions, a choice for upper and lower case, and a fuzzy order that learns.
- Keys that the user can change.

## Capabilities

### New Capabilities

- `search-anything`: the Cmd+K window, what it finds, how the user chooses a result, and how honest it is about what it searched.

### Modified Capabilities

None. `find-on-page` keeps its requirements. Cmd+F and Cmd+K only meet where a text result opens the Cmd+F bar.

## Impact

- Main gets one new question for the window: search the text of the changed files of a version. It reads the files through the same path as the file view. So it uses the local store first, and asks GitLab only for files it does not have yet.
- Preload gets that one function. The window itself gets no network or file access.
- The text of a merge request is untrusted. The window shows paths, titles and lines as plain text.
- No new dependency.

## Open Questions

1. Should the merge requests also come from GitLab, such as "waiting for my review"? Advice: not in this change. The recent list is local and fast. A search in GitLab needs a login check, paging and an offline answer, and deserves its own change.
2. Should the text search also look in old text, which is removed lines and deleted files? Advice: new text, plus the whole text of deleted files. Removed lines need the old version of every changed file, which doubles the requests to GitLab. Cmd+F on the open file still finds removed words.
