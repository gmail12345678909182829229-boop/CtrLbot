// Builds the Windows app and its installer, in Rust: npm run app
// Writes CtrLbot-Setup.exe, CtrLbot-Update.exe and version.json in installateur/: what the update address must serve.
// CtrLbot-Setup.exe is only made once: Windows warns about every file it has rarely seen, so the one people download
// must not change. Installed apps get their new versions from CtrLbot-Update.exe. To make it anew: --new-setup
// For the Microsoft Store: node desktop/build.mjs --store (writes store/CtrLbot-<version>.msix, which the Store signs)
// For trials: node desktop/build.mjs --out <folder> SPACE=.essai API=http://localhost:4100/api/v10 (the app, unpacked, and its installer)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import { RELEASES } from '../src/changelog.ts'

const here = import.meta.dirname
const args = process.argv.slice(2)
const fresh = args[0] === '--new-setup' && !!args.shift()
const forStore = args[0] === '--store' && !!args.shift()
const trial = args[0] === '--out' ? args.splice(0, 2)[1] : null
const { version } = RELEASES[0]
const settings = {
  // The name CtrLbot has inside its window. Nothing is sent there. Changing it logs everyone out once.
  ORIGIN: 'https://ctrlbot.netlify.app',
  // Where to find CtrLbot-Setup.exe and version.json, without a / at the end. Empty: no automatic updates.
  UPDATES: 'https://ctrl-client.cloud',
  API: 'https://discord.com/api/v10',
  // For trials: a copy with its own folder, next to the installed one.
  SPACE: '',
  STORE: '',
  // The Store does the updates.
  ...(forStore && { STORE: '1', SPACE: '.Store', UPDATES: '' }),
  ...Object.fromEntries(args.map((a) => a.split(/=(.*)/s).slice(0, 2)))
}
const work = mkdtempSync(join(tmpdir(), 'ctrlbot-'))
// Kept between builds: the libraries are compiled once.
const target = join(tmpdir(), 'ctrlbot-rust')
const run = (what, params, env) => execFileSync(what, params, { stdio: 'inherit', cwd: here, env: { ...process.env, ...env } })
const cargo = [join(homedir(), '.cargo/bin/cargo.exe')].find(existsSync) ?? 'cargo'
const build = (bin, env) => {
  run(cargo, ['build', '--release', '--locked', '-q', '--bin', bin], {
    CARGO_TARGET_DIR: target, CTRLBOT_VERSION: version, ...Object.fromEntries(Object.entries(settings).map(([k, v]) => ['CTRLBOT_' + k, v])), ...env,
    // Runs without anything to install. The folders of this computer stay out of the files.
    CARGO_ENCODED_RUSTFLAGS: ['-Ctarget-feature=+crt-static', `--remap-path-prefix=${here}=app`, `--remap-path-prefix=${homedir()}=lib`].join('\x1f')
  })
  return readFileSync(join(target, 'release', bin + '.exe'))
}
const files = (folder, at = '') => readdirSync(join(folder, at)).flatMap((f) => (statSync(join(folder, at, f)).isDirectory() ? files(folder, at + f + '/') : [at + f]))
const pack = (folder) => zipSync(Object.fromEntries(files(folder).map((f) => [f, readFileSync(join(folder, f))])), { level: 9 })

run('node', [join(here, '../node_modules/vite/bin/vite.js'), 'build', join(here, '..'), '--outDir', join(work, 'site'), '--emptyOutDir', '--logLevel', 'warn'], { CTRLBOT_APP: '1' })
// Only for a site on a host.
for (const f of ['api.php', '_worker.js', '_headers', '.htaccess', '.user.ini', 'sw.js']) rmSync(join(work, 'site', f), { force: true })

const app = join(work, 'files')
mkdirSync(app)
writeFileSync(join(app, 'CtrLbot.exe'), build('CtrLbot'))
writeFileSync(join(app, 'site.zip'), pack(join(work, 'site')))
cpSync(join(here, 'src/logo.png'), join(app, 'logo.png'))
for (const f of ['LICENSE.txt', 'NOTICES.txt']) cpSync(join(here, '../public', f), join(app, f))
if (forStore) {
  const { storePackage } = await import('./store/package.mjs')
  storePackage(app, version, join(here, '../store'))
  rmSync(work, { recursive: true, force: true })
  process.exit()
}
// Always at the same place, so that nothing is compiled again when nothing changed.
const packed = join(target, 'files.zip')
writeFileSync(packed, pack(app))
const setup = build('CtrLbot-Setup', { CTRLBOT_FILES: packed })
if (trial) {
  cpSync(app, trial, { recursive: true })
  writeFileSync(join(trial, 'CtrLbot-Setup.exe'), setup)
} else {
  const about = (version, file) => ({ version, sha256: createHash('sha256').update(file).digest('hex'), size: file.length })
  const ready = join(here, '../installateur')
  mkdirSync(ready, { recursive: true })
  const [first, news] = [join(ready, 'CtrLbot-Setup.exe'), join(ready, 'version.json')]
  const kept = !fresh && existsSync(first) && existsSync(news) ? JSON.parse(readFileSync(news, 'utf8')).pc : null
  if (kept && kept.sha256 !== about('', readFileSync(first)).sha256) throw new Error('CtrLbot-Setup.exe is not the one version.json tells about')
  if (!kept) writeFileSync(first, setup)
  writeFileSync(join(ready, 'CtrLbot-Update.exe'), setup)
  writeFileSync(news, JSON.stringify({ ...RELEASES[0], pc: kept ?? about(version, setup), next: about(version, setup) }) + '\n')
}
console.log('CtrLbot-Setup.exe', version, setup.length)
rmSync(work, { recursive: true, force: true })
