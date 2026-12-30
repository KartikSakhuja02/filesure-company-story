import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const sound = 'tests/browser/recording.test.ts'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Several test files each drive a browser with five pages open. More at once slows the rest past their time limits.
  // Rendering whole pages beside them can take more than the usual five seconds.
  test: {
    maxWorkers: 3,
    testTimeout: 20_000,
    // Sound plays in real time. On a computer busy with the other files it starts too late, so it has a turn of its own.
    projects: [
      { extends: true, test: { name: 'main', include: ['tests/**/*.test.ts'], exclude: [sound], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'sound', include: [sound], maxConcurrency: 2, sequence: { groupOrder: 1 } } },
    ],
  },
})
