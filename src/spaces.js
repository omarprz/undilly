import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pushStore, dispatch } from './push.js'
import { usableStep, stepFor } from './coach.js'
import { resolveCompanion } from './companions.js'

const day = 86400000
const secret = () => randomBytes(32).toString('hex')
const digest = (token) => createHash('sha256').update(token).digest('hex')
const valid = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null)
function write(file, value) {
  writeFileSync(file + '.tmp', JSON.stringify(value), { mode: 0o600 })
  renameSync(file + '.tmp', file)
}
function check(ok, status = 401) {
  if (!ok) throw Object.assign(Error('session'), { status })
}
export const empty = () => ({
  active: null,
  history: [],
  reached: [],
  tasks: [],
  profile: { name: '', goal: '' },
  revision: randomUUID(),
})

// Only callable from the trusted filesystem / Fly CLI. No web route issues codes.
export function issueCode(directory, now = Date.now()) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const code = randomBytes(16).toString('hex')
  write(join(directory, 'access-code.json'), { hash: digest(code), expires: now + 300000 })
  return code
}
function visitors(directory) {
  const base = join(directory, 'visitors')
  if (!existsSync(base)) return []
  return readdirSync(base)
    .filter(valid)
    .map((key) => {
      const dir = join(base, key)
      return { key, dir, meta: read(join(dir, 'session.json')) }
    })
}
export async function sendReminders(directory, now = Date.now()) {
  for (const { dir, meta } of [{ dir: directory, meta: { expires: Infinity } }, ...visitors(directory)]) {
    if (meta?.expires > now && existsSync(join(dir, 'push.json'))) await dispatch(dir, undefined, now)
  }
}

export function spaces(directory, voice, clock = Date.now) {
  const base = join(directory, 'visitors')
  const ownerFile = join(directory, 'owner-session.json')
  const codeFile = join(directory, 'access-code.json')
  const active = new Map()
  mkdirSync(base, { recursive: true, mode: 0o700 })
  function evict(key) {
    active.delete(key)
    voice.clear(key)
  }
  function cleanup() {
    const now = clock()
    const all = visitors(directory)
    let count = 0
    for (const { key, dir, meta } of all) {
      if (meta?.expires <= now) {
        evict(key)
        rmSync(dir, { recursive: true, force: true })
      } else count++
    }
    if (read(ownerFile)?.expires <= now) {
      evict('owner')
      rmSync(ownerFile)
    }
    if (read(codeFile)?.expires <= now) rmSync(codeFile, { force: true })
    return count
  }
  function cookie(req, res, value, days) {
    const local = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(req.headers.host)
    const name = local ? 'undilly_' + req.headers.host.split(':')[1] : '__Host-undilly'
    if (value !== undefined) {
      res.setHeader(
        'Set-Cookie',
        name +
          '=' +
          value +
          '; HttpOnly; SameSite=Strict; Max-Age=' +
          days * 86400 +
          (local ? '; Path=/api' : '; Path=/; Secure'),
      )
    }
    return req.headers.cookie
      ?.split(/;\s*/)
      .find((s) => s.startsWith(name + '='))
      ?.slice(name.length + 1)
  }
  function connect(req, res, allowNew) {
    const now = clock()
    let token = cookie(req, res)
    let key = valid(token) ? digest(token) : null
    const admin = read(ownerFile)
    const owner = !!key && admin?.hash === key && admin.expires > now
    if (owner) key = 'owner'
    let dir = owner ? directory : key && join(base, key)
    let metadata = owner ? ownerFile : dir && join(dir, 'session.json')
    let meta = metadata && (owner ? admin : read(metadata))
    const days = owner ? 30 : 7
    if (!meta || meta.expires <= now) {
      check(allowNew && !req.headers['x-undilly-space'])
      check(cleanup() < 300, 503)
      token = secret()
      key = digest(token)
      dir = join(base, key)
      mkdirSync(dir, { mode: 0o700 })
      metadata = join(dir, 'session.json')
      meta = { id: randomUUID(), expires: 0 }
    }
    check(!req.headers['x-undilly-space'] || req.headers['x-undilly-space'] === meta.id)
    if (
      (!meta.expires || req.url.split('?')[0] !== '/api/reminder') &&
      meta.expires - now < days * day - 60000
    ) {
      meta.expires = now + days * day
      write(metadata, meta)
      cookie(req, res, token, days)
    }
    if (!active.has(key)) {
      const file = join(dir, 'sessions.json')
      const state = read(file) ?? empty()
      state.tasks ??= []
      if (state.active?.source === 'openrouter' && !usableStep(state.active.step, state.active.task)) {
        state.active = {
          ...state.active,
          step: stepFor(
            state.active,
            state.active.seconds === 30 ? { done: false } : null,
            state.active.language,
          ).step,
          source: 'fallback',
        }
      }
      active.set(key, { file, state, push: pushStore(dir), buckets: { normal: [], dictation: [] } })
    }
    const entry = active.get(key)
    const current = () => {
      const stored = read(metadata)
      check(active.get(key) === entry && stored?.id === meta.id && stored.expires > clock())
    }
    function save(update, revision) {
      current()
      check(entry.state.revision === revision, 409)
      const next = { ...entry.state, ...update, revision: randomUUID() }
      write(entry.file, next)
      entry.state = next
      return { ...next, companion: resolveCompanion(next.profile) }
    }
    function link(code) {
      current()
      const grant = read(codeFile)
      check(
        !owner && grant?.expires > clock() && typeof code === 'string' && digest(code) === grant.hash,
        403,
      )
      rmSync(codeFile)
      const fresh = secret()
      // A previous browser must not keep receiving notifications after transfer.
      if (admin && existsSync(join(directory, 'push.json'))) pushStore(directory).reset()
      write(ownerFile, { id: randomUUID(), hash: digest(fresh), expires: clock() + 30 * day })
      evict('owner')
      end()
      cookie(req, res, fresh, 30)
    }
    function end() {
      current()
      evict(key)
      if (owner) rmSync(ownerFile)
      else rmSync(dir, { recursive: true, force: true })
      cookie(req, res, '', 0)
    }
    return { key, owner, id: meta.id, entry, current, save, link, end }
  }
  cleanup()
  return { connect, cleanup }
}
