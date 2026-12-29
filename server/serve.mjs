// Serves the built site with its relay: node server/serve.mjs [port] [folder]
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { relay } from './relay.mjs'

const root = process.argv[3] ?? fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.argv[2] ?? 5198)
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.zip': 'application/zip', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`)
  if (url.pathname.endsWith('/api.php')) {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = req.method === 'POST' ? Buffer.concat(chunks) : undefined
    const out = await relay(new Request(url, { method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'), body }))
    return res.writeHead(out.status, Object.fromEntries(out.headers)).end(Buffer.from(await out.arrayBuffer()))
  }
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, '').replace(/(^|[\\/])$/, '$1index.html')
  if (path.startsWith('..')) return res.writeHead(403).end()
  try {
    const file = await readFile(join(root, path))
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(file)
  } catch {
    res.writeHead(404).end('Not found')
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
