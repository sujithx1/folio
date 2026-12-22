# Folio backend

The backend for **Folio**, a free all-in-one workspace: Bun + Hono, Postgres + pgvector, Drizzle ORM.

It serves the REST API (`/api`), sign-in (Better Auth, `/api/auth`), live collaboration
(Yjs over WebSockets, `/collab/:pageId`), live workspace events (`/events/:workspaceId`) and
read-only public pages (`/public/share/:token`).

## Run it locally

Needs [Bun](https://bun.sh) 1.3+ and Docker. The web app lives in `../frontend`.

```bash
cp .env.example .env            # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
docker compose up -d            # Postgres 18 + pgvector on port 5480
bun install
bun run db:migrate
bun run dev                     # http://localhost:4100
```

- API docs: http://localhost:4100/docs (OpenAPI at `/openapi.json`)
- Without `SMTP_URL`, emails (verification, password reset, invites) are printed to the console
  and email verification isn't required.
- Meaning-based search runs a small open model (all-MiniLM-L6-v2) on this server. It downloads
  (~25 MB) on first start and is cached. Set `EMBEDDINGS=false` to turn it off; keyword search
  keeps working.

## Scripts

| Script | What it does |
|---|---|
| `bun run dev` | Start with hot reload |
| `bun run db:generate` | Create a migration from schema changes in `src/db/schema` |
| `bun run db:migrate` | Apply migrations |
| `bun run db:studio` | Browse the database |
| `bun run test` | API tests against the `folio_test` database (see `.env.test`) |
| `bun run typecheck` / `lint` / `format` | Checks |

Tests need a `folio_test` database: `docker exec folio-postgres psql -U folio -c "create database folio_test"`,
then `DATABASE_URL=postgres://folio:folio@127.0.0.1:5480/folio_test bun run db:migrate`.

## Layout

```
src/
  index.ts          Bun server: HTTP + WebSocket upgrade
  app.ts            Hono app, middleware (CORS, CSRF, rate limits, body limits), routes
  auth/             Better Auth setup and session middleware
  db/               Drizzle client, schema, migrations
  lib/permissions   Who can do what on a page (roles, private pages, overrides, grants)
  collab/server.ts  Yjs rooms: load, sync, presence, save
  services/         Pages, databases (filters/sorts/relations/rollups), search, sharing,
                    comments, versions, templates, import
  jobs/             pg-boss queue (embeddings)
  routes/           OpenAPI routes
deploy.sh           Builds the API Docker image and runs it as a container
```

## Permissions in one paragraph

Owners, admins and members can open every workspace page; guests open only what's shared with
them. A page under a private root page belongs to whoever created that root. A workspace-wide
setting on a page (or the nearest page above it) replaces members' default access there, and
access granted to a person on a page applies to everything inside it. `lib/permissions.ts`
implements this, and every route, the collaboration socket, search and public links go through it.

## Deploying

`./deploy.sh` builds the API's Docker image and runs it as a container named `folio-api`. Postgres
(with pgvector), the frontend and HTTPS are up to you.

1. Copy `.env.example` to `.env.production` and fill it in (at least `DATABASE_URL`, `API_URL` and
   `BETTER_AUTH_SECRET`). Postgres on the same machine is `host.docker.internal`. `WEB_URL` is
   optional: left empty, any website may call the API, and auth redirect links are not checked
   (see `src/lib/origins.ts`). Set it to your frontend's address to lock that down.
2. Run `./deploy.sh`. It runs database migrations, waits until the API is healthy, and rolls back to
   the previous version if the new one fails to start.

The API listens on the `PORT` set in `.env.production` (4100 if unset), on `127.0.0.1` only; set
`BIND=0.0.0.0` when running the script to make it reachable from outside the machine.
`./deploy.sh status`, `logs` and `stop` do what they say; `./deploy.sh --help` lists the options.

On hold for later: file uploads and media, and notifications.
