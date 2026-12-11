import { defineConfig, devices } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const scratch = resolve(root, '.test')
mkdirSync(scratch, { recursive: true })
const apiPort = process.env.FINPILOT_TEST_API_PORT ?? '18080'
const webPort = process.env.FINPILOT_TEST_WEB_PORT ?? '15173'
const url = `http://127.0.0.1:${webPort}`

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 90000,
  use: { ...devices['Desktop Chrome'], channel: 'chrome', baseURL: url, trace: 'retain-on-failure' },
  webServer: [
    { command: `.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port ${apiPort}`,
      cwd: root, url: `http://127.0.0.1:${apiPort}/api/health`, env: {
        FINPILOT_DB: resolve(scratch, `browser-${process.pid}.sqlite3`),
        FINPILOT_WEB_PORT: webPort, FINPILOT_PORT: apiPort, FINPILOT_ALLOW_RESET: '1', LLM_API_KEY: '',
      } },
    { command: `npm run dev -- --port ${webPort} --strictPort`, cwd: import.meta.dirname, url, env: { FINPILOT_PORT: apiPort } },
  ],
})
