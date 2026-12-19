# Yonder: notes for Claude

Yonder's project memory is kept privately, outside this public repository, in the owner's Claude doc
"Yonder project memory": https://claude.ai/artifact/MFBYQiARgsKi1U6aoNcBtx

## Start of every session

1. Read that doc with the Claude Docs tools. Rely on it and on the code, not on recall.
2. Check a note against the code before acting on it. If they disagree, the code wins: fix the note.
3. If the doc cannot be opened from this session, say so to the owner instead of guessing.

## End of every piece of work

Record what was learned in the matching section of the doc (architecture, decisions, gotchas,
roadmap, owner preferences), dated YYYY-MM-DD.

## Keep it out of the repository

This repository is public and GitHub Pages serves every file in it. Do not write project notes,
names, trip contents, invite codes, keys or tokens into the repository.

## Working rules

- Edit `src/app.html`, `src/web.js` and `src/ideas.js`. Never edit `index.html` by hand: run
  `python3 tools/build.py` and commit the result.
- After changing `firestore.rules`, run the rules test (command in `README.md`).
