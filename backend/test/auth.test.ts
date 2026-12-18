import { strict as assert } from "node:assert";
import { test, type TestContext } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createAuthHandler } from "../src/routes/auth.js";
import { AuthError, type AuthServices } from "../src/auth/types.js";
import { hashToken, identityFromPayload } from "../src/services/auth.service.js";

const origin = "http://localhost:5173";
const user = { id: 1, email: "test@example.com", username: null, firstName: "Test", lastName: null, avatarUrl: null };
const identity = { sub: "google-id", email: user.email, firstName: user.firstName, lastName: null, avatarUrl: null };

async function fixture(t: TestContext, overrides: Partial<AuthServices> = {}, secure = false) {
    const sessions = new Map<string, Date>();
    const services: AuthServices = {
        async verifyGoogle(credential, nonce) {
            assert.equal(credential, "valid-token"); assert.match(nonce, /^[\w-]{43}$/);
            return identity;
        },
        async signIn() { return user; },
        async createSession(_id, token, expiry) { sessions.set(token, expiry); },
        async getSession(token) { return (sessions.get(token)?.getTime() ?? 0) > Date.now() ? user : null; },
        async deleteSession(token) { sessions.delete(token); },
        ...overrides,
    };
    const handler = createAuthHandler(services, { origins: [origin], googleClientId: "client", secureCookies: secure, sameSite: secure ? "none" : "lax" });
    const server = createServer((req, res) => { void handler(req, res); });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing server address");
    const base = `http://127.0.0.1:${address.port}`;
    const request = (path: string, init?: RequestInit) => fetch(`${base}/auth/${path}`, init);
    async function login() {
        const nonce = await request("nonce", { headers: { Origin: origin } });
        const cookie = nonce.headers.getSetCookie()[0]!.split(";")[0]!;
        return request("google", { method: "POST", headers: {
            Origin: origin, "X-Ticketomat-CSRF": "1", "Content-Type": "application/json", Cookie: cookie,
        }, body: JSON.stringify({ credential: "valid-token" }) });
    }
    return { request, login, sessions };
}

test("login creates a cookie session, me restores it, logout revokes it", async t => {
    const { request, login, sessions } = await fixture(t);
    assert.deepEqual(await (await request("me")).json(), { user: null });
    const response = await login();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { user });
    const header = response.headers.getSetCookie()[0]!;
    assert.match(header, /HttpOnly/); assert.match(header, /SameSite=lax/);
    assert.equal(sessions.size, 1);
    const cookie = header.split(";")[0]!;
    assert.deepEqual(await (await request("me", { headers: { Cookie: cookie } })).json(), { user });
    const logout = await request("logout", { method: "POST", headers: { Origin: origin, "X-Ticketomat-CSRF": "1", Cookie: cookie } });
    assert.equal(logout.status, 200); assert.equal(sessions.size, 0);
    assert.deepEqual(await (await request("me", { headers: { Cookie: cookie } })).json(), { user: null });
});

test("rejects untrusted origins, missing origin and missing CSRF header before verification", async t => {
    const { request } = await fixture(t, { async verifyGoogle() { assert.fail("must not verify"); } });
    for (const headers of [{ Origin: "https://evil.example", "X-Ticketomat-CSRF": "1" }, { "X-Ticketomat-CSRF": "1" }, { Origin: origin }]) {
        const response = await request("google", { method: "POST", headers });
        assert.equal(response.status, 403);
        assert.equal(response.headers.get("Access-Control-Allow-Origin") === "https://evil.example", false);
    }
});

test("preflight allows only configured origin and custom headers", async t => {
    const { request } = await fixture(t);
    const response = await request("google", { method: "OPTIONS", headers: { Origin: origin } });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal(response.headers.get("Access-Control-Allow-Credentials"), "true");
    assert.equal(response.headers.get("Vary"), "Origin");
});

test("invalid tokens and account-linking conflicts never create sessions", async t => {
    for (const status of [401, 409]) {
        const { login, sessions } = await fixture(t, status === 401 ? {
            async verifyGoogle() { throw new AuthError(401, "Invalid Google token"); },
        } : { async signIn() { throw new AuthError(409, "Account linking required"); } });
        const response = await login();
        assert.equal(response.status, status); assert.equal(sessions.size, 0);
        assert.equal(response.headers.getSetCookie().length, 0);
    }
});

test("production cookies are host-only, Secure and HttpOnly", async t => {
    const { login } = await fixture(t, {}, true);
    const response = await login();
    const header = response.headers.getSetCookie()[0]!;
    assert.match(header, /^__Host-ticketomat_session=/);
    assert.match(header, /; Secure/); assert.match(header, /; HttpOnly/);
    assert.match(header, /SameSite=none/); assert.doesNotMatch(header, /Domain=/);
});

test("expired sessions are not authenticated", async t => {
    const { request, login, sessions } = await fixture(t);
    const response = await login();
    const cookie = response.headers.getSetCookie()[0]!.split(";")[0]!;
    for (const token of sessions.keys()) sessions.set(token, new Date(0));
    const me = await request("me", { headers: { Cookie: cookie } });
    assert.deepEqual(await me.json(), { user: null });
    assert.match(me.headers.getSetCookie()[0]!, /Max-Age=0/);
});

test("requires nonce and a bounded JSON credential body", async t => {
    const { request } = await fixture(t);
    const headers = { Origin: origin, "X-Ticketomat-CSRF": "1", "Content-Type": "application/json" };
    assert.equal((await request("google", { method: "POST", headers, body: "{}" })).status, 401);
    const nonce = await request("nonce");
    const Cookie = nonce.headers.getSetCookie()[0]!.split(";")[0]!;
    assert.equal((await request("google", { method: "POST", headers: { ...headers, Cookie }, body: "{" })).status, 400);
    assert.equal((await request("google", { method: "POST", headers: { ...headers, Cookie }, body: JSON.stringify({ credential: "x".repeat(17_000) }) })).status, 413);
    assert.equal((await request("google", { method: "POST", headers: { ...headers, Cookie, "Content-Type": "text/plain" }, body: "{}" })).status, 415);
});

test("Google payload requires verified email and matching nonce", () => {
    const payload = { iss: "https://accounts.google.com", aud: "client", iat: 1, exp: 9999999999, sub: "id", email: "USER@example.com", email_verified: true, nonce: "nonce" };
    assert.equal(identityFromPayload(payload, "nonce").email, "user@example.com");
    assert.throws(() => identityFromPayload(payload, "other"), AuthError);
    assert.throws(() => identityFromPayload({ ...payload, email_verified: false }, "nonce"), AuthError);
    assert.throws(() => identityFromPayload(undefined, "nonce"), AuthError);
    assert.equal(hashToken("secret").length, 64);
    assert.notEqual(hashToken("secret"), "secret");
});

test("re-authentication rotates and revokes the old session", async t => {
    const { request, login, sessions } = await fixture(t);
    const first = await login();
    const oldCookie = first.headers.getSetCookie()[0]!.split(";")[0]!;
    const nonce = await request("nonce");
    const nonceCookie = nonce.headers.getSetCookie()[0]!.split(";")[0]!;
    const next = await request("google", {
        method: "POST",
        headers: { Origin: origin, "X-Ticketomat-CSRF": "1", "Content-Type": "application/json", Cookie: `${oldCookie}; ${nonceCookie}` },
        body: JSON.stringify({ credential: "valid-token" }),
    });
    assert.equal(next.status, 200);
    assert.notEqual(next.headers.getSetCookie()[0]!.split(";")[0], oldCookie);
    assert.equal(sessions.size, 1);
    assert.deepEqual(await (await request("me", { headers: { Cookie: oldCookie } })).json(), { user: null });
});
