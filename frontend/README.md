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
| `bun run app:dev` | Run the iOS app in the Simulator, loading from the dev server (hot reload) |
| `bun run app:build` | Build the web app for the iOS app and copy it into `ios/` |
| `bun run app:open` | Open the iOS project in Xcode |
| `bun run app:assets` | Regenerate the app icon and launch screen from `assets/*.svg` |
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
    mobile/       The phone layout: home screen, search, page header, bottom sheets
  lib/platform.ts Everything that differs between a browser and the iOS app
  stores/         Small Zustand stores (UI, tree, recent pages, editor registry)
ios/              The iOS app (Capacitor): an Xcode project that wraps the built web app
assets/           App icon and launch screen drawings (SVG)
capacitor.config.ts
```

## Phones and the iOS app

Below 768px wide Folio switches to a touch layout: a home screen with the page tree, search and
"new page" under the thumb, one page per screen with a back button, bottom sheets in place of
menus and side panels, and a formatting bar above the keyboard. It is the same code in a phone's
browser and in the iOS app.

The iOS app is this web app packaged with [Capacitor](https://capacitorjs.com). It needs a Mac
with Xcode.

```bash
bun run dev              # the web dev server, as usual
bun run app:dev          # pick a simulator; the app loads from the dev server with hot reload
```

To build the app with the web files inside it (what you ship):

```bash
cp .env.example .env.app # then set the three addresses below
bun run app:build        # builds in "app" mode and copies the result into ios/
bun run app:open         # Xcode: choose a device, Run or Archive
```

`.env.app` must hold full addresses, because the app's pages don't come from a website:

| Variable | What it is |
|---|---|
| `VITE_API_URL` | The API, e.g. `https://api.example.com` |
| `VITE_WS_URL` | The same server for live editing, e.g. `wss://api.example.com` |
| `VITE_WEB_URL` | The website. Copied links and links in emails open there |

Good to know:

- The API always accepts the app (its pages have the origin `capacitor://localhost`), also when
  `WEB_URL` limits it to one website. See `backend/src/lib/origins.ts`.
- Sign-in uses the login token, so nothing else needs setting up. Google sign-in is hidden in the
  app: Google doesn't allow it inside an app's web view.
- Exports (Markdown, HTML, CSV, PDF) are file downloads and are offered in browsers only.
- Before the App Store: change the bundle id (`appId` in `capacitor.config.ts` and the Xcode
  project) to one registered to your Apple developer account.
- Native code lives in `ios/App/App` (`App.swift`, `CapacitorView.swift`). After adding a
  Capacitor plugin run `bunx cap sync ios`.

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
