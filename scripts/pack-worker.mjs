// Cloudflare Pages runs _worker.js; other hosts ignore it.
import { readFileSync, writeFileSync } from 'node:fs'

writeFileSync(
  'dist/_worker.js',
  readFileSync('server/relay.mjs', 'utf8').replace('export async', 'async') +
    readFileSync('server/worker.mjs', 'utf8').replace(/^import .*\n/m, '')
)
