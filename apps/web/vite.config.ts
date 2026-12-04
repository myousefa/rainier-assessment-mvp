import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // The page calls the API on its own origin, so development needs no CORS setup.
    proxy: { "/api": "http://localhost:3001" },
  },
});
