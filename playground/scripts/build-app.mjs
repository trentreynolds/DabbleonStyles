// Builds Style Studio.app and puts it in Applications. Run it again after
// changing the app or updating this repo.   npm run app

import { execFileSync, spawn } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'

const here = path.join(import.meta.dirname, '..')
const repo = path.join(here, '..')
const tauri = path.join(here, 'src-tauri')
const bundle = path.join(tauri, 'bundle')
const env = { ...process.env, PATH: `${process.env.PATH}:${path.join(homedir(), '.cargo/bin')}` }
const run = (command, ...args) => execFileSync(command, args, { cwd: here, env, stdio: 'inherit' })
const stop = (message) => { console.error(`\n${message}`); process.exit(1) }

if (process.platform !== 'darwin') stop('The app can only be built on a Mac.')
try { execFileSync('cargo', ['--version'], { env }) } catch { stop('This needs Rust, which isn’t installed. Get it from https://rustup.rs, then run this again.') }
const links = execFileSync('otool', ['-L', process.execPath], { encoding: 'utf8' }).split('\n').filter((l) => /^\s+\//.test(l))
if (links.some((l) => !/^\s+\/(System|usr\/lib)\//.test(l))) stop(`The Node at ${process.execPath} depends on other installed files, so the app can’t carry it. Use the one from https://nodejs.org.`)

run('npx', 'next', 'build')

rmSync(bundle, { recursive: true, force: true })
const server = path.join(bundle, 'server')
const app = path.join(server, 'playground')
mkdirSync(path.join(server, 'bin'), { recursive: true })
// Links become real folders, because Tauri leaves linked ones out of the app.
for (const part of ['.next', 'node_modules', 'server.js', 'package.json']) cpSync(path.join(here, '.next/standalone/playground', part), path.join(app, part), { recursive: true, dereference: true })
cpSync(path.join(here, '.next/static'), path.join(app, '.next/static'), { recursive: true })
mkdirSync(path.join(server, 'tokens'))
copyFileSync(path.join(repo, 'tokens/tokens.json'), path.join(server, 'tokens/tokens.json'))
copyFileSync(path.join(tauri, 'start.mjs'), path.join(server, 'start.mjs'))
cpSync(path.join(tauri, 'loading'), path.join(bundle, 'loading'), { recursive: true })
copyFileSync(path.join(repo, 'dist/tokens.css'), path.join(bundle, 'loading/tokens.css'))

// Only this Mac's half of a universal Node; the other half is dead weight.
const node = path.join(server, 'bin/node')
const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
try { execFileSync('lipo', [process.execPath, '-thin', arch, '-output', node], { stdio: 'ignore' }) } catch { copyFileSync(process.execPath, node) }
chmodSync(node, 0o755)

run('npx', 'tauri', 'build', '--bundles', 'app')

const built = path.join(tauri, 'target/release/bundle/macos/Style Studio.app')
if (!existsSync(built)) stop('The build finished without making an app.')
if (!(await answers(path.join(built, 'Contents/Resources/server')))) stop('The app was built but its server doesn’t work, so it wasn’t installed.')
if (process.argv.includes('--no-install')) {
  console.log(`\nBuilt ${built}`)
} else {
  const installed = '/Applications/Style Studio.app'
  rmSync(installed, { recursive: true, force: true })
  execFileSync('ditto', [built, installed])
  console.log(`\nStyle Studio is in Applications. If it was already open, quit and reopen it.`)
}

/** Starts the finished app's own server with an empty library and asks it something. */
async function answers(folder) {
  const port = 4499
  const home = mkdtempSync(path.join(tmpdir(), 'style-studio-'))
  const child = spawn(path.join(folder, 'bin/node'), [path.join(folder, 'start.mjs')], { cwd: folder, env: { ...env, PORT: port, STYLE_STUDIO_PORT: port, HOSTNAME: 'localhost', NODE_ENV: 'production', STYLE_STUDIO_HOME: home }, stdio: ['pipe', 'inherit', 'inherit'] })
  try {
    for (let i = 0; i < 100 && child.exitCode === null; i++) {
      const answer = await fetch(`http://localhost:${port}/api/studio`).catch(() => null)
      if (answer) return answer.ok && (await answer.json()).app === 'style-studio'
      await new Promise((done) => setTimeout(done, 100))
    }
    return false
  } finally { child.kill(); rmSync(home, { recursive: true, force: true }) }
}
