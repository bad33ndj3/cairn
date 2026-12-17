# Proposal

## Why

A review often takes more than one round. After a new commit the reviewer has to find out what is new, and whether their questions were answered. GitLab shows this in different places, so much is read twice.

## What Changes

- Show how many commits are new since your last review.
- Switch between only the changes since your review and all changes.
- Show your question together with the old lines, the new lines and the answers.
- Offer the threads that need you one after another.

This change is ready when a reviewer who comes back after two new commits can see for every question what happened to it, without reading an unchanged file again.

Not in this change:

- Deciding whether a question was answered well. cairn shows what changed and the reviewer decides.

## Capabilities

### New Capabilities

- `return-visit`: what changed since your review, and what happened to your questions.

### Modified Capabilities

None.

## Impact

- Builds on `write-review`, because it needs to know when your last review was.
- Uses the versions that GitLab keeps of a merge request, so it also works after a rebase.
