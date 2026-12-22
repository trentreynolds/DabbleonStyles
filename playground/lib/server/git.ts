import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { validate } from '../../../scripts/lib/tokens.mjs'
import type { Deploy, PushRecord, Site, SiteMeta, SiteState, Tokens } from '../types'
import { CACHE, Problem } from './store'

const exec = promisify(execFile)

/** Runs git or gh with the credentials the terminal already has. Never prompts. */
export async function run(command: string, args: string[], cwd: string, timeout = 60_000): Promise<string> {
  try {
    const { stdout } = await exec(command, args, { cwd, timeout, maxBuffer: 32e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } })
    return stdout
  } catch (e) {
    const error = e as Error & { stderr?: string; code?: string | number; killed?: boolean }
    if (error.code === 'ENOENT') throw new Problem(`${command} isn’t installed, or the app can’t find it.`)
    const said = (error.stderr || error.message).trim().split('\n').slice(-6)
    throw new Problem(error.killed ? `${command} ${args[0]} took too long and was stopped.` : `${command} ${args[0]} failed.`, said, 502)
  }
}

const isRemote = (repo: string) => /^(https:\/\/|ssh:\/\/|git@)/.test(repo)

/** Checks a site's settings before they are stored; they end up as git arguments. */
export async function checkSite(site: Site): Promise<Site> {
  const clean: Site = { ...site, name: site.name.trim(), repo: site.repo.trim().replace(/^~(?=\/)/, homedir()), branch: site.branch.trim() || 'main', tokensPath: site.tokensPath.trim(), url: site.url.trim(), build: site.build.trim(), push: site.push === 'main' ? 'main' : 'pr' }
  if (!clean.name) throw new Problem('Give the site a name.')
  if (!/^[\w][\w./-]*$/.test(clean.branch)) throw new Problem('That branch name can’t be used.')
  if (!/^[\w][\w./ -]*\.json$/.test(clean.tokensPath) || clean.tokensPath.split('/').includes('..')) throw new Problem('The tokens path should be a .json file inside the repo, like styles/tokens.json.')
  if (clean.url && !/^https?:\/\//.test(clean.url)) throw new Problem('The live address should start with https://.')
  if (!isRemote(clean.repo)) {
    if (!path.isAbsolute(clean.repo) || !existsSync(clean.repo) || !statSync(clean.repo).isDirectory()) throw new Problem('There is no folder at that repo path.')
    await run('git', ['rev-parse', '--git-dir'], clean.repo)
  }
  return clean
}

/** The site's clone: yours if it has one, otherwise one kept in the app's cache. */
async function repoDir(site: Site) {
  if (!isRemote(site.repo)) return site.repo
  const dir = path.join(CACHE, 'repos', site.id)
  if (!existsSync(dir)) {
    mkdirSync(path.dirname(dir), { recursive: true })
    await run('git', ['clone', '--quiet', '--no-checkout', '--', site.repo, dir], path.dirname(dir), 180_000)
  }
  return dir
}

const metaPath = (site: Site) => path.posix.join(path.posix.dirname(site.tokensPath), 'tokens.meta.json')
const remoteRef = (branch: string) => `refs/remotes/origin/${branch}`

/**
 * What the site's branch holds on GitHub right now. Reads git objects only, so
 * whatever is checked out or half-finished in the clone is never touched.
 */
export async function readSite(site: Site, branch = site.branch): Promise<SiteState> {
  const dir = await repoDir(site)
  await run('git', ['fetch', '--quiet', '--no-recurse-submodules', 'origin', `+refs/heads/${branch}:${remoteRef(branch)}`], dir)
  const commit = (await run('git', ['rev-parse', remoteRef(branch)], dir)).trim()
  const show = async (file: string) => ((await run('git', ['ls-tree', '--name-only', commit, '--', file], dir)).trim() ? run('git', ['show', `${commit}:${file}`], dir) : null)
  const [text, metaText] = await Promise.all([show(site.tokensPath), show(metaPath(site))])
  if (text === null) throw new Problem(`${site.name} has no ${site.tokensPath} on ${site.branch} yet.`, ['The site needs its own tokens file before the app can import from it or push to it. If you just added one, it has to be merged first.'], 404)
  let tokens: Tokens
  try { tokens = JSON.parse(text) } catch { throw new Problem(`${site.name}’s ${site.tokensPath} isn’t valid JSON.`, [], 422) }
  const problems = validate(tokens) as string[]
  if (problems.length) throw new Problem(`${site.name}’s ${site.tokensPath} has problems.`, problems, 422)
  let meta: SiteMeta = { tokens: {}, pushes: [] }
  try { if (metaText) meta = { ...meta, ...JSON.parse(metaText) } } catch { throw new Problem(`${site.name}’s ${metaPath(site)} isn’t valid JSON.`, [], 422) }
  return { commit, tokens, text, meta, metaText: metaText ?? '' }
}

/** Text files in the site's repo at a commit, by path. */
export async function filesAt(site: Site, commit: string, wanted: (file: string) => boolean): Promise<Record<string, string>> {
  const dir = await repoDir(site)
  const list = (await run('git', ['ls-tree', '-r', '-z', '--name-only', commit], dir)).split('\0').filter((f) => f && wanted(f))
  return Object.fromEntries(await Promise.all(list.map(async (file) => [file, await run('git', ['show', `${commit}:${file}`], dir)] as const)))
}

/** Commits files on top of `base` in a throwaway checkout and pushes. Never forces. */
export async function commitAndPush(site: Site, base: string, files: Record<string, string>, message: string, branch: string): Promise<string> {
  const dir = await repoDir(site)
  const parent = mkdtempSync(path.join(tmpdir(), 'style-studio-'))
  const tree = path.join(parent, 'site')
  const { writeFileSync } = await import('node:fs')
  try {
    await run('git', ['worktree', 'add', '--quiet', '--detach', tree, base], dir)
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(tree, file)), { recursive: true })
      writeFileSync(path.join(tree, file), text)
    }
    if (site.build) await run('/bin/sh', ['-c', site.build], tree, 180_000)
    await run('git', ['add', '--', ...Object.keys(files)], tree)
    if (site.build) await run('git', ['add', '--update'], tree) // tracked files the build rewrote
    await run('git', ['commit', '--quiet', '-m', message], tree)
    const commit = (await run('git', ['rev-parse', 'HEAD'], tree)).trim()
    const target = site.push === 'main' ? site.branch : branch
    try {
      await run('git', ['push', '--quiet', 'origin', `${commit}:refs/heads/${target}`], tree, 120_000)
    } catch (e) {
      if (/fetch first|non-fast-forward|rejected/.test((e as Problem).details?.join() ?? '')) throw new Problem(`${site.name} wouldn’t take the push.`, [...(e as Problem).details, 'Nothing was changed. Someone else may have pushed first, or the branch may be protected.'], 409)
      throw e
    }
    return commit
  } finally {
    await run('git', ['worktree', 'remove', '--force', tree], dir).catch(() => {})
    rmSync(parent, { recursive: true, force: true })
  }
}

/** "owner/name" for a GitHub origin, else null. */
async function githubRepo(site: Site) {
  const url = (await run('git', ['remote', 'get-url', 'origin'], await repoDir(site))).trim()
  return url.match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1] ?? null
}

export async function openPullRequest(site: Site, branch: string, title: string, body: string) {
  const repo = await githubRepo(site)
  if (!repo) throw new Problem('This repo isn’t on GitHub, so there is no pull request to open.')
  const out = await run('gh', ['pr', 'create', '--repo', repo, '--base', site.branch, '--head', branch, '--title', title, '--body', body], await repoDir(site))
  return out.trim().split('\n').at(-1)!
}

export const pullRequestState = async (site: Site, url: string) =>
  (JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'state'], await repoDir(site))) as { state: 'OPEN' | 'MERGED' | 'CLOSED' }).state

/** Adds what a later push changed to the description of the pull request it joined. */
export async function extendPullRequest(site: Site, url: string, title: string, added: string) {
  const dir = await repoDir(site)
  const { body } = JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'body'], dir)) as { body: string }
  await run('gh', ['pr', 'edit', url, '--title', title, '--body', `${body.trim()}\n\n${added}`], dir)
}

/** Vercel reports each deployment to GitHub, so gh can answer without a Vercel token. */
export async function deployStatus(site: Site, push: PushRecord): Promise<Deploy> {
  const none: Deploy = { state: 'pushed', url: null, log: null }
  const repo = await githubRepo(site)
  if (!repo) return { ...none, state: 'unknown', detail: 'Not a GitHub repo.' }
  const cwd = await repoDir(site)
  const [deployment] = JSON.parse(await run('gh', ['api', `repos/${repo}/deployments?sha=${push.commit}&per_page=1`], cwd)) as { id: number }[]
  if (!deployment) return none
  const [status] = JSON.parse(await run('gh', ['api', `repos/${repo}/deployments/${deployment.id}/statuses?per_page=1`], cwd)) as { state: string; environment_url?: string; log_url?: string; target_url?: string }[]
  if (!status) return { ...none, state: 'deploying' }
  const url = status.environment_url || null
  const log = status.log_url || status.target_url || null
  if (status.state === 'success') return { state: push.mode === 'main' ? 'live' : 'preview', url: push.mode === 'main' ? site.url || url : url, log }
  if (status.state === 'failure' || status.state === 'error') return { state: 'failed', url: null, log }
  if (status.state === 'inactive') return { state: 'unknown', url, log, detail: 'Replaced by a newer deployment.' }
  return { state: 'deploying', url: null, log }
}

export { metaPath }
