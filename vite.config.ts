import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const sound = 'tests/browser/recording.test.ts'
const timed = ['tests/browser/film.test.ts', 'tests/browser/narration.test.ts']

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Several test files each drive a browser with five pages open. More at once slows the rest past their time limits.
  // Rendering whole pages beside them can take more than the usual five seconds.
  test: {
    maxWorkers: 3,
    testTimeout: 20_000,
    // The story and its sound play in real time. On a computer busy with the other files they run late, so each has a turn of its own.
    projects: [
      { extends: true, test: { name: 'main', include: ['tests/**/*.test.ts'], exclude: [sound, ...timed], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'timed', include: timed, sequence: { groupOrder: 1 } } },
      { extends: true, test: { name: 'sound', include: [sound], maxConcurrency: 2, sequence: { groupOrder: 2 } } },
    ],
  },
})
