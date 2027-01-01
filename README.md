# A Life in Progress — personal website

An archive-first personal website built with Astro. The site is a presentation layer; your writing and data remain portable in Markdown and JSON.

## Run locally

Requires Node.js 22.12.0 or higher.

```bash
npm install
npm run dev
```

## Content

- Journal entries: `src/content/journal/*.md`
- Goals and countdowns: `src/data/site.json`
- Styles: `src/styles/global.css`

## Build

```bash
npm run build
```

The generated site is written to `dist/`.

## Deploy to Cloudflare Workers

This is a static Astro site. No Astro Cloudflare adapter is required.

- Build command: `npm run build`
- Deploy command: `npx wrangler@latest deploy`
- Worker name and static asset directory: `wrangler.jsonc`

The Cloudflare Workers Build integration can connect to this GitHub repository and deploy automatically on pushes to `main`.

## Backups and ownership

Keep an independent local copy and a second backup outside GitHub. Keep original media files in your own archive rather than relying only on embedded third-party media. Review content before publishing because this repository is public.

## Domain

Cloudflare initially provides a `workers.dev` URL. A custom domain can be connected later from the Cloudflare dashboard.


## Garmin running mileage sync

The repository includes an optional scheduled sync using Garmin's official Personal API.

1. In Garmin Connect Web, create a Personal API key (Profile & Account → Settings → Personal API Key).
2. Add the key to this GitHub repository as an Actions secret named `GARMIN_PERSONAL_API_KEY` (Settings → Secrets and variables → Actions → New repository secret).
3. Run the `Sync Garmin running mileage` workflow once from the Actions tab to test it. After that, it runs every six hours.

The sync reads the selected year's activities with the `running` activity type, sums distance in miles, and updates only the annual Running goal in `src/data/site.json`. It does not publish activity names, dates, routes, pace, heart rate, or FIT files. The API key is never stored in the repository.

Garmin Personal API keys expire on the date selected when creating them; Garmin currently offers 30, 90, 180, or 365 days. The key is shown only once. Store it securely and rotate it before expiry. Garmin's Personal API is intended for personal, non-commercial use.


## One-tap meditation counter

The homepage reads the annual meditation total from `GET /api/meditation`. A private endpoint, `POST /api/meditation/sitting`, increments the counter.

Cloudflare Worker bindings in `wrangler.jsonc`:
- KV namespace binding: `MEDITATION_KV`
- Static asset binding: `ASSETS`

Before using the iPhone Shortcut:
1. In Cloudflare, open Workers & Pages → `life-in-progress` → Settings → Variables and Secrets.
2. Add a **Secret** named `MEDITATION_API_TOKEN`. Generate a random value with at least 32 characters, store it in a password manager, and do not put it in GitHub source files or chat.
3. Save and deploy the Worker after adding the secret.
4. Configure an iPhone Shortcut to send an HTTPS POST request to `https://yinglives.com/api/meditation/sitting` with header `Authorization: Bearer <your secret>` and JSON body `{"requestId":"<a newly generated UUID>" }`.

The endpoint only increments the single annual counter and returns the new total. It does not store session times or durations. The public GET endpoint returns only the annual total and target.
