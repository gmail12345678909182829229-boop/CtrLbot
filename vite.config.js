import { existsSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { RELEASES } from './src/changelog.ts'

// Without the installer (npm run app), the site simply does not offer the Windows app.
// Made for the inside of the Windows app: see desktop/build.mjs.
const INSIDE = !!process.env.CTRLBOT_APP
const PC_OUT = !INSIDE && existsSync(new URL('./installateur/CtrLbot-Setup.exe', import.meta.url))

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  'media-src https: blob:',
  "connect-src 'self' wss://*.discord.gg wss://*.discord.media wss://*.discord.media:*",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  define: { __PC_OUT__: JSON.stringify(PC_OUT || INSIDE) },
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    {
      // Open pages read this file to learn that a new version is online.
      name: 'version',
      apply: 'build',
      generateBundle() {
        const pc = (name) => readFileSync(new URL('./installateur/' + name, import.meta.url))
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ ...RELEASES[0], ...(PC_OUT && { pc: JSON.parse(pc('version.json').toString()).pc }) }) })
        if (PC_OUT) this.emitFile({ type: 'asset', fileName: 'CtrLbot-Setup.exe', source: pc('CtrLbot-Setup.exe') })
      }
    },
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }
      ]
    }
  ]
})
