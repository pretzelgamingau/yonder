# Gotchas

- **`index.html` is built.** Hand edits are lost on the next build. Change `src/` and rebuild.
- **Changing wording in `src/app.html` can break the build.** `tools/build.py` matches exact strings
  with expected counts. If it stops, update the matching entry in `CHANGES`.
- **Everything in the repository is public** and served by GitHub Pages, these notes included.
- **The relay is not deployed from here.** After changing `relay/worker.js`, it must be pasted into
  the Cloudflare dashboard by the owner.
