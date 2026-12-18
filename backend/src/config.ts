import "dotenv/config";

const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
}
const production = process.env.NODE_ENV === "production";
const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";
const origins = (process.env.ALLOWED_ORIGINS ?? frontendUrl).split(",").map((value) => {
    const origin = value.trim();
    if (new URL(origin).origin !== origin) throw new Error("ALLOWED_ORIGINS must contain exact origins without paths");
    return origin;
});
const sameSite = process.env.COOKIE_SAME_SITE ?? "lax";
if (sameSite !== "lax" && sameSite !== "none") throw new Error("COOKIE_SAME_SITE must be lax or none");
const secureCookies = production || process.env.COOKIE_SECURE === "true";
if (sameSite === "none" && !secureCookies) throw new Error("SameSite=None requires COOKIE_SECURE=true");

export const config = {
    host: process.env.HOST ?? "0.0.0.0",
    port,
    googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
    origins,
    secureCookies,
    sameSite,
};
