# Yonder AI relay

A Cloudflare Worker between the app and Claude. The Claude key is stored only in Cloudflare as a secret,
so phones never see it. Every request must come from a signed-in phone that has joined a real trip,
and each phone has a daily allowance. Every request uses Claude Haiku 5.5.

## Set up (Cloudflare dashboard, no command line)

1. Workers & Pages > Create > Create Worker. Name it `yonder-ai`, then Deploy.
2. Edit code: replace everything with `worker.js` from this folder, then Deploy.
3. Storage & Databases > KV > Create a namespace called `yonder-ai-caps`.
4. Back in the Worker: Settings > Bindings > Add > KV namespace. Variable name `CAPS`, namespace `yonder-ai-caps`.
5. Settings > Variables and Secrets > Add. Type **Secret**, name `ANTHROPIC_API_KEY`, paste the Claude key.

Optional settings (type Text): `PHONE_DAILY` (default 40 requests per phone per day),
`ALL_DAILY` (default 300 for everyone together), `SEARCH_WEIGHT` (default 5: a web search counts as 5),
`NOTRIP_DAILY` (default 10 for a phone that has not joined a trip yet, such as when choosing where to go).

With the defaults, the most a full day can cost is roughly one US dollar.

## Endpoints

Phones without a guest code that is still on get `403 not_invited` (see the dashboard's Guests tab).

- `GET /status` with a Firebase ID token: how many requests this phone has left today.
- `POST /ai` with a Firebase ID token and `{ code?, messages, system?, maxTokens?, webSearch?, stream?, effort?, images? }`.
  `images` is at most one `{ mediaType, data }` (JPEG, PNG or WebP, base64).
