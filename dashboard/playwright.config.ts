import { fileURLToPath } from "node:url"
import { defineConfig, devices } from "@playwright/test"

const python = process.env.REACH_E2E_PYTHON
const api = process.env.REACH_API_TARGET
const port = process.env.REACH_E2E_WEB_PORT
if (!python || !api || !port || !/^\d+$/.test(port) ||
    !process.env.REACH_E2E_VOLUNTEER_PASSWORD || !process.env.REACH_E2E_ADMIN_PASSWORD) {
  throw new Error("Run the browser suite with backend/tests/run_browser.py through run_postgres.py.")
}
const origin = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: { baseURL: origin },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `"${python}" -m reach_api`,
      cwd: fileURLToPath(new URL("../backend/", import.meta.url)),
      url: `${api}/api/v1/health/ready`,
      reuseExistingServer: false,
    },
    {
      command: `node node_modules/vite/bin/vite.js --port ${port}`,
      url: origin,
      reuseExistingServer: false,
    },
  ],
})
