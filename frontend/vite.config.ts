import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const backendUrl =
        process.env["BACKEND_URL"] || env["BACKEND_URL"] || "http://localhost:3000";

    return {
        plugins: [vue(), tailwindcss()],
        server: {
            allowedHosts: ["ticketomat.onrender.com"],
            proxy: {
                "/api": {
                    target: backendUrl,
                    changeOrigin: true,
                    rewrite: (path) => path.replace(/^\/api/, ""),
                },
            },
        },
    };
});
