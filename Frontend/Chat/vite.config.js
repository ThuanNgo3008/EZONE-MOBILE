import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => ({
  plugins: [react()],
  server: {
    port: 3000,
    host: "localhost",
    strictPort: true,
    ...(command === "serve" &&
    loadEnv(mode, process.cwd(), "").VITE_ADMIN_LOCAL_DEMO === "true"
      ? {
          proxy: {
            "/admin-api": {
              target: "http://127.0.0.1:5044",
              rewrite: (p) => p.replace(/^\/admin-api/, "/api"),
            },
            "/admin-auth": {
              target: "http://127.0.0.1:9099",
              rewrite: (p) => p.replace(/^\/admin-auth/, ""),
            },
          },
        }
      : {}),
  },
  build: { emptyOutDir: true, rollupOptions: { input: "admin.html" } },
}));
