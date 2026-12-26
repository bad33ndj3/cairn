# Spec Delta

## Purpose

Lets one person use several accounts in cairn, such as one for work and a private one, without mixing what each account can see, keeps or sends.

## ADDED Requirements

### Requirement: Identity of an account
The system SHALL know an account by its service, its host and its user number there. It SHALL ask GitLab who a login belongs to before it uses the login for anything else. A change of the user name SHALL NOT make another account.

#### Scenario: Another user name
- **WHEN** the user changes their user name on gitlab.com and signs in again
- **THEN** it is the same account in cairn, with its unsent texts, under the new name

#### Scenario: GitLab does not say who it is
- **WHEN** the browser gave a login and GitLab does not answer the question who it belongs to
- **THEN** no account is added, and the login is not stored
- **AND** the system says that GitLab did not answer, and lets the user try again

### Requirement: One account looks almost as before
An account that the user signed out SHALL show only in Settings, so it does not count here. With one account, the system SHALL NOT show a name in the band, a choice of account or a name beside a button that sends. The status bar SHALL name the account. The other new things SHALL be in Settings: the name, "Add another account" and "Sign out".

#### Scenario: One account
- **WHEN** the user has one account and reads, comments, approves and merges
- **THEN** the band and every place that sends have the same words and buttons as before
- **AND** the status bar says "gitlab.com · @robin" where it said "gitlab.com · you"

#### Scenario: Name that is not known yet
- **WHEN** an older cairn left a login, and GitLab did not say yet whose it is
- **THEN** the status bar says "gitlab.com", and gives the name as soon as GitLab says it

### Requirement: Add an account
The system SHALL let the user add an account from Settings, through the browser. The accounts that are there SHALL stay signed in, whatever happens to the new sign-in.

#### Scenario: Add a second account
- **WHEN** the user chooses "Add another account" and allows cairn in the browser as @robin-home
- **THEN** Settings shows @robin and @robin-home, both signed in, also after a restart
- **AND** the list on the start screen is still the one of @robin, and the band names @robin

#### Scenario: Help before the browser opens
- **WHEN** the user chooses "Add another account"
- **THEN** the system says that the browser may still be signed in as @robin, and that the page of GitLab shows the name before the user allows cairn
- **AND** it offers "Open in the browser" and "Copy the address", for a private window

#### Scenario: Copy after the browser opened
- **WHEN** the browser opened as @robin, and the user goes back to cairn and chooses "Copy the address"
- **THEN** the address of the same sign-in is on the clipboard, and cairn still waits for it

#### Scenario: Open the browser again
- **WHEN** the browser opened, the user leaves Settings and comes back, and chooses "Open in the browser" again
- **THEN** the browser opens the address of the same sign-in, and cairn still waits for it

#### Scenario: Address in a private window
- **WHEN** the user copies the address, opens it in a private window and allows cairn as @robin-home there
- **THEN** cairn adds @robin-home, and the first browser window stays signed in as @robin

#### Scenario: This account is already here
- **WHEN** the browser gives @robin, who is already in cairn
- **THEN** the system says "This is @robin, who is already in cairn", and shows how to get to another account
- **AND** no second @robin appears, @robin can still read and send, and no unsent text is lost

#### Scenario: The second sign-in fails
- **WHEN** the user refuses, stops or waits too long, or this computer cannot store the second login
- **THEN** the first account stays signed in, also after a restart

#### Scenario: cairn stops during a sign-in
- **WHEN** cairn stops at any moment while an account is being added
- **THEN** after a restart the first account is signed in
- **AND** the second one is there and works, or can be added again

### Requirement: Each login on its own
The system SHALL keep one login for each account. A login that ends, or that the user ends, SHALL NOT change the login of another account.

#### Scenario: One login ends
- **WHEN** GitLab no longer accepts the login of @robin-home
- **THEN** @robin reads and sends without interruption
- **AND** Settings and the choice of account say that @robin-home must sign in again

#### Scenario: Both logins are renewed
- **WHEN** the logins of both accounts are too old and both ask GitLab for something at the same time
- **THEN** each is renewed once, and both requests get their answer

#### Scenario: Sign out of one account
- **WHEN** the user signs out of @robin-home
- **THEN** its login is removed from this computer and ended at GitLab, and @robin stays signed in
- **AND** the unsent texts of @robin-home stay on this computer, and come back when @robin-home signs in again

#### Scenario: What signing out leaves
- **WHEN** @robin has 2 texts that are not sent
- **THEN** Settings says beside "Sign out" that these 2 texts stay on this computer until @robin signs in again
- **AND** signing out is one click there, without a question, and "Sign in again" stands in its place after it

#### Scenario: Sign out of the account on the screen
- **WHEN** the user signs out of the account of the list, @robin, and @robin-home is still signed in
- **THEN** the system says that @robin is signed out and that the list is now of @robin-home
- **AND** the start screen shows the list of @robin-home

#### Scenario: Sign in again as someone else
- **WHEN** the login of @robin ended, the user chooses to sign in again as @robin, and the browser gives @robin-home
- **THEN** the system says that this is @robin-home and that @robin must still sign in
- **AND** nothing that belongs to @robin is shown or sent as @robin-home

### Requirement: What belongs to an account
Unsent texts, pending comments, viewed files, reading progress, stored versions and code, the recent list, the stored list, the project choice and pictures of people SHALL belong to one account. The system SHALL NOT show or send them as another account.

#### Scenario: Same merge request with two accounts
- **WHEN** @robin has a pending comment and 3 viewed files in !12, and the user opens !12 as @robin-home
- **THEN** there is no pending comment and no viewed file
- **AND** finishing the review as @robin-home sends nothing that @robin wrote

#### Scenario: Private code
- **WHEN** @robin-home read a merge request in a private project, and the user opens its link as @robin, who has no access, with or without a connection
- **THEN** nothing of its title, text or code is shown as @robin

#### Scenario: Recent list
- **WHEN** the user opened !12 as @robin and !7 as @robin-home
- **THEN** "Recently opened" and "Search anything" show only the one of the account on the screen

#### Scenario: Projects that are off
- **WHEN** the user turns off a project for @robin
- **THEN** the list and the project choice of @robin-home do not change

### Requirement: Choose the account of the list
With two or more accounts, the system SHALL show the list of one account at a time. The picture and the name in the band SHALL be a button there and in Settings, and SHALL open the choice. The choice SHALL stay after a restart.

#### Scenario: Choose another account
- **WHEN** the user opens the choice of account in the band and picks @robin-home
- **THEN** the band names @robin-home, and the list, the recent list and the search are those of @robin-home
- **AND** the stored list is there at once, and says that it is stored until GitLab confirms it

#### Scenario: Names in the choice
- **WHEN** the user opens the choice of account
- **THEN** each row shows the picture, the user name and the host, such as "@robin-home, gitlab.com"
- **AND** so two accounts with the same name on another host are not the same row
- **AND** a row whose login ended says "sign in again"
- **AND** the row of the chosen account has a check mark, and a screen reader hears that it is the pressed one

#### Scenario: Find on the page
- **WHEN** the user chose another account, and presses Cmd+F while "Search anything" is open
- **THEN** "Search anything" closes and the bar "Find on this page" has the focus, as before the choice

#### Scenario: Slow answer of the other account
- **WHEN** the user picks @robin-home while a check for @robin still runs
- **THEN** the answer for @robin never shows in the list of @robin-home

#### Scenario: Offline
- **WHEN** there is no connection and the user picks another account
- **THEN** its stored list and its recent list show, and the status bar says that the user is offline

### Requirement: The account of an open merge request
A merge request SHALL belong to the account that opened it for as long as it is open. With two or more accounts, the band SHALL show the picture and the name of the account on every screen, always at the same place. The system SHALL NOT change the account of an open merge request.

#### Scenario: Name on every screen
- **WHEN** there are two accounts and the user goes from the list to Settings and to a merge request as @robin
- **THEN** the band shows "@robin" at its right end, at the same place on each of them
- **AND** the status bar says "gitlab.com · @robin"

#### Scenario: Not a choice in a merge request
- **WHEN** the user reads a merge request as @robin
- **THEN** the name in the band is not a button, and its tooltip says that a merge request stays with the account that opened it, and that the list is the place to choose another one

#### Scenario: Narrow window
- **WHEN** the window is 700 px wide
- **THEN** the whole name is in the band, and the search gives way: it shows only its icon, and no words that are cut
- **AND** a screen reader still hears the name of the field, and a click still opens the search
- **AND** on the start screen it is still wide enough to type in: the key hint beside it is gone, and the key still opens the search

#### Scenario: Long name
- **WHEN** a user name is longer than the band has room for
- **THEN** its end is cut, its tooltip has all of it, and nothing else in the band moves out of the window

#### Scenario: Login ends while reading
- **WHEN** the login of @robin ends while !12 is open as @robin
- **THEN** the page stays readable and its unsent text stays, and the system asks to sign in again as @robin
- **AND** nothing is read or sent as @robin-home

### Requirement: Send as a clear account
With two or more accounts, the system SHALL name the account at every place that sends a comment, an answer, a review, an approval or a merge. It SHALL send only as the account that the merge request is open with.

#### Scenario: Comment
- **WHEN** the user writes a comment in a merge request that is open as @robin
- **THEN** the field says "You, as @robin", and GitLab gets the comment from @robin

#### Scenario: Finish review
- **WHEN** the user opens "Finish review"
- **THEN** it says "Sends as @robin" above the decisions, and the button to approve says "Approve as @robin"
- **AND** GitLab gets the comments and the decision from @robin

#### Scenario: Merge
- **WHEN** the user opens the Merge dialog
- **THEN** it says "Merges as @robin", and GitLab gets the merge from @robin

#### Scenario: A call without a good account
- **WHEN** a screen asks to read or send without an account, or with one that cairn does not know
- **THEN** nothing goes to GitLab

### Requirement: Which account opens a link
A row of a list SHALL open with the account of that list. A link SHALL open with the account on the screen. When that account has no access, the system SHALL ask GitLab which other signed-in accounts can read it, and SHALL let the user choose. It SHALL NOT change the account by itself.

#### Scenario: The account on the screen has access
- **WHEN** the user pastes a link and the account on the screen can read it
- **THEN** it opens with that account, also when another account can read it too

#### Scenario: Another account has access
- **WHEN** @robin is on the screen and only @robin-home can read the link
- **THEN** the system says "@robin cannot open !12 in parcels/api" and "@robin-home can.", with the button "Open as @robin-home"
- **AND** nothing opens before the user chooses

#### Scenario: Several other accounts have access
- **WHEN** the account on the screen has no access and two others do
- **THEN** there is one button for each of them, with its name

#### Scenario: No account has access
- **WHEN** no account can read the link
- **THEN** the system says so and names every account that it tried

#### Scenario: An account that cannot answer
- **WHEN** the login of another account ended, or GitLab does not answer for it
- **THEN** the system names it and says that it could not look there, and does not say that it has no access

#### Scenario: Not a question of access
- **WHEN** the link does not open because there is no connection or because the login ended
- **THEN** no other account is asked

#### Scenario: Back while it opens
- **WHEN** the user chooses "Open as @robin-home", GitLab is slow, and the user goes back before the answer
- **THEN** the late answer changes nothing on the screen, and the name in the band is still @robin

#### Scenario: Back to the list
- **WHEN** the user opened a link as @robin-home from the list of @robin, and goes back
- **THEN** the list is still the one of @robin

### Requirement: Work in the background
The system SHALL look for changes and read ahead only for the account on the screen. Requests of one account SHALL NOT use up the room of another account.

#### Scenario: Account that is not on the screen
- **WHEN** the list of @robin is on the screen for some time
- **THEN** no request goes out as @robin-home

#### Scenario: Account that the user leaves
- **WHEN** the user picks @robin-home while cairn looks for changes as @robin
- **THEN** what is on its way for @robin still ends, and nothing new starts as @robin

#### Scenario: Too many requests
- **WHEN** GitLab says "too many requests" to @robin
- **THEN** cairn waits for @robin only, and @robin-home can still read

### Requirement: What an older cairn stored
After the update, the system SHALL keep the login, unsent texts, viewed files, progress and recent list. Data of a merge request whose stored version was read as another user SHALL go to the account of that user. When one person read everything that is stored, the rest SHALL belong to that person, whoever signs in first. The system SHALL send nothing before it knows whose login it has.

#### Scenario: Update with one user
- **WHEN** a cairn with one login, unsent texts and a recent list is updated
- **THEN** the user is still signed in and all of it is there, without a question

#### Scenario: Update without a connection
- **WHEN** the first start after the update is offline
- **THEN** the stored list, recent merge requests and unsent texts are there as before, and texts can be written
- **AND** at the first connection cairn learns whose login it is, before anything is sent

#### Scenario: Two users before the update
- **WHEN** the older cairn was used by @robin-home and after that by @robin
- **THEN** a merge request whose stored version was read as @robin-home is not shown as @robin
- **AND** it comes back, with its unsent texts, when @robin-home signs in
- **AND** until then only Settings names @robin-home, as signed out, and every other screen looks as with one account

#### Scenario: Signed out at the update
- **WHEN** only @robin read in the older cairn and signed out, and @robin-home is the first to sign in after the update
- **THEN** @robin-home sees no text and no recent merge request of @robin
- **AND** all of it is there when @robin signs in, also texts on merge requests that left the recent list

#### Scenario: Login of someone else at the update
- **WHEN** only @robin read in the older cairn, and the login that it left is of @robin-home
- **THEN** @robin-home is signed in, and everything that is stored waits for @robin
- **AND** no comment or summary that is stored goes to GitLab without a click

#### Scenario: Keychain that does not answer
- **WHEN** the keychain fails at the first start after the update, and answers a moment later
- **THEN** nothing goes to GitLab before cairn knows whose login it is

#### Scenario: Text without a known owner
- **WHEN** two users used the older cairn, and nothing says who wrote a pending comment that is not in GitLab yet
- **THEN** its words stay in the merge request as a text that is not added to the review
- **AND** GitLab gets it only after the user adds or sends it

#### Scenario: Stop halfway
- **WHEN** cairn stops at any moment while it sorts the old data
- **THEN** the next start finishes the work, and no text is lost or there twice

### Requirement: Back to an older cairn
An older cairn SHALL still open with the first account, its login and its data. After a new update, everything SHALL be with its owner.

#### Scenario: Older version
- **WHEN** the user starts the version from before this change
- **THEN** the first account is signed in with its texts and its recent list, and the older version does not see the other accounts

#### Scenario: Someone else signed in on the older version
- **WHEN** the user signed in as @robin-home in the older version, where @robin was the first account, and updates again
- **THEN** that login goes to @robin-home, and @robin must sign in again
- **AND** nothing is sent as @robin-home that belongs to @robin
