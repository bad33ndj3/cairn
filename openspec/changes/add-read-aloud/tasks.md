# Tasks

Names between quotes are requirements in `specs/`. Every group ends with a check in the running app.

Group 1 is a go or no go. If it says no, stop and rethink the route before building the rest.

## 1. Prototype: speak a long page from inside the app

This code may be thrown away. Use one invented Markdown file of about 3,000 words.

- [ ] 1.1 Start the helper from the main process in a private Python environment with `mlx-audio` and the extra packages of Kokoro and Voxtral. Verify on a clean user account that setup works from nothing, and write the steps and the time they took in `design.md`.
- [ ] 1.2 Make Kokoro speak the first three paragraphs from standard input and play them from the app. Verify that no argument holds the text, by looking at the process list while it speaks.
- [ ] 1.3 Do the same with Voxtral and with `say`. Verify that all three play through the same player.
- [ ] 1.4 Measure for each voice: size to download, time until speech starts, and how much faster than real time it makes speech, on an Apple M1 Pro, and on a computer with 16 GB if one is available. Verify that the numbers are written in `design.md`.
- [ ] 1.5 Check which engines give word times. Verify that the answer is written in `design.md`, and that decision 9 is updated.
- [ ] 1.6 Turn the network off after the model is downloaded. Verify that speech still works, and that the helper cannot make a connection.
- [ ] 1.7 Check in the running app: press play on the long file with each voice, pause in the middle, continue, and stop. Verify that no gap is longer than 300 ms with Kokoro, and write down go or no go for each voice.

## 2. Text for speech

Plain functions in `shared/`, no window and no helper needed.

- [ ] 2.1 Turn a Markdown document into chunks of spoken text, with the words linked to their place on the page. Verify with tests that headings, lists, quotes, links and image text are read as in "What is read".
- [ ] 2.2 Replace code blocks and diagrams with the spoken notes, and read tables row by row with column names. Verify with tests, including a table without a header and an empty table.
- [ ] 2.3 Treat raw HTML as plain text and cut a very long page at the limit with a note. Verify with tests that nothing from the HTML is run and the note names the place where reading stopped.
- [ ] 2.4 Check in the running app: select the text of two chunks and compare what the function says with what is on the page. Verify that nothing is missing or doubled.

## 3. Speech queue and player

- [ ] 3.1 Build the engine interface and the queue with prefetch of two chunks. Verify with a fake engine that audio is made ahead, played in order, and never plays half a chunk.
- [ ] 3.2 Add pause, continue, stop, next and previous paragraph, and speed. Verify with tests that continue resumes at the same word and a speed change applies to the next chunk.
- [ ] 3.3 Stop reading when the user opens another file, and when the helper stops. Verify with tests that the helper stopping gives one clear message and no restart loop.
- [ ] 3.4 Keep audio in memory only and delete the `say` file at once. Verify with a test that no audio file is left after stop and after quit.
- [ ] 3.5 Check in the running app: read a long page, open another file in the middle, kill the helper from the terminal in the middle. Verify the messages, and that the page and the reading place did not change.

## 4. Voice setup

- [ ] 4.1 Add the question to the first setup, with "no" as default and a "skip" that behaves the same. Verify that no download starts and no play button shows.
- [ ] 4.2 Build the voice list with sizes, "recommended", the Voxtral licence line, and the "cannot run here" state. Verify with tests that each scenario of "Choice of voice" shows the right text.
- [ ] 4.3 Download a voice with progress, cancel, retry and a hash check. Verify with a fake server that cancel leaves no partial files and a wrong hash fails the download.
- [ ] 4.4 Add the same section to the settings page: on or off, voice, speed, and a list with remove buttons. Verify that removing the chosen voice turns read aloud off with a message.
- [ ] 4.5 Store the choices and read them after a restart. Verify with a test that a missing voice file gives the "voice is missing" state.
- [ ] 4.6 Document the settings in the README of cairn. Verify that the steps in it work on a clean user account.
- [ ] 4.7 Check in the running app: first setup with yes, with no, and with a cancelled download; then turn it on in settings, switch voice and remove one. Verify each scenario of `voice-setup`.

## 5. Controls on the pages

- [ ] 5.1 Show the play button and the control bar on Markdown files and on the merge request description, only when read aloud is on. Verify that no button shows when it is off.
- [ ] 5.2 Add "read from here" for a selected paragraph. Verify that reading starts at that paragraph.
- [ ] 5.3 Add the keys and put them in the list of keys. Verify that they do not clash with the keys of `appearance`, and that every control works with the keyboard alone.
- [ ] 5.4 Show "preparing" when the voice is slower than the speech, and the note on the settings page. Verify with a slowed fake engine.
- [ ] 5.5 Check in the running app: read a merge request description and a Markdown file with each voice. Verify "Never by itself": opening files never starts speech.

## 6. Privacy and failure checks

- [ ] 6.1 Block the network for the app while reading. Verify that reading works and that nothing is sent.
- [ ] 6.2 Try a text with raw HTML, a very long text and unusual characters. Verify that nothing is run, memory stays low, and the voice does not crash.
- [ ] 6.3 Start Voxtral with too little free memory. Verify that the message suggests another voice.
- [ ] 6.4 Check in the running app: go through each scenario of "Stays on the computer" and "Failure while reading". Verify that all pass.

## 7. Highlight the spoken word (nice to have)

Build this last. If group 1 says that no engine gives word times, only build the paragraph mark.

- [ ] 7.1 Add a highlight token to the design tokens with enough contrast in all three themes. Verify with the contrast check in CI.
- [ ] 7.2 Highlight the spoken word where the engine gives times, and mark the paragraph where it does not. Verify with tests that each scenario of "Highlight the spoken word" holds.
- [ ] 7.3 Keep the word in view unless the user scrolled, add the "back to the spoken word" button, and respect reduced motion. Verify in the running app with a long page.
- [ ] 7.4 Check in the running app: read a page with Kokoro and watch the highlight stay on the right word for a full minute. Verify that it never runs ahead of the sound by more than one word.
