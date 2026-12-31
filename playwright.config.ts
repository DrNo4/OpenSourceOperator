import { statSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from '@playwright/test'

function resolvePort(): { port: number; isolated: boolean } {
  const envPort = Number(process.env.PLAYWRIGHT_PORT)
  if (Number.isInteger(envPort) && envPort >= 1024 && envPort <= 65535) {
    return { port: envPort, isolated: true }
  }
  // Git worktrees have a `.git` file instead of a `.git` directory; derive a deterministic
  // per-worktree port so parallel worktree test runs never connect to a sibling branch's server.
  let isWorktree = false
  try {
    isWorktree = statSync(path.join(process.cwd(), '.git')).isFile()
  } catch {
    isWorktree = false
  }
  if (!isWorktree) return { port: 5179, isolated: false }
  const cwd = process.cwd()
  let hash = 2166136261
  for (let i = 0; i < cwd.length; i++) {
    hash = Math.imul(hash ^ cwd.charCodeAt(i), 16777619)
  }
  return { port: 5200 + ((hash >>> 0) % 600), isolated: true }
}

const { port, isolated } = resolvePort()
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'tests',
  timeout: 90000,
  use: {
    baseURL,
    viewport: { width: 1366, height: 768 },
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
    },
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI && !isolated,
  },
})
