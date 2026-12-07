import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  // Lieber den Build abbrechen als eine leere Seite ausliefern.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    if (command === 'build' && !env[name]) throw new Error(`Build-Variable ${name} fehlt`)
  }
  return { plugins: [react()] }
})
