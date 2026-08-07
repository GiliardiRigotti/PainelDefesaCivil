import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/admin/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3333",
      // Fotos das ocorrencias sao servidas pelo express (express.static) na API.
      "/uploads": "http://localhost:3333",
      "/socket.io": {
        target: "http://localhost:3333",
        ws: true
      }
    }
  }
});
