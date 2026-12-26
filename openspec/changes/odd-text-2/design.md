# Design

## Decisions

### 1. Not known is a line of its own

The Checks card has a line for the approvals and one for the branch. GitLab gives the approvals in a second answer, and checks for conflicts by itself in the background. Until both are there, the line says that it is not known, muted. A line that goes away and comes back would make the card jump.

A conflict that GitLab already named stays red, also when GitLab checks again. The sentence of the Merge dialog comes from the same lines, so it says the same.
