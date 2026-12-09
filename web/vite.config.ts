import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, /api calls go to the Python server (api/server.py). In production the Python server serves dist/.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
});
