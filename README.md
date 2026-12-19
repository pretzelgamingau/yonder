# Yonder

A trip companion for a small group of friends and family: plan a trip together, use it on the road with no signal, and look back on it afterwards.

Open it at **https://pretzelgamingau.github.io/yonder/** and add it to your home screen.

## How it fits together

| File | What it is |
| --- | --- |
| `src/app.html` | The app itself. The same file also runs on claude.ai. |
| `src/web.js` | Lets the app run on this site: shared trips and sign-in come from Firebase instead of claude.ai. |
| `tools/build.py` | Combines the two into `index.html`, rewording the few places that mention claude.ai. |
| `index.html` | The page GitHub Pages serves. Built; don't edit by hand. |
| `firestore.rules` | Who can read and change what in the database. |
| `sw.js`, `manifest.webmanifest`, `icons/` | Home-screen install and opening with no signal. |
| `tests/rules.test.cjs` | Checks the database rules. |

## Privacy

- Each phone signs in on its own with a private, anonymous id. No email or password is asked for.
- A shared trip opens only with its invite code. Nobody can list trips.
- Family pages can be read by anyone with the link, and changed only by phones on the trip.
- Nothing personal lives in this repository. Trip data stays in the database and on people's phones.

## Building and testing

```bash
python3 tools/build.py
```

```bash
npx firebase emulators:exec --only firestore --project yonder-b82f5 "node tests/rules.test.cjs"
```

For a local try-out against the emulators, serve the folder and open `http://127.0.0.1:<port>/?emu=1`.
