# Design

## Decisions

### 1. The mode of a new file is a field of its own

Git calls a link and a program the same as a normal file, apart from a number: the mode. GitLab gives it with every file. cairn kept it only for a file that was there already.

`mode` holds it for a new file. It is not in `modes`, because those are a part of the fingerprint of a file. Then every new file that the user viewed with an older cairn would come back as changed. A mark now also remembers the mode. So a new file that becomes a program after the user viewed it does count as changed. A mark without a mode is from an older cairn, and then only the lines count, as before.

A version that an older cairn stored has no mode for its new files. cairn reads the list of files once more then, at the first look. The label comes with that answer. Without a connection it is not there yet.

The label has the two numbers when a file changed, because "a program" is only what they mean for a reader. It stands beside "New", above code and Markdown, also for a file without changed lines.

A new link or a new program is never in one group with normal files. A group of only new programs can be there, and its page says so.

### 2. The limit counts while the file comes in

cairn counts the bytes while a file comes in, and stops at the limit. It does the same for a picture from a website.

This is the only way to read a file. The limit is 10 MB, and 2 MB for Markdown, where each block is a part of the page. A text that the merge request does not change also stops at 2 MB.

Above the limit the page has what cairn does know: why the file is not there, the changed lines when GitLab gave them, and all comments, also the text that is not sent. The words name GitLab, and the button above the file goes there. "Try again" is not there, because it cannot help.

**Not chosen:** the normal page of code with only the lines of GitLab. It would have empty lines behind "Show unchanged lines", and a new comment could stand on a line that nobody sees.

A file above the limit has no fingerprint. After a push it counts as changed, and as new since the last review. That is the safe side.

### 3. The certificate of GitLab

cairn always checks the certificate of GitLab. A variable of the terminal can change that for Node, so `main.ts` removes it before the first request. There is no message: that variable is for another tool.

Somebody whose company has a certificate of its own uses `NODE_EXTRA_CA_CERTS` with `npm start`. That one adds a certificate, and leaves the check on.

### 4. A new folder for the install script

An agent reads the script before it runs it. `mktemp -d` makes a folder that only this user can open, so it runs the file that it read. The command prints the path, because an agent often starts a new shell for each command.
