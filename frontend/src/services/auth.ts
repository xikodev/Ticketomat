import { readonly, ref } from "vue";

export interface AuthUser {
    id: number;
    email: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
    avatarUrl: string | null;
}
const currentUser = ref<AuthUser | null>(null);
export const user = readonly(currentUser);
const baseUrl = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(`${baseUrl}/auth/${path}`, {
        method,
        credentials: "include",
        headers: method === "POST" ? { "Content-Type": "application/json", "X-Ticketomat-CSRF": "1" } : {},
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(20_000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to sign in. Please try again.");
    return data as T;
}
export async function restoreSession() {
    currentUser.value = (await request<{ user: AuthUser | null }>("me")).user;
}
export async function getNonce() {
    return (await request<{ nonce: string }>("nonce")).nonce;
}
export async function signIn(credential: string) {
    await request<{ user: AuthUser }>("google", "POST", { credential });
    // Confirm the browser accepted the cookie before showing a signed-in state.
    await restoreSession();
    if (!currentUser.value) throw new Error("Your browser did not retain the sign-in cookie. Allow cookies for this site and try again.");
}
export async function signOut() {
    await request("logout", "POST", {});
    currentUser.value = null;
}
