
# Tulkit Demo

Interactive visual toolkit built with React + Vite.

## Setup

```bash
npm i
```

## Scripts

```bash
npm run dev        # local development server
npm run preview    # serve the production build locally
npm run lint       # static quality checks (syntax, a11y guards, language checks)
npm run typecheck  # TS baseline checks
npm run test       # unit/integration tests
npm run build      # production bundle
npm run test:e2e   # smoke e2e checks against vite preview
npm run check      # full local CI sequence
```

## Deploy

The app is configured for static deployment.

### Vercel

```bash
npm i
npm run build
```

Import the repo into Vercel. The included `vercel.json` points Vercel at `dist/` and rewrites all SPA requests to `index.html`.

### Netlify

```bash
npm i
npm run build
```

Deploy the repo in Netlify. The included `netlify.toml` and `public/_redirects` publish `dist/` and keep SPA navigation working on direct reloads.
