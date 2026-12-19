# Architecture

Last checked against the code: 2026-12-19.

- **One app, two homes.** `src/app.html` is the whole app (about 500 KB, one file). It runs unchanged
  as a claude.ai artifact, and on the web at https://pretzelgamingau.github.io/yonder/.
- **Web build.** `tools/build.py` joins `src/app.html` + `src/web.js` + `src/ideas.js` into
  `index.html`. It applies a list of exact text replacements (`CHANGES`), each with the number of
  times it must match, so the build stops if the app's text has drifted.
- **`src/web.js`** supplies `window.claude.use()` with Firebase behind it: anonymous sign-in per
  phone, shared trips in Firestore. Firebase project id: `yonder-b82f5`.
- **Firestore.** Trips under `t/{code}` (parts in subcollection `b`), family pages under `f/{id}`
  with a `w` list of phones allowed to change them, `admins` for inbox readers. Rules in
  `firestore.rules`, tested by `tests/rules.test.cjs`.
- **Ideas & help.** `src/ideas.js` sends a message; `inbox.html` reads them (Google sign-in, admins only).
- **AI relay.** `relay/worker.js` is a Cloudflare Worker (`yonder-ai`) between the app and Claude.
  The key lives only in Cloudflare. Per-phone and overall daily allowances in KV (`CAPS`). Details
  in `relay/README.md`. It is deployed by pasting into the Cloudflare dashboard, not from this repo.
- **Offline.** `sw.js` (cache name `yonder-v1`) + `manifest.webmanifest` + `icons/`.
- **Hosting.** GitHub Pages from `main`, repository root, `.nojekyll`. No build step on the server:
  the committed `index.html` is what people get.
