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

## Backups and ownership

Keep an independent local copy and a second backup outside GitHub. Keep original media files in your own archive rather than relying only on embedded third-party media. Review content before publishing because this repository is public.

## Deployment

Deploy to a static host such as Cloudflare Pages or Vercel using `npm run build` and output directory `dist`. Replace the placeholder `site` URL in `astro.config.mjs` with your final domain before production deployment.
