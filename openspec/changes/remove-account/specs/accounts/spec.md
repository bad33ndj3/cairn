# Spec Delta

## ADDED Requirements

### Requirement: Remove everything of an account
The user can remove everything that cairn stored of one account: its code, its pictures, what it viewed, its texts and its login. The system SHALL ask first, and SHALL say how many texts that are not sent go too. When it cannot remove the account, it SHALL leave the account as it was and say why. It SHALL NOT change another account, and SHALL NOT remove what is stored after the removal.

#### Scenario: Question before it goes
- **WHEN** the user chooses "Remove everything of this account" for @robin, who has 2 texts that are not sent
- **THEN** cairn asks whether it must remove everything of @robin, and says that 2 texts go too and that this cannot be undone
- **AND** nothing is gone after "Cancel"

#### Scenario: Remove one of two accounts
- **WHEN** the user answers "Remove everything"
- **THEN** cairn ends the login at GitLab, and no file of cairn has the code or the texts of @robin anymore
- **AND** @robin-home stays signed in and keeps everything

#### Scenario: Remove the only account
- **WHEN** the user removes the only account
- **THEN** cairn shows the card "Connect to GitLab" and an empty recent list
- **AND** nothing comes back when the same user signs in again

#### Scenario: More texts than the question said
- **WHEN** there are more texts now that are not sent than the question said
- **THEN** cairn removes nothing and says why, and the question has the new number

#### Scenario: Another program has the database open
- **WHEN** another program has the database of the account open, or the disk is full
- **THEN** cairn removes nothing and says why, and the account stays signed in
- **AND** a text that the user writes after that is still there after the next start

#### Scenario: Another program writes during the removal
- **WHEN** another program writes in the database while cairn removes the account
- **THEN** cairn removes nothing, or that program hears that it cannot write

#### Scenario: Open merge request
- **WHEN** a request of that account is still busy, or a page still wants to store something
- **THEN** it stops, and nothing of that account is stored again

#### Scenario: Text that waits for another person
- **WHEN** the folder of @robin also holds a text of @robin-home that cannot go to its own folder
- **THEN** cairn removes nothing, and says that the text of @robin-home waits

#### Scenario: Stop halfway a removal
- **WHEN** cairn stops before the removal is done
- **THEN** after the next start the account is there with all its texts, or it is gone
- **AND** a text that any version of cairn stored after the stop stays

#### Scenario: Files that cannot be removed now
- **WHEN** the account is gone from cairn, but a file of it cannot be removed
- **THEN** cairn says that some files are still on the disk, and removes them at the next start

#### Scenario: Damaged files
- **WHEN** the user removes an account, and cairn put damaged files aside before
- **THEN** the question names each of them, and says that they stay and that texts of any account can be in them
- **AND** they are still there after the removal, and cairn says that

#### Scenario: GitLab does not confirm
- **WHEN** GitLab does not confirm that the login ended
- **THEN** everything of the account on this computer is gone, and cairn says where the user can end the login in GitLab

### Requirement: Sign-out that GitLab did not hear
When cairn cannot read the login that it must end, the system SHALL say that GitLab was not told, and where the user can end the login.

#### Scenario: Login that cannot be read
- **WHEN** the user signs out or removes an account, and the keychain does not give its login
- **THEN** the login on this computer is gone
- **AND** cairn says that GitLab was not told, or did not confirm it
