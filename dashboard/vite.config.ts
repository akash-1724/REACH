import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const loopback = (host: unknown) => ["localhost", "127.0.0.1", "::1", "[::1]"].includes(String(host))
const backend = new URL(process.env.REACH_API_TARGET ?? "http://127.0.0.1:8000")
if (!loopback(backend.hostname) || backend.protocol !== "http:" || backend.href !== `${backend.origin}/`) {
  throw new Error("REACH_API_TARGET must be a loopback HTTP origin.")
}

const localServer = {
  host: "127.0.0.1",
  strictPort: true,
  cors: false,
  proxy: { "/api/v1": { target: backend.origin } },
}

export default defineConfig({
  plugins: [
    {
      name: "reach-loopback-only",
      configResolved(config) {
        if (!loopback(config.server.host) || !loopback(config.preview.host)) {
          throw new Error("The REACH functional milestone is loopback-only.")
        }
      },
    },
    react(),
    tailwindcss(),
  ],
  server: localServer,
  preview: localServer,
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
