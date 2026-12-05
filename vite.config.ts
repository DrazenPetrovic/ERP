import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Portovi ERP-a: frontend 5180, backend 3020 (ne preklapaju se sa ostalim projektima)
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ["lucide-react"],
  },
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://localhost:3020",
        changeOrigin: true,
      },
    },
  },
});
