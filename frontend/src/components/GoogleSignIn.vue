<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from "vue";
import { getNonce, restoreSession, signIn, signOut, user } from "../services/auth";

type GoogleApi = {
    accounts: { id: {
        initialize(options: { client_id: string; nonce: string; callback: (result: { credential: string }) => void }): void;
        renderButton(element: HTMLElement, options: { theme: string; size: string }): void;
        disableAutoSelect(): void;
    } };
};
declare global { interface Window { google?: GoogleApi } }
const button = ref<HTMLElement | null>(null);
const busy = ref(true);
const error = ref("");
let active = true;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => { active = false; clearTimeout(refreshTimer); });

async function loadGoogle() {
    if (window.google) return;
    await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        const timeout = setTimeout(() => { script.remove(); reject(new Error("Google sign-in took too long to load. Please retry.")); }, 15_000);
        script.onload = () => { clearTimeout(timeout); resolve(); };
        script.onerror = () => { clearTimeout(timeout); script.remove(); reject(new Error("Could not load Google sign-in. Please retry.")); };
        document.head.appendChild(script);
    });
}
function showError(cause: unknown) {
    error.value = cause instanceof Error ? cause.message : "Unable to sign in. Please try again.";
}
async function renderButton() {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) throw new Error("Google sign-in is not configured yet.");
    const nonce = await getNonce();
    await loadGoogle();
    await nextTick();
    if (!active || !button.value || !window.google) return;
    window.google.accounts.id.initialize({ client_id: clientId, nonce, callback: (result) => { void login(result.credential); } });
    button.value.replaceChildren();
    window.google.accounts.id.renderButton(button.value, { theme: "outline", size: "large" });
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { if (!user.value && !busy.value) void start(); }, 240_000);
}
async function start() {
    if (!active) return;
    busy.value = true; error.value = "";
    try {
        await restoreSession();
        if (!user.value) await renderButton();
    } catch (cause) { showError(cause); }
    finally { busy.value = false; }
}
async function login(credential: string) {
    if (busy.value) return;
    busy.value = true; error.value = "";
    clearTimeout(refreshTimer);
    try { await signIn(credential); }
    catch (cause) { showError(cause); }
    finally { busy.value = false; }
}
async function logout() {
    busy.value = true; error.value = "";
    try {
        await signOut();
        window.google?.accounts.id.disableAutoSelect();
        await renderButton();
    } catch (cause) { showError(cause); }
    finally { busy.value = false; }
}
onMounted(start);
</script>

<template>
    <div class="google-auth" :aria-busy="busy">
        <template v-if="user">
            <span>Hi, {{ user.firstName || user.username || user.email }}</span>
            <button type="button" :disabled="busy" @click="logout">Sign out</button>
        </template>
        <div v-show="!user && !error" ref="button" :class="{ 'auth-busy': busy }"></div>
        <span v-if="busy" role="status">Please wait…</span>
        <div v-if="error" class="auth-error">
            <p role="alert">{{ error }}</p>
            <button v-if="!user" type="button" :disabled="busy" @click="start">Retry sign-in</button>
        </div>
    </div>
</template>

<style scoped>
.google-auth { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .6rem; font-size: .85rem; }
.google-auth button { cursor: pointer; border: 1px solid currentColor; border-radius: .4rem; padding: .5rem .8rem; font: inherit; background: transparent; color: inherit; }
.google-auth button:disabled { cursor: wait; opacity: .6; }
.auth-error { max-width: 22rem; color: #b42318; text-align: left; }
.auth-busy { pointer-events: none; opacity: .5; }
</style>
