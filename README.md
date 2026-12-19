# Yonder

A trip companion for a small group of friends and family: plan a trip together, use it on the road with no signal, and look back on it afterwards.

Open it at **https://pretzelgamingau.github.io/yonder/** and add it to your home screen.

## How it fits together

| File | What it is |
| --- | --- |
| `src/app.html` | The app itself. The same file also runs on claude.ai. |
| `src/web.js` | Lets the app run on this site: shared trips and sign-in come from Firebase instead of claude.ai. |
| `src/ideas.js` | The Ideas & help form: a message to the person who makes Yonder. Web only. |
| `src/gate.js` | The invite-only welcome page, shown to phones without a guest code. Web only. |
| `inbox.html` | The private dashboard: Ideas & help messages, and the guest codes that let people in. |
| `tools/build.py` | Combines them into `index.html`, rewording the few places that mention claude.ai. |
| `index.html` | The page GitHub Pages serves. Built; don't edit by hand. |
| `firestore.rules` | Who can read and change what in the database. |
| `sw.js`, `manifest.webmanifest`, `icons/` | Home-screen install and opening with no signal. |
| `tests/rules.test.cjs` | Checks the database rules. |

## Privacy

- Each phone signs in on its own with a private, anonymous id. No email or password is asked for.
- A shared trip opens only with its invite code. Nobody can list trips.
- Family pages can be read by anyone with the link, and changed only by phones on the trip.
- Ideas & help messages carry only what the person types, an optional reply contact and the kind of device. Only accounts listed in the `admins` collection can read them, and that list can only be changed in the Firebase console.
- While Yonder is invite-only, trips, a phone's own data, family-page changes, Ideas & help and AI help all need a phone whose guest code is still on. The database rules and the AI relay check this, not only the welcome page. Family pages stay open to read.
- Guest codes and the list of phones that used them can only be seen by accounts in `admins`.
- Nothing personal lives in this repository. Trip data stays in the database and on people's phones.

## The dashboard

Open `inbox.html` on the site and sign in with Google. The first time, the page shows an ID: add it as a document in a Firestore collection named `admins` (any field will do), then reload.

- **Messages**: what people send from Ideas & help.
- **Guests**: make a guest code for each person and copy the invite (a link that fills the code in). The card shows which phones have used it. Switch a code off to lock that person out, remove a single phone, or delete the code. Your own phone needs a code too.

## Automatic updates

Two GitHub Actions publish changes when they reach `main`, so nothing has to be pasted by hand:

- **Publish database rules** (`.github/workflows/rules.yml`): when `firestore.rules` changes, runs every check in `tests/rules.test.cjs` on a test database, then publishes the rules only if all pass.
- **Deploy AI relay** (`.github/workflows/relay.yml`): when `relay/worker.js` changes, deploys it to Cloudflare. The Claude key and the daily allowance settings stay as they are in Cloudflare.

Both can also be run by hand from the repository's Actions tab. They need, under Settings, Secrets and variables, Actions:

| Name | Kind | What it is |
| --- | --- | --- |
| `FIREBASE_RULES_KEY` | secret | A Google Cloud service account key (JSON) whose only role is Firebase Rules Admin |
| `CLOUDFLARE_API_TOKEN` | secret | A Cloudflare API token made from the "Edit Cloudflare Workers" template |
| `CLOUDFLARE_ACCOUNT_ID` | variable | The Cloudflare account ID |
| `CAPS_KV_ID` | variable | The ID of the `yonder-ai-caps` KV namespace |

## Building and testing

```bash
python3 tools/build.py
```

```bash
npx firebase emulators:exec --only firestore --project yonder-b82f5 "node tests/rules.test.cjs"
```

For a local try-out against the emulators, serve the folder and open `http://127.0.0.1:<port>/?emu=1`.
