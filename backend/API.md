# Backend API

Default local base URL: `http://localhost:3000`.

## GET /health

Returns HTTP `200` with `Content-Type: application/json`:

```json
{ "status": "ok" }
```

This checks that the HTTP server responds; it does not check external services.
No authentication or request body is required. Responses are not cached.

```bash
curl http://localhost:3000/health
```

Other methods on `/health` return `405` with `Allow: GET`.
Unknown paths return `404`. Both errors use JSON with an `error` message.

## Authentication

Google Identity Services popup sign-in uses these endpoints (no redirect callback):

| Endpoint | Method | Result |
| --- | --- | --- |
| `/auth/nonce` | GET | `{ nonce }`; sets a five-minute HttpOnly nonce cookie |
| `/auth/google` | POST | Verifies `{ credential }`, creates/looks up an account, sets a seven-day session cookie, returns `{ user }` |
| `/auth/me` | GET | `{ user }` or `{ user: null }` when signed out/expired |
| `/auth/logout` | POST | Revokes the current session, expires cookies, returns `{ user: null }` |

Send cookies with `credentials: "include"`. POST requests must have an exact
allowed `Origin` and `X-Ticketomat-CSRF: 1`; Google login additionally requires
`Content-Type: application/json`. The nonce returned by `/auth/nonce` must be
passed to Google's `initialize` call so it is included in the signed ID token.
The server verifies the token's signature, audience, issuer, expiry, nonce and
verified email. The body limit is 16 KiB.

The returned user contains only `id`, `email`, `username`, `firstName`, `lastName`
and `avatarUrl`. Provider tokens and session tokens are not returned in JSON.
Only a SHA-256 hash of the random session token is stored in the database.
An existing email with a different Google identity returns `409`; automatic
email-based account linking is deliberately disabled.

Errors use `{ error: string }`: `400` malformed input, `401` invalid/expired
sign-in, `403` origin/CSRF failure, `409` account linking required, `413` body too
large, `415` wrong content type, `429` rate limit, `503` Google client ID missing,
and `500` unavailable authentication storage. All auth responses disable caching.
The process-local login/nonce limiter allows 30 requests per minute per direct
peer IP. Behind shared proxies that is a coarse limit; configure a trusted edge
rate limiter before scaling across instances. Forwarded IP headers are not trusted.

Future protected API routes must look up the session on the server and reject
missing/expired sessions before performing any privileged operation. A frontend
signed-in state is not authorization.
