import { createHash } from "node:crypto";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import { db } from "../prisma/db.js";
import { config } from "../config.js";
import { AuthError, type AuthServices, type GoogleIdentity } from "../auth/types.js";

const google = new OAuth2Client();
const userFields = ["id", "email", "username", "firstName", "lastName", "avatarUrl"] as const;
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Called only after Google's library has verified signature, aud, iss and exp.
export function identityFromPayload(payload: TokenPayload | undefined, nonce: string): GoogleIdentity {
    if (!payload?.sub || !payload.email || payload.email_verified !== true ||
        (payload as TokenPayload & { nonce?: string }).nonce !== nonce) {
        throw new AuthError(401, "Google sign-in could not be verified. Please try again.");
    }
    return {
        sub: payload.sub,
        email: payload.email.trim().toLowerCase(),
        firstName: payload.given_name ?? null,
        lastName: payload.family_name ?? null,
        avatarUrl: payload.picture ?? null,
    };
}

async function findGoogleUser(sub: string) {
    const account = await db.orm.public.Account.where({ provider: "google", providerAccountId: sub }).first();
    return account ? db.orm.public.User.where({ id: account.userId }).select(...userFields).first() : null;
}

export const authServices: AuthServices = {
    async verifyGoogle(credential, nonce) {
        if (!config.googleClientId) throw new AuthError(503, "Google sign-in is not configured.");
        try {
            const ticket = await google.verifyIdToken({ idToken: credential, audience: config.googleClientId });
            return identityFromPayload(ticket.getPayload(), nonce);
        } catch (error) {
            if (error instanceof AuthError) throw error;
            throw new AuthError(401, "Google sign-in could not be verified. Please try again.");
        }
    },
    async signIn(identity) {
        const existing = await findGoogleUser(identity.sub);
        if (existing) return existing;
        try {
            return await db.transaction(async (tx) => {
                // Never attach a new Google identity to an existing user by email.
                const emailOwner = await tx.orm.public.User
                    .where((u) => u.email.ilike(identity.email.replace(/[\\%_]/g, "\\$&")))
                    .first();
                if (emailOwner) throw new AuthError(409, "An account with this email already exists. Account linking is required.");
                const user = await tx.orm.public.User.select(...userFields).create({
                    email: identity.email,
                    emailVerified: true,
                    firstName: identity.firstName,
                    lastName: identity.lastName,
                    avatarUrl: identity.avatarUrl,
                });
                await tx.orm.public.Account.create({
                    userId: user.id, provider: "google", providerAccountId: identity.sub,
                });
                return user;
            });
        } catch (error) {
            // A concurrent first login can win either unique constraint. Its
            // transaction is complete before ours fails; only reuse the same sub.
            const winner = await findGoogleUser(identity.sub);
            if (winner) return winner;
            if (error instanceof AuthError) throw error;
            const owner = await db.orm.public.User.where({ email: identity.email }).first();
            if (owner) throw new AuthError(409, "An account with this email already exists. Account linking is required.");
            throw error;
        }
    },
    async createSession(userId, token, expiresAt) {
        await db.orm.public.Session.create({ userId, tokenHash: hashToken(token), expiresAt });
    },
    async getSession(token) {
        const session = await db.orm.public.Session.where({ tokenHash: hashToken(token) }).first();
        if (!session) return null;
        if (session.expiresAt.getTime() <= Date.now()) {
            await this.deleteSession(token);
            return null;
        }
        return db.orm.public.User.where({ id: session.userId }).select(...userFields).first();
    },
    async deleteSession(token) {
        await db.orm.public.Session.where({ tokenHash: hashToken(token) }).delete();
    },
};
