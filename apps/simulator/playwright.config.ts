import { defineConfig } from '@playwright/test'

const port = 4173

/** Plays the built page in the Chrome that is already on the machine: CI runners have one, so nothing is downloaded. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: '100%',
  forbidOnly: !!process.env.CI,
  globalTimeout: 120_000,
  timeout: 100_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    // Runners have no graphics card. Drawing in software everywhere gives the same picture here and there.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'wide', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', grep: /@phone/, use: { viewport: { width: 390, height: 844 } } },
  ],
  // CI plays the build it is about to publish. Elsewhere the page is built first, so the tests never play an old one.
  webServer: { command: `${process.env.CI ? '' : 'vite build && '}vite preview --port ${port} --strictPort`, port },
})
