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
