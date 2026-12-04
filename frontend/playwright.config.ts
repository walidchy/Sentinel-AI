import { defineConfig } from "@playwright/test"
import { fileURLToPath } from "node:url"
import path from "node:path"

const frontend = path.dirname(fileURLToPath(import.meta.url))
const python = path.resolve(frontend, process.platform === "win32"
  ? "../.venv/Scripts/python.exe" : "../.venv/bin/python")

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:7892",
    channel: "chrome",
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `"${python}" e2e/serve_fixture.py`,
      cwd: frontend,
      url: "http://127.0.0.1:7891/api/v1/health",
      timeout: 150_000,
      reuseExistingServer: false,
    },
    {
      command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 7892 --strictPort",
      cwd: frontend,
      env: { BACKEND_PORT: "7891" },
      url: "http://127.0.0.1:7892",
      timeout: 45_000,
      reuseExistingServer: false,
    },
  ],
})
