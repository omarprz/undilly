import { readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'

// Daily requests, UTC. Reserve before contacting a connector, including timeouts.
const limits = { text: [30, 120], audio: [60, 240] }
export function allowance(directory, clock = Date.now) {
  const file = join(directory, 'api-usage.json')
  let usage = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  const rapid = { normal: [], dictation: [], link: [] }
  const check = (ok) => {
    if (!ok) throw Object.assign(Error('rate'), { status: 429 })
  }
  function reserve(key, kind) {
    const day = new Date(clock()).toISOString().slice(0, 10)
    if (!usage || day !== usage.day) usage = { day, total: { text: 0, audio: 0 }, visitors: {} }
    const own = (usage.visitors[key] ??= { text: 0, audio: 0 })
    const [personal, total] = limits[kind]
    if (usage.total[kind] >= total || (key !== 'owner' && own[kind] >= personal))
      throw Object.assign(Error('daily'), { status: 429 })
    usage.total[kind]++
    own[kind]++
    writeFileSync(file + '.tmp', JSON.stringify(usage), { mode: 0o600 })
    renameSync(file + '.tmp', file)
  }
  function rate(buckets, bucket = 'normal') {
    const now = clock()
    const max = bucket === 'dictation' ? 32 : 8
    for (const [target, n] of [
      [rapid, max * 5],
      [buckets, max],
    ]) {
      const recent = (target[bucket] || []).filter((t) => now - t < 60000)
      check(recent.length < n)
      recent.push(now)
      target[bucket] = recent
    }
  }
  return { reserve, rate }
}
