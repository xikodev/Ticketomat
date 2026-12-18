export class AuthError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

export interface AuthUser {
    id: number;
    email: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
    avatarUrl: string | null;
}

export interface GoogleIdentity {
    sub: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    avatarUrl: string | null;
}

export interface AuthServices {
    verifyGoogle(credential: string, nonce: string): Promise<GoogleIdentity>;
    signIn(identity: GoogleIdentity): Promise<AuthUser>;
    createSession(userId: number, token: string, expiresAt: Date): Promise<void>;
    getSession(token: string): Promise<AuthUser | null>;
    deleteSession(token: string): Promise<void>;
}
