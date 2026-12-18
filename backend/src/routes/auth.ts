import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AuthError, type AuthServices } from "../auth/types.js";

export interface AuthOptions {
    origins: string[];
    secureCookies: boolean;
    sameSite: string;
    googleClientId: string;
}
const lifetime = 60 * 60 * 24 * 7;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function readCookie(request: IncomingMessage, name: string) {
    return request.headers.cookie?.split(";").map((part) => part.trim())
        .find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function readCredential(request: IncomingMessage): Promise<string> {
    if (request.headers["content-type"]?.split(";")[0]?.trim() !== "application/json") {
        throw new AuthError(415, "Content-Type must be application/json");
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
        size += Buffer.byteLength(chunk);
        if (size > 16_384) throw new AuthError(413, "Request body too large");
        chunks.push(Buffer.from(chunk));
    }
    let body: unknown;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { throw new AuthError(400, "Invalid JSON"); }
    const credential = body && typeof body === "object" && "credential" in body ? body.credential : undefined;
    if (typeof credential !== "string" || !credential || credential.length > 12_000) {
        throw new AuthError(400, "A Google credential is required");
    }
    return credential;
}

export function createAuthHandler(services: AuthServices, options: AuthOptions) {
    const prefix = options.secureCookies ? "__Host-" : "";
    const sessionName = `${prefix}ticketomat_session`;
    const nonceName = `${prefix}ticketomat_nonce`;
    const cookie = (name: string, value: string, seconds: number) =>
        `${name}=${value}; Path=/; HttpOnly; SameSite=${options.sameSite}; Max-Age=${seconds}${options.secureCookies ? "; Secure" : ""}`;
    // Bounded per-process abuse protection; never trust arbitrary forwarded IPs.
    const attempts = new Map<string, { count: number; until: number }>();
    function rateLimit(request: IncomingMessage) {
        const now = Date.now();
        for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
        const key = request.socket.remoteAddress ?? "unknown";
        const current = attempts.get(key) ?? { count: 0, until: now + 60_000 };
        if (current.count >= 30 || (!attempts.has(key) && attempts.size >= 10_000)) {
            throw new AuthError(429, "Too many sign-in attempts. Try again in a minute.");
        }
        current.count++;
        attempts.set(key, current);
    }
    return async (request: IncomingMessage, response: ServerResponse) => {
        const send = (status: number, data: unknown) => {
            response.writeHead(status, { "Content-Type": "application/json" });
            response.end(JSON.stringify(data));
        };
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Vary", "Origin");
        response.setHeader("X-Content-Type-Options", "nosniff");
        try {
            const path = request.url?.split("?")[0];
            const methods: Record<string, string> = {
                "/auth/nonce": "GET", "/auth/google": "POST", "/auth/me": "GET", "/auth/logout": "POST",
            };
            const method = methods[path ?? ""];
            if (!method) return send(404, { error: "Not found" });
            const origin = request.headers.origin;
            if (origin && !options.origins.includes(origin)) throw new AuthError(403, "Origin not allowed");
            if (origin) {
                response.setHeader("Access-Control-Allow-Origin", origin);
                response.setHeader("Access-Control-Allow-Credentials", "true");
            }
            if (request.method === "OPTIONS") {
                if (!origin) throw new AuthError(403, "Origin required");
                response.setHeader("Access-Control-Allow-Methods", method);
                response.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Ticketomat-CSRF");
                response.writeHead(204); response.end(); return;
            }
            if (request.method !== method) {
                response.setHeader("Allow", method);
                return send(405, { error: "Method not allowed" });
            }
            // Exact Origin + a non-simple custom header protect cookie-authenticated mutations.
            if (method === "POST" && (!origin || request.headers["x-ticketomat-csrf"] !== "1")) {
                throw new AuthError(403, "Invalid request origin or CSRF header");
            }
            const currentToken = readCookie(request, sessionName);
            if (path === "/auth/nonce") {
                if (!options.googleClientId) throw new AuthError(503, "Google sign-in is not configured.");
                rateLimit(request);
                const nonce = randomBytes(32).toString("base64url");
                response.setHeader("Set-Cookie", cookie(nonceName, nonce, 300));
                return send(200, { nonce });
            }
            if (path === "/auth/google") {
                rateLimit(request);
                const nonce = readCookie(request, nonceName);
                if (!nonce || !tokenPattern.test(nonce)) throw new AuthError(401, "Sign-in expired. Please try again.");
                const credential = await readCredential(request);
                const identity = await services.verifyGoogle(credential, nonce);
                const user = await services.signIn(identity);
                const token = randomBytes(32).toString("base64url");
                await services.createSession(user.id, token, new Date(Date.now() + lifetime * 1000));
                if (currentToken && tokenPattern.test(currentToken)) await services.deleteSession(currentToken);
                response.setHeader("Set-Cookie", [cookie(sessionName, token, lifetime), cookie(nonceName, "", 0)]);
                return send(200, { user });
            }
            if (path === "/auth/me") {
                const user = currentToken && tokenPattern.test(currentToken) ? await services.getSession(currentToken) : null;
                if (!user) response.setHeader("Set-Cookie", cookie(sessionName, "", 0));
                return send(200, { user });
            }
            if (currentToken && tokenPattern.test(currentToken)) await services.deleteSession(currentToken);
            response.setHeader("Set-Cookie", [cookie(sessionName, "", 0), cookie(nonceName, "", 0)]);
            return send(200, { user: null });
        } catch (error) {
            if (error instanceof AuthError) {
                if (error.status === 429) response.setHeader("Retry-After", "60");
                return send(error.status, { error: error.message });
            }
            // Do not log request bodies, tokens, credentials or database URLs.
            console.error("Authentication operation failed");
            return send(500, { error: "Sign-in is temporarily unavailable. Please try again." });
        }
    };
}
