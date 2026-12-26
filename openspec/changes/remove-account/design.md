# Design

## Decisions

### 1. The files leave cairn first, and only those are ever removed

A removal can stop at any moment, and an older cairn can start after that. So nothing in the normal place may ever wait to be removed: it can get a new text in the meantime.

1. **Look.** Texts that wait for another person go to the folder of that person. cairn counts the texts again, and looks if another program has the database open. When one of these fails, nothing has changed, and the question says why.
2. **Login.** cairn forgets the login on this computer. When the next step fails, it puts the login back.
3. **Move.** `cairn.db` of the first account, or the folder of another one, goes to a new folder `removed-1` in the data folder. No cairn opens a folder with that name. It is one rename: before it the account is there, after it the account is gone.
4. **Remove.** cairn removes the `removed-` folders. What does not go now goes at the next start, and the page says so.
5. **GitLab.** cairn tells GitLab that the login ended. This comes last, because nothing brings a login back there.

What any cairn writes in the normal place after step 3 is new, and stays.

Step 3 looks again, because something can be written while the login goes. SQLite first puts everything in the one file, and then keeps a lock (`BEGIN EXCLUSIVE`) until the rename is done. So there is no moment between looking and moving. A program that writes in that time hears that the database is locked. After it, a program that still has the file open hears that it cannot write anymore. The database of cairn stays open during the move, because on a full disk cairn could not open it again.

**Not chosen:** a mark in the folder that says "remove this". The files stay in their place then, and an older cairn does not know the mark. It writes a new text there, and the next start removes that too.

**Not chosen:** emptying the tables. The words of a removed row stay in the file until SQLite writes it again, and that needs room on the disk.

### 2. What a stop leaves

| cairn stops | The next start |
| --- | --- |
| Before the login goes | Nothing has changed. |
| Before the move | The account has everything, but is signed out. GitLab did not hear that. cairn cannot say so: it looks the same as a login that GitLab ended. |
| After the move | The account is gone. The rest of its files goes before cairn opens anything. |
| Before GitLab knows | The account is gone. The login ends at GitLab by itself, or in the GitLab profile. |

On a disk without any room, the login that comes back can last only until cairn stops. The texts do not depend on it.

### 3. Damaged files stay

cairn cannot read a damaged file. The login beside it says whose folder it was, but a text that waited for another person was in the same file. So nobody can prove that all of it is of one account. A removal leaves these files alone. The question names each of them, says that texts and code of this account can be in them too, and the result says it again. The user can remove them.

**Not chosen:** writing the number of the user beside a damaged file, and removing it with that account. The text of another person would go too, and nobody would hear it.

### 4. Busy requests

The parts that send belong to one account. After the removal its database is closed, and the answer of a busy request gets an error. So nothing is stored, and the folder does not come back.

### 5. The question

The question stands below the button, in the row of the account. "Cancel" has the focus. The number of texts goes to main with the answer. With more texts by then, nothing goes, and the question has the new number.

The result stands outside the row, because the row can be gone. That is also so when nothing is removed: on a full disk cairn sometimes cannot read the account for a moment.

**Not chosen:** a dialog of its own. The row already has the name of the account.

### 6. "Signed out" only when GitLab knows

cairn ends a login at GitLab with the login itself. When the keychain does not give it, cairn cannot do that. Then the words say that GitLab was not told, and where the user can end the login.
