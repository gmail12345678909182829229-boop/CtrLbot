// Everything ctrl-client.cloud serves, in site/: the home page, the app in the browser, the installer and what tells the app of a new version.
// node scripts/site.mjs [folder]     Needs installateur/, made by: npm run app
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const here = join(import.meta.dirname, '..')
const out = process.argv[2] ?? join(here, 'site')
rmSync(out, { recursive: true, force: true })
mkdirSync(out)
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"

await build({
  configFile: false, root: here, base: '/', publicDir: false, logLevel: 'warn', define: { __PC_OUT__: 'false' },
  plugins: [react(), { name: 'csp', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] }],
  build: { outDir: out, emptyOutDir: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500, rollupOptions: { input: join(here, 'home/index.html') } }
})
cpSync(join(out, 'home/index.html'), join(out, 'index.html'))
rmSync(join(out, 'home'), { recursive: true })
await build({ configFile: join(here, 'vite.config.js'), root: here, logLevel: 'warn', build: { outDir: join(out, 'app'), emptyOutDir: false, chunkSizeWarningLimit: 1500 } })
rmSync(join(out, 'app/_headers'), { force: true })

for (const f of ['icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'LICENSE.txt', 'NOTICES.txt']) cpSync(join(here, 'public', f), join(out, f))
for (const f of ['CtrLbot-Setup.exe', 'CtrLbot-Update.exe', 'version.json']) {
  if (!existsSync(join(here, 'installateur', f))) throw new Error(`installateur/${f} is missing: npm run app`)
  cpSync(join(here, 'installateur', f), join(out, f))
}
// Files of this one hosting only, such as the proof Google asks for. Not in the public code.
if (existsSync(join(here, 'hosting'))) cpSync(join(here, 'hosting'), out, { recursive: true })
const { version, date } = JSON.parse(readFileSync(join(out, 'version.json')))
// For search engines: the home page, and the app in the browser.
writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nDisallow: /app/api.php\n\nSitemap: https://ctrl-client.cloud/sitemap.xml\n')
writeFileSync(join(out, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ['', 'app/'].map((p) => `  <url><loc>https://ctrl-client.cloud/${p}</loc><lastmod>${date}</lastmod></url>\n`).join('') + '</urlset>\n')
writeFileSync(join(out, '.htaccess'), `Options -Indexes
DirectoryIndex index.html
AddType application/manifest+json .webmanifest
AddType image/webp .webp
<IfModule mod_headers.c>
  Header set X-Content-Type-Options nosniff
  Header set Referrer-Policy no-referrer
  Header set X-Frame-Options DENY
  Header set Permissions-Policy "microphone=(self), camera=(), geolocation=(), display-capture=(self)"
  <FilesMatch "\\.(html|json|exe|php)$|^sw\\.js$">
    Header set Cache-Control no-cache
  </FilesMatch>
</IfModule>
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTPS} off
  RewriteCond %{HTTP:X-Forwarded-Proto} !https
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</IfModule>
`)
console.log('site', version)
