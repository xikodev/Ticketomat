# Ticketomat backend

TypeScript backend using Node's built-in HTTP server.

## Run

From `backend/`, run `npm run build`, then `npm start`.
Install existing development dependencies with `npm ci` if needed.

The server defaults to `0.0.0.0:3000`. Override the address with `HOST`
and the port with `PORT` environment variables.

## Structure

```text
src/
    index.ts         # HTTP server startup
    config.ts        # Environment configuration
    app.ts           # Routing and fallback responses
    routes/
        health.ts      # Health endpoint
```

See [API.md](API.md) for endpoint documentation.

## Database models and Google sign-in

This project uses **Prisma 8 RC** (`@prisma/orm-postgres`), whose authoring and
migration commands differ from Prisma 7. Keep the existing layout:

```text
backend/
    prisma.config.ts                  # Contract path and DATABASE_URL
    .env.example                      # Copy to .env for local credentials
    migrations/
        app/
            refs/db.json              # Last recorded development DB state
            <timestamp>_<name>/
                migration.ts          # Generated, reviewable migration source
                ops.json              # Compiled migration operations
                migration.json        # Migration history metadata
        snapshots/<hash>/             # Generated contracts for migration states
    src/
        prisma/
            contract.prisma           # Edit models here
            contract.json             # Generated runtime contract; commit it
            contract.d.ts             # Generated types; commit them
            db.ts                     # Shared database client
        routes/                       # HTTP handling
        app.ts
        config.ts
        index.ts
```

The domain models and Session model belong in one contract while the schema is small. Import the
existing `db` from `src/prisma/db.ts` in backend services; the frontend must never
connect directly to PostgreSQL. When authentication is implemented, put its HTTP
endpoint in `src/routes/auth.ts` and Google verification/account lookup logic in
`src/services/auth.ts`. Authentication is now implemented in `src/routes/auth.ts` and
`src/services/auth.service.ts`; see Google sign-in setup below.

- `User`: application identity, unique email and optional unique username.
- `Account`: external identity, with unique `(provider, providerAccountId)` and a
  foreign key to `User`. One user can have several external identities.
- `Event`: event details and an optional unique external provider identity.
- `Auction`: one ticket offered by a seller for an event; includes seat details.
  There is no `ticketId` or separate `Ticket` table.
- `Bid`: an amount offered by a user on an auction.

The contract maps model names to the lowercase table names in the diagram.
Foreign keys protect relationships; deleting a user cascades to external
accounts but is restricted when auctions or bids refer to that user. Auctions
with bids and events with auctions are also protected from deletion. Prisma 8
creates supporting foreign-key indexes. Additional indexes support event dates,
auction closing dates, and bid history.

Prices use `numeric(12,2)` and ratings use `numeric(3,2)`. Prisma 8 exposes these
as decimal **strings**, so pass values such as `"12.50"`, avoiding JavaScript
floating-point arithmetic for money. The current design assumes one application
currency; select that currency before implementing bidding or add a currency
field if multiple currencies are needed. `DateTime` uses timezone-aware
PostgreSQL timestamps and JavaScript `Date` values.

Database checks enforce ratings between 0 and 5, nonnegative starting prices,
positive bids, end times after start times, and both event provider fields being
present or absent together. Bidding rules that depend on other rows—no seller
self-bids, an open auction, an amount above the current highest bid—still require
transactional service logic. The models alone do not implement an auction engine.

### Google authentication readiness

The identity schema supports direct Google Identity Services sign-in. Store
`provider = "google"` and the **verified** Google ID token's `sub` as
`providerAccountId`. Use that pair for returning-user lookup; email can change.
The username is nullable until onboarding, and first/last names and avatar are
optional because profile claims need not all be available. `emailVerified`
defaults to false; populate it only from a trusted verification result. Request
email scope and require an email before creating a user under this schema.

Before inserting accounts, the auth service must verify the token signature,
audience, issuer, and expiry, protect the sign-in endpoint against CSRF, and
create `User` and `Account` together transactionally. Handle unique-constraint
races. Normalize email/username consistently before lookup and writes; the
current unique constraints are case-sensitive. An email collision with a different
identity must lead to explicit account linking, not automatic login as that user.

No password or Google access/refresh token columns are needed for sign-in alone.
Application sessions use the `Session` model storing a token hash, user reference,
and expiry. Sessions are revocable and are separate from Google ID tokens. This is a
custom identity schema, not a claim of compatibility with an off-the-shelf Auth.js
or other adapter, which may require its own fields and ID types.

See Google's [server-side ID token verification guide](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

### Local configuration and migrations

Run commands from `backend/`. Copy `.env.example` to `.env`, then set
`DATABASE_URL` to your PostgreSQL database. The config requires PostgreSQL 18
capabilities. For the database in the root Compose file, use its configured
credentials with `localhost:5432` from your host. A backend container connects to
`db:5432`, since `localhost` inside a container means that container itself.
Start only the database with `docker compose up -d db` from the repository root
if Docker is available.

After editing models:

```bash
npm run contract:emit
npm run migration:plan -- --name describe_the_change
npm run migration:show -- <generated-migration-directory-name>
npm run migration:check
npm run build
```

Emission updates the runtime contract and TypeScript types. Planning is offline:
it writes migration files but does not modify PostgreSQL. Review the SQL shown
by `migration:show`, including any data-loss warnings. For an existing schema,
make intentional rename/backfill/removal decisions; do not blindly approve
`--delete` suggestions.

When ready to apply reviewed migrations to the configured database:

```bash
npm run db:migrate
npm run migration:status
```

For deployment, run the migration with development dependencies available before
starting the application (the runtime Docker image omits the Prisma CLI):

```bash
npm run db:migrate -- --to <reviewed-migration-directory-name>
```

Commit the source contract, both generated contract files, migration packages,
and their snapshots together. Do not edit `ops.json` or `migration.json` manually.
If you intentionally customize `migration.ts`, recompile it with
`node migrations/app/<directory>/migration.ts`, review it again, and run
`npm run migration:check`.

The repository records a starter `User`/`Post` contract in
`migrations/app/refs/db.json`. The generated migration history contains:

- `20261216T2015_baseline`: establishes the recorded starter schema in the graph.
- `20261216T2016_initial_ticketomat`: replaces it with the marketplace models,
  removing the disposable `Post` table and `User.name`/`User.updatedAt` columns.

Both migrations have been reviewed offline and pass `migration:check`; they have
not been applied to a live database. After configuring the database, apply with
`npm run db:migrate -- --to 20261216T2016_initial_ticketomat`.
Existing non-null usernames must be unique for the new unique constraint to apply.
A new empty database follows the full chain; an existing signed database
starts from its recorded state. If the live database differs, inspect and
reconcile it before applying anything; do not reset it.

Later plans start from the saved `db` reference, not automatically from the newest
migration directory. After applying locally through the config, Prisma advances
that reference. If you deliberately plan another change before applying the first,
pass `--from <previous-migration-directory-name>` to `migration:plan`.

See Prisma's [migration workflow](https://www.prisma.io/docs/orm/migrations/how-migrations-work).

## Google sign-in setup

Google sign-in is implemented with the GIS popup button, server-side verification
using `google-auth-library`, and revocable database sessions. No Google client
secret or callback/redirect URI is used by this flow. Session cookies are HttpOnly,
host-only, expire after seven days and are Secure in production. Token verification
uses a nonce bound to the browser. Account creation is transactional, returning
users are identified by Google `sub`, and email collisions require explicit linking.

### Google Cloud Console

On the **Ticketomat** Web application OAuth client, add these **Authorized
JavaScript origins** and save:

```text
http://localhost:5173
https://ticketomat.onrender.com
```

Leave Authorized redirect URIs empty for this implementation. Other applications'
callback URLs belong on their own clients. If the consent screen is in Testing,
add the accounts that will test the app to Test users. Both backend
`GOOGLE_CLIENT_ID` and frontend `VITE_GOOGLE_CLIENT_ID` must contain the same client
ID. No client secret belongs in the frontend.

### Run locally

The ignored environment files have been prepared for local development. The
frontend uses `VITE_API_URL=/api`; Vite proxies `/api/*` to `localhost:3000/*`.
The backend accepts `http://localhost:5173`, with non-Secure SameSite=Lax cookies
for HTTP localhost. Open the frontend on that exact origin, not `127.0.0.1` or a
different Vite port. Do not mix localhost with the deployed backend for this setup.

Apply the new, additive session migration from `backend/`:

```bash
npm run db:migrate -- --to 20261216T2313_add_auth_sessions
npm run migration:status
npm run dev
```

In another terminal, from `frontend/`, run `npm run dev`. Open
`http://localhost:5173`, sign in, refresh to confirm persistence, then sign out.
The session migration has been generated and reviewed; it is not applied
by the application on startup.

### Deploy to Render

Local `.env` files are ignored by Git. Set these in Render's Environment settings:

| Service | Variable | Value |
| --- | --- | --- |
| Backend | `DATABASE_URL` | Render internal database URL |
| Backend | `GOOGLE_CLIENT_ID` | Your Ticketomat OAuth client ID |
| Backend | `ALLOWED_ORIGINS` | `https://ticketomat.onrender.com` |
| Backend | `NODE_ENV` | `production` |
| Backend | `COOKIE_SECURE` | `true` |
| Backend | `COOKIE_SAME_SITE` | `lax` |
| Frontend | `VITE_GOOGLE_CLIENT_ID` | The same OAuth client ID |
| Frontend | `VITE_API_URL` | `/api` |

Use a same-origin API proxy so sign-in does not depend on third-party cookies
between the two separate `onrender.com` sites. On the frontend static site's
**Redirects/Rewrites**, add this rule **before** any SPA fallback:

| Source | Destination | Action |
| --- | --- | --- |
| `/api/*` | `https://ticketomat-1.onrender.com/*` | Rewrite |

Preserve `Cookie`, `Set-Cookie`, `Origin`, request method/body and the CSRF header
through the proxy; auth responses must not be cached. Render supports external
rewrite targets: [rewrite documentation](https://render.com/docs/redirects-rewrites).
Verify the deployed browser sends `/api/auth/*`, receives cookies, and stays
signed in after a refresh. The `__Host-` cookies deliberately omit `Domain`, so
cookies belong to the browser-visible host. If deploying the frontend through
Docker/Nginx instead of a Render static site, configure the equivalent proxy there.

Direct cross-site calls are also possible with frontend `VITE_API_URL` set to the
backend URL and backend `COOKIE_SAME_SITE=none`, `COOKIE_SECURE=true`, but browsers
that block third-party cookies can prevent that setup from working. Prefer the
same-origin proxy above or same-site custom domains.

Run the session migration before deploying backend code that needs it. Render's
runtime Docker image omits development dependencies and the migration CLI, so use
your configured local environment or a build/pre-deploy environment with the CLI.
Rebuild the frontend after changing `VITE_*` settings; those values are embedded
at build time. For GIS popups, do not set a restrictive
`Cross-Origin-Opener-Policy: same-origin` header; if setting COOP, use
`same-origin-allow-popups`.

### Verification and maintenance

`npm test` runs HTTP auth tests with mocked Google/database services. `npm run
build` typechecks the backend; the frontend has its own `npm run build`. Tests
cover login/logout, session restoration/expiry, nonce validation, CSRF, CORS,
invalid tokens, conflict responses, cookie flags and input limits. They do not
replace a real Google browser sign-in after the Console settings and database
migration are applied.

Expired sessions cannot authenticate. Expired sessions are removed when accessed;
periodically delete expired rows in a maintenance job to keep storage bounded.
Account linking, user onboarding, and authenticated bidding are separate follow-up
features; Google sign-in does not implement these automatically.
