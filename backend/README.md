# Folio backend

The backend for **Folio**, a free all-in-one workspace: Bun + Hono, Postgres + pgvector, Drizzle ORM.

It serves the REST API (`/api`), sign-in (Better Auth, `/api/auth`), live collaboration
(Yjs over WebSockets, `/collab/:pageId`), live workspace events (`/events/:workspaceId`) and
read-only public pages (`/public/share/:token`).

## Run it locally

Needs [Bun](https://bun.sh) 1.3+ and Docker. The web app lives in `../frontend`.

```bash
cp .env.example .env            # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
# Postgres 18 + pgvector on port 5480 (skip if you already have one; point DATABASE_URL at it)
docker run -d --name folio-postgres --restart unless-stopped -p 127.0.0.1:5480:5432 \
  -e POSTGRES_USER=folio -e POSTGRES_PASSWORD=folio -e POSTGRES_DB=folio \
  -v folio-api_folio-pg:/var/lib/postgresql pgvector/pgvector:pg18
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

`docker-compose.yml` runs the API on the server's own network, with settings from `.env`. Postgres
(with pgvector), the frontend and HTTPS are up to you; the database is the one already running.

1. Copy `.env.example` to `.env` and fill it in (at least `DATABASE_URL`, `API_URL` and
   `BETTER_AUTH_SECRET`). `localhost` in `DATABASE_URL` is the server itself. `WEB_URL` is
   optional: left empty, any website may call the API, and auth redirect links are not checked
   (see `src/lib/origins.ts`). Set it to your frontend's address to lock that down.
2. Run `./deploy.sh`. It pulls the latest code (`git pull --ff-only`; local edits on the server stop
   it rather than being overwritten), builds the image, runs database migrations, and waits until
   the API is healthy. `./deploy.sh --no-pull` deploys the code as it is, and
   `docker compose up -d --build` does the same without the checks.

The API listens on `PORT` from `.env` (4100 if unset). Host networking needs a Linux
server; on a Mac, turn on host networking in Docker Desktop. `./deploy.sh status`, `logs` and `stop`
do what they say.

### Deploying on every push

`.github/workflows/deploy-backend.yml` runs `./deploy.sh` on the server whenever a push to `main`
changes `backend/` (pushes that only touch the frontend don't deploy). You can also start it by hand
from the Actions tab (**Deploy backend → Run workflow**). It needs a self-hosted runner on the server:

1. On GitHub: **Settings → Actions → Runners → New self-hosted runner → Linux**, and run the commands
   it shows on the server, as the user that owns the checkout (`sujith-c`), not as root.
2. Install it as a service so it survives reboots: `sudo ./svc.sh install sujith-c && sudo ./svc.sh start`.
3. That user must be able to run Docker without sudo (`sudo usermod -aG docker sujith-c`, then sign
   in again and restart the runner).

The workflow deploys from the checkout at `/home/sujith-c/sujith/folio/backend` (change `DEPLOY_DIR`
in the workflow if it moves), so `.env` stays on the server and never goes near GitHub. The repo is
public: keep self-hosted jobs on `push` to `main` only, never on `pull_request`, or a fork could run
commands on the server.

On hold for later: file uploads and media, and notifications.
