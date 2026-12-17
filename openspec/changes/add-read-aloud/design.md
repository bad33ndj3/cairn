# Design

## Context

See `proposal.md` for the reason and the scope.

- cairn has two safety rules that matter here. Text from a merge request is not trusted, and cairn sends only what it must. See `openspec/config.yaml`.
- The renderer has no network and no file access. Everything else goes through the main process. See `read-merge-request`, decision 2.
- We listened to samples on an Apple M1 Pro (32 GB) on 17 December 2026. Kokoro and Voxtral both sounded good enough. The macOS voice did not. These are impressions, not measurements. The numbers come from task group 1.
- What we know from the documentation:
  - [`mlx-audio`](https://github.com/Blaizzy/mlx-audio) runs both Kokoro and Voxtral on Apple silicon, and needs Python 3.11 or newer.
  - Kokoro is small (82 million parameters) and is released as open weights, see its [model page](https://huggingface.co/hexgrad/Kokoro-82M).
  - Voxtral 4B is released under CC BY-NC 4.0, so non-commercial use only, see its [model page](https://huggingface.co/mistralai/Voxtral-4B-TTS-2603).
  - macOS has the `say` command, which speaks or writes an audio file. It is part of the system, so there is nothing to download.

## Goals / Non-Goals

**Goals:**

- Prove first that a voice can speak a long page without gaps, from inside the app.
- Keep one path for all three voices, so controls, speed and highlight work the same.
- Keep the text on the computer and leave no audio behind.

**Non-Goals:**

- Streaming from a cloud voice. Text would leave the computer.
- Support for Windows or Linux voices. The first version is for macOS.
- A voice for other languages.

## Decisions

### 1. One small interface in front of three voices

```text
renderer      play, pause, stop, speed          (typed messages only)
  │
main process  speech queue: chunks, prefetch, player state
  │
voice engine  speak(text, voice, speed) → audio + optional word times
  ├─ kokoro   helper process, mlx-audio
  ├─ voxtral  helper process, mlx-audio
  └─ macos    `say`, one call per chunk
```

Each engine takes one chunk of text and returns audio, and word times when it can. The queue, the controls and the highlight do not know which engine runs. A fourth voice later means one new engine.

Rejected: calling each engine from the renderer. The renderer must stay without file access and network.

### 2. A helper process for Kokoro and Voxtral

The main process starts one helper that loads the model once and keeps it warm while read aloud is on. Loading again for every paragraph would add a wait before each one. Group 1 measures the load time.

- Text goes in through standard input, never as a command line argument. Arguments show up in the process list.
- The helper has no network. The environment is set to offline, and only the download step is allowed to reach the network.
- The voice name comes from a fixed list in cairn, never from text of a merge request.
- If the helper stops, the queue stops and says so (see the spec: "Voice stops working"). It does not restart in a loop.

**Where the helper's Python comes from is the riskiest part.** Advice: after the user said yes, cairn makes a private environment in its own data folder and installs `mlx-audio` into it, with the extra packages that Kokoro and Voxtral need. We saw in the try-out that both voices need extra packages that the base install lacks. A prototype in group 1 shows whether this is reliable and how long it takes. If not, the fallback is a route for Kokoro without Python, and Voxtral is dropped from the list for now.

Rejected for now: shipping Python inside the app. It makes the app much bigger for a feature that is off by default.

### 3. The macOS voice goes through the same path

`say` can write an audio file for a chunk of text. cairn reads that file into the player and deletes it at once. So the macOS voice uses the same queue and the same controls. It has no word times, so it gets the paragraph mark.

### 4. Read from the rendered page

The text to speak is taken from the same document the user sees. Each word keeps a link to its place on the page. That is what makes the highlight possible, and what keeps "read from the selected paragraph" simple.

A pure function turns the document into chunks. Roughly one paragraph per chunk, split further at sentence ends when it is long. Code blocks and diagrams become the short spoken notes in the spec. Tables are read row by row. Raw HTML is plain text, like everywhere else in cairn.

The function lives in `shared/` with the other pure rules, so it can be tested without a window.

### 5. Prepare ahead, play one chunk at a time

The queue makes audio for chunk 1, starts playing it, and makes chunk 2 and 3 while it plays. Memory use stays small because only the next few chunks wait. When the voice is too slow, the player waits at the end of a chunk and shows "preparing". It never plays half a chunk.

Pause and continue keep the place at word level: the queue stores the chunk and the word. Changing speed applies to the next chunk, because audio that was made is not made again.

### 6. No audio on disk

Audio lives in memory only. The macOS temporary file is deleted as soon as it is read. Nothing is cached between runs. The cost is that a page that is read twice is made twice. We accept this, because a merge request can hold names and code, and audio files of it on a disk are easy to forget.

### 7. Downloads: after consent, from a fixed place, checked

- The user picks a voice and sees its size. Only then does the download start.
- A voice comes from one fixed address per voice. The files are checked against a known hash before the voice can be used. A mismatch is a failed download.
- A download goes to a temporary folder first and moves into place when it is complete. Cancel removes the temporary folder.
- The first version stores voices in the data folder of cairn. Settings show each voice with its size on disk and a remove button.

### 8. The question lives in the first setup, and in settings

Both screens use one component: the voice list, the size, the licence line and the download step. They differ only in the text around them.

`merge-request-overview` plans the first setup and the settings page. This change needs them sooner. If this change is built first, it adds the smallest version of both, a single page with this one question, and `merge-request-overview` grows it.

### 9. Highlight is built last and may be dropped

Highlight needs word times. We have not checked which engine gives them. The documentation of `mlx-audio` does not say. Group 1 checks Kokoro and Voxtral. The macOS `say` command has no word times at all.

If an engine gives no times, the paragraph mark in the spec is the fallback. Nothing else in the change depends on highlight.

The spoken word uses a design token for its color, with the contrast rule of `appearance`. It does not scroll the page when the user scrolled away.

## Risks / Trade-offs

- [The helper is heavy to set up] → Do this in group 1 and decide go or no go there. Show the size and the steps before anything is installed.
- [Voxtral is too slow or too heavy on 16 GB computers] → Measure. Show "may be slow on this computer" and never hide the voice.
- [Voxtral's licence is non-commercial] → Say so in the list, with a link. Kokoro stays the recommended voice. The user decides.
- [A voice mispronounces names and abbreviations, such as product names] → Accept in this version. A list of pronunciations is out of scope.
- [A merge request holds a huge text] → Read up to a limit and say where it stopped, instead of using all memory.
- [A model file is tampered with] → Download from a fixed address and check a hash before use.
- [Speech models are an AI part, and `config.yaml` says no AI runs inside cairn] → The voice only turns the text into sound. It does not read, judge or change meaning. Update the rule when this change is approved.

## Open Questions

- Should reading the comments of the conversation come with this feature? It is not planned. Adding it later is cheap, because comments are text on a page too.
- Which keys do we use? They must not clash with the keys of `appearance`. Choose them when building group 5.
