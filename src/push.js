import * as webpush from 'web-push'
import { join } from 'node:path'
import {
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  mkdirSync,
  statSync,
  rmdirSync,
} from 'node:fs'
import { reminder } from './schedule.js'
const subject = process.env.UNDILLY_PUSH_SUBJECT || 'https://github.com/omarprz/undilly'
const read = (f, def) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : def)
function write(f, obj) {
  writeFileSync(f + '.tmp', JSON.stringify(obj), { mode: 0o600 })
  renameSync(f + '.tmp', f)
}
export function pushStore(directory) {
  const file = join(directory, 'push.json')
  const load = () => read(file, { devices: [] })
  function keys() {
    const store = load()
    if (!store.keys) {
      store.keys = webpush.generateVAPIDKeys()
      write(file, store)
    }
    return store.keys.publicKey
  }
  function subscribe(subscription, remove = false) {
    const store = load()
    const { endpoint, keys } = subscription || {}
    const valid = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{15,160}$/.test(s)
    if (
      !store.keys ||
      typeof endpoint !== 'string' ||
      endpoint.length > 2000 ||
      !/^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[A-Za-z0-9_:.\/-]+$/.test(
        endpoint,
      ) ||
      !valid(keys?.auth) ||
      !valid(keys?.p256dh)
    )
      throw Object.assign(Error('subscription'), { status: 400 })
    store.devices = store.devices.filter((d) => d.endpoint !== endpoint)
    if (!remove) store.devices.push({ endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } })
    store.devices = store.devices.slice(-5)
    write(file, store)
  }
  return {
    keys,
    subscribe,
    reset() {
      write(file, { devices: [] })
      write(join(directory, 'delivered.json'), {})
    },
    enabled: () => load().devices.length > 0,
  }
}
export async function dispatch(directory, send = webpush.sendNotification, now = Date.now()) {
  const store = read(join(directory, 'push.json'), { devices: [] })
  if (!store.devices.length) return
  const lock = join(directory, 'push.lock')
  try {
    if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 120000) rmdirSync(lock)
    mkdirSync(lock)
  } catch {
    return
  }
  try {
    const file = join(directory, 'delivered.json')
    const { tasks = [] } = read(join(directory, 'sessions.json'), {})
    const due = tasks.filter((t) => reminder(t, now))
    const sent = read(file, {})
    const deliveries = {}
    for (const device of store.devices) {
      const pending = due.filter((t) => sent[device.keys.auth]?.[t.id] !== reminder(t, now))
      const receipt = (deliveries[device.keys.auth] = { ...sent[device.keys.auth] })
      if (!pending.length) continue
      const t = pending[0]
      try {
        await send(device, JSON.stringify({ id: t.id, at: reminder(t, now), count: pending.length }), {
          TTL: 300,
          urgency: 'normal',
          timeout: 8000,
          vapidDetails: { subject, ...store.keys },
        })
        for (const item of pending) receipt[item.id] = reminder(item, now)
      } catch (e) {
        if ([404, 410].includes(e.statusCode)) pushStore(directory).subscribe(device, true)
      }
    }
    if (
      JSON.stringify(sent) !== JSON.stringify(deliveries) &&
      read(join(directory, 'push.json'), {}).keys?.publicKey === store.keys.publicKey
    )
      write(file, deliveries)
  } finally {
    rmdirSync(lock)
  }
}
