import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const proxyTarget = process.env.VITE_PROXY_TARGET || "http://localhost:3333";

export default defineConfig({
  base: "/admin/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Em container, o Express esta no servico "app" do compose; rodando
      // "npm run dev" na maquina, os dois processos dividem o localhost.
      "/api": proxyTarget,
      "/socket.io": {
        target: proxyTarget,
        ws: true
      }
    }
  }
});
