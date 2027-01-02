import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const loopback = (host: unknown) => ["localhost", "127.0.0.1", "::1", "[::1]"].includes(String(host))
const backend = new URL(process.env.REACH_API_TARGET ?? "http://127.0.0.1:8000")
const container = process.env.REACH_CONTAINER_WEB === "1"
const trusted = container ? backend.href === "http://api:8000/" : loopback(backend.hostname)
if (!trusted || backend.protocol !== "http:" || backend.href !== `${backend.origin}/`) {
  throw new Error("REACH_API_TARGET must be a loopback HTTP origin.")
}

const localServer = {
  host: container ? "0.0.0.0" : "127.0.0.1",
  watch: { usePolling: container && process.env.VITE_POLL === "true", interval: 600 },
  strictPort: true,
  cors: false,
  proxy: { "/api/v1": { target: backend.origin } },
}

export default defineConfig({
  plugins: [
    {
      name: "reach-loopback-only",
      configResolved(config) {
        if (!(container ? config.server.host === "0.0.0.0" : loopback(config.server.host)) || !loopback(config.preview.host)) {
          throw new Error("The REACH functional milestone is loopback-only.")
        }
      },
    },
    react(),
    tailwindcss(),
  ],
  server: localServer,
  preview: { ...localServer, host: "127.0.0.1" },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
