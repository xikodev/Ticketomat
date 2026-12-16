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

All five models belong in one contract while the schema is small. Import the
existing `db` from `src/prisma/db.ts` in backend services; the frontend must never
connect directly to PostgreSQL. When authentication is implemented, put its HTTP
endpoint in `src/routes/auth.ts` and Google verification/account lookup logic in
`src/services/auth.ts`. Those auth files are a proposed next step, not implemented
by the schema change.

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
Application sessions are a separate choice: signed-cookie/JWT sessions can avoid
a session table; revocable opaque sessions need a `Session` model storing a token
hash, user reference, and expiry. Choose this when implementing auth. This is a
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
