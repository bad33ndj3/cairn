# Merge request list

## Sub-features

Open a review by link, correct a mistake and return from the recent list.

## How to get to it (user POV)

Start with an empty profile. Paste the parcel link. Click Open. Use Merge requests to go back and choose Send failed parcels again.

## Driving it with Playwright

Use `sample` and `description` with a “Good idea.” discussion. Fill `getByLabel("Link to a merge request")` with `hello` first. Check the alert and unchanged input. Open the sample link and check `getByTestId("conversation")` for the description and discussion. Click the two named buttons above. The conversation returns and `fake.writes()` is empty.

## Gotchas

A fresh list has no recent items. Open the link first. A link ending in a note number can land directly on a thread. A recent row says “1 of 8 viewed” only while cairn still stores that version; older rows have no count.
