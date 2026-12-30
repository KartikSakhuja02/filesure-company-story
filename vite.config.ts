import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Several test files each drive a browser with five pages open. More at once slows the rest past their time limits.
  test: { maxWorkers: 3 },
})
