# Folio frontend

The web app for **Folio**: React 19 + Vite + TypeScript, shadcn/ui, TanStack Router and Query,
BlockNote (editor) with Yjs for live collaboration. Talks to `../backend`.

## Run it locally

Start `backend` first, then:

```bash
cp .env.example .env     # VITE_API_URL=http://localhost:4100, VITE_WS_URL=ws://localhost:4100
bun install
bun run dev              # http://localhost:5180
```

## Scripts

| Script | What it does |
|---|---|
| `bun run dev` | Dev server |
| `bun run build` | Production build into `dist/` |
| `bun run gen:api` | Regenerate typed API client types from the running API's OpenAPI spec |
| `bun run e2e` | Playwright tests in your installed Chrome (both dev servers must be running) |
| `bun run typecheck` / `lint` / `format` | Checks |

Run `gen:api` after changing API routes; `src/api/schema.d.ts` is generated.

## Layout

```
src/
  api/            Typed client (openapi-fetch) + generated schema
  routes/         File-based routes (TanStack Router); /s/$token is the public page
  features/
    auth/ workspace/ shell/   Sign-in, workspaces, settings, sidebar
    pages/        Page tree, page view, history, export, import, templates
    editor/       BlockNote editor, custom blocks (callout, sub-page, database, mentions), Yjs hook
    database/     Table, board, list, calendar, gallery views; filters, sorts, cells
    search/       Cmd-K palette, related pages
    sharing/      Share menu, public pages
    comments/     Comment threads
    realtime/     Live workspace events
  stores/         Small Zustand stores (UI, tree, recent pages, editor registry)
```

## Keyboard shortcuts

| Keys | Action |
|---|---|
| ⌘K / Ctrl+K | Search and commands |
| ⌘\ / Ctrl+\ | Show or hide the sidebar |
| / | Block menu in the editor |
| @ | Mention a person, page or date |
| ⌘Enter | Post a comment |

## Deploying

The `Dockerfile` builds static files and serves them with Caddy; `../backend/deploy` runs it
with the API behind one address. To host the web app on its own (e.g. Cloudflare Pages), build
with `VITE_API_URL` and `VITE_WS_URL` pointing at the API, and set the API's `WEB_URL` to the
app's address. `public/_redirects` handles client-side routes there.
