# Yonder: notes for Claude

Yonder is the itinerary / trip companion app. Read this file first, then the notes in
[`docs/memory/`](docs/memory/README.md). They are the project's memory: rely on them, and on the code,
rather than on what you recall from an earlier conversation.

## Start of every session

1. Read `docs/memory/README.md` (the index), then open every note that bears on the task.
2. Check a note against the code before acting on it. If they disagree, the code wins: fix the note.

## End of every piece of work

Update the memory in the same commit as the change:

- A decision and its reason -> `docs/memory/decisions.md`
- How something works that is not obvious from the code -> `docs/memory/architecture.md`
- A trap that cost time -> `docs/memory/gotchas.md`
- What is planned, in progress or parked -> `docs/memory/roadmap.md`
- How the owner wants things done -> `docs/memory/preferences.md`

Add a new file for a new subject and list it in the index. Keep notes short, dated (YYYY-MM-DD) and
current: correct or delete a line that is no longer true instead of adding a contradicting one.

## What never goes in here

This repository is public and GitHub Pages serves every file in it. Never write names, contact
details, trip contents, invite codes, keys, tokens or anything else private into these notes or
anywhere else in the repository.

## Working rules

- Edit `src/app.html`, `src/web.js` and `src/ideas.js`. Never edit `index.html` by hand: run
  `python3 tools/build.py` and commit the result.
- After changing `firestore.rules`, run the rules test (command in `README.md`).
