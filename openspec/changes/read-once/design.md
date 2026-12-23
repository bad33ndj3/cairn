# Design

## What is the same

`editKey()` in `src/shared/same-edit.ts` makes a key of the changed lines (`changedLines()`, the same text that the mark of a viewed file uses), the kind of change (changed, new, deleted, renamed) and a changed mode. Equal keys are the same edit. So these all make another edit: one character, white space, a line ending, a missing last line feed, another order, a move, another mode.

A file that is too large, not loaded, not text, or with only another mode has no key, and never joins a group. A renamed file without a diff is "Only moved". GitLab says for sure that such a file has no changed lines (`noLines`).

What is special about GitLab stays in `src/shared/files.ts`, which makes a `ChangedFile` of its answer. The rules here only read a `ChangedFile`.

## Where a group stands

Groups are made inside one part of the file list: a step of the author, a folder, or the flat list. They start at 3 files and stand where their first file stands. The order of the author does not change.

A small set of up to 9 files that shares a changed line with a larger group in the same step does not become a group. Those are the exceptions that the reviewer looks for, such as 4 handlers with the same mistake. From 10 files on, they are a group too, or the reviewer reads the same page ten times.

In a step of the author, every other file "differs", or is "not compared" when it has no complete diff. In a folder or a flat list nobody said that the files belong together. There a file only "differs" when it shares a changed line with the group. A bracket or an empty line does not count as shared.

## What stays in sight

- **Own reason or high risk.** The author wants the reviewer to look there. The file never joins a group and gets its own mark. The page of the group names it. The reason of a step, or the same reason on every file, is not an own reason.
- **Open thread, pending comment, text that is not sent.** The file stays in the group, because its edit is the same, and it also has its own row below the group. It does not leave the group: then the page would change while the user writes a comment on it.
- **The open file.** It has a row below its group.

## The page

The page is the normal code page of the first file, with a part above and a part below. So keys, layouts, comments, colors and Find work as they do for a file. A comment goes to that first file. The page says so, and the field names the path. Markdown is shown as lines here, because a rendered page can hide a changed character.

The changed lines come from the list of files, so they are on the page before the file itself is read, and also when GitLab does not answer.

## Marks

A mark has a new field `as`: the path of the page that the user read. The rules for "changed since you viewed it" stay the same. They look at the fingerprint of each file, so after a push only a file with other lines loses its mark.

- `v` on a group marks the files that are not viewed yet. A file that was opened and viewed on its own keeps that mark.
- Undo on the group takes away the marks with `as`. Without any of those, it takes away all marks of the group.
- Undo on one file takes away only that mark. `v` on an opened file with `as` makes it a normal mark.
- All marks go to the disk in one write. Files that only moved have no lines for a fingerprint, so cairn reads them as it always did, after the requests that the user waits for.

## Next, filters and counts

Next goes through pages: single files, and a group once. All counts stay counts of files. After one file of a group, Next goes back to the group while it has files left. A filter that fits every file of a group shows the group. A filter that fits a part shows those files.

## Speed

The groups are made once for each version. The key is a string and a map does the rest. 1,000 files take a few milliseconds, and GitLab gets no request.
