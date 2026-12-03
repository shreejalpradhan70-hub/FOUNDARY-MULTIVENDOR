import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
const DEFAULT_API_URL = 'https://foundry-zycd.onrender.com/api'

export default defineConfig(({ mode }) => {
  const env = loadEnv(
    mode,
    fileURLToPath(new URL('.', import.meta.url)),
    'VITE_'
  )
  const apiOrigin = new URL(env.VITE_API_URL || DEFAULT_API_URL).origin

  return {
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [
      tailwindcss(),
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      {
        name: 'api-origin-content-security-policy',
        transformIndexHtml(html) {
          return html.replace('%API_ORIGIN%', apiOrigin)
        },
      },
    ],
  }
})
