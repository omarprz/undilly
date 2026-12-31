import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'

// Server policy for this demo. The usage file only tracks consumption.
const limit = 3000
const personal = 750

// One writer per private Sprite. Reserve before synthesis so concurrent requests
// and ambiguous network failures cannot spend the same allowance twice.
export function voiceBudget(directory, api) {
  const file = join(directory, 'voice-usage.json')
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { used: 0 }
  let used = saved.used
  if (!Number.isSafeInteger(used) || used < 0) throw Error('Invalid voice usage counter')
  const clips = new Map()
  const visitors = saved.visitors ?? {}
  const snapshot = (key = 'owner') => {
    const remaining = Math.max(0, limit - used)
    if (key === 'owner') return { limit, used, remaining }
    const count = visitors[key] ?? 0
    return {
      limit,
      used,
      remaining: Math.max(0, Math.min(remaining, personal - count)),
      visitor: { used: count, limit: personal },
    }
  }
  function update(next) {
    writeFileSync(
      file + '.tmp',
      JSON.stringify({ used: next, visitors: Object.keys(visitors).length ? visitors : undefined }),
      { mode: 0o600 },
    )
    renameSync(file + '.tmp', file)
    used = next
  }
  // Migrate the original editable budget without resetting its usage.
  if (Object.hasOwn(saved, 'limit')) update(used)
  async function speak(text, voice, space = 'owner') {
    const phrase = text.trim()
    const key = JSON.stringify([space, voice, phrase])
    const now = Date.now()
    for (const [k, entry] of clips) if (entry.until <= now) clips.delete(k)
    const hit = clips.get(key)
    if (hit) return { ...(await hit.result), cached: true, budget: snapshot(space) }
    const cost = phrase.length
    if (cost > snapshot(space).remaining) throw Object.assign(Error('budget'), { status: 402 })
    if (space !== 'owner') visitors[space] = (visitors[space] ?? 0) + cost
    update(used + cost)
    const result = Promise.resolve().then(() => api.speak(phrase, voice))
    if (clips.size >= 24) {
      const oldest = clips.keys().next().value
      clearTimeout(clips.get(oldest).timer)
      clips.delete(oldest)
    }
    const entry = { space, result, until: now + 30 * 60_000 }
    clips.set(key, entry)
    entry.timer = setTimeout(() => {
      if (clips.get(key) === entry) clips.delete(key)
    }, 30 * 60_000)
    entry.timer.unref()
    try {
      return { ...(await result), cached: false, budget: snapshot(space) }
    } catch (err) {
      clearTimeout(entry.timer)
      if (clips.get(key) === entry) clips.delete(key)
      // No request was sent, or the upstream explicitly rejected it.
      if (['missing', 'rejected'].includes(err.message)) {
        if (space !== 'owner') visitors[space] -= cost
        update(used - cost)
      }
      throw err
    }
  }
  return {
    speak,
    snapshot,
    clear: (key = 'owner') => {
      for (const [k, e] of clips)
        if (e.space === key) {
          clearTimeout(e.timer)
          clips.delete(k)
        }
    },
  }
}
