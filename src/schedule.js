// Each notification is keyed by its scheduled instant. Missed checks collapse to one.
const minute = 60000,
  hour = 60 * minute,
  day = 24 * hour
export function reminder(task, now = Date.now()) {
  if (task.sample || task.completed) return null
  const { due, base } = task
  const elapsed = now - due
  let at
  if (elapsed >= 0) {
    if (elapsed < 2 * hour) at = due + Math.floor(elapsed / (30 * minute)) * 30 * minute
    else if (elapsed < day) at = due + Math.floor(elapsed / (2 * hour)) * 2 * hour
    else at = due + Math.floor(elapsed / day) * day
  } else {
    const span = due - base
    const daily = base + Math.floor((now - base) / day) * day
    const half = base + Math.floor(span / 2)
    const before = due - hour
    if (daily > base) at = daily
    if (span >= 90 * minute && span < day && now >= half) at = half
    if (span >= 4 * hour && now >= before) at = Math.max(at || 0, before)
  }
  if (task.snooze) {
    if (now < task.snooze) return null
    at = Math.max(at || 0, task.snooze)
  }
  return at || null
}
export function hintMinutes(text) {
  const normalized = text.replace(/\bhalf an? hour\b/gi, '30 minutes')
  const match = normalized
    .toLowerCase()
    .match(
      /\b(?:en |dentro de )?(\d{1,4}|una?|dos|tres|media|an?|one|two|three)\s*(minutos?|minutes?|mins?|horas?|hours?|hrs?|h|d[ií]as?|days?)\b/u,
    )
  if (!match) return null
  const n =
    Number(match[1]) ||
    { un: 1, una: 1, dos: 2, tres: 3, media: 0.5, a: 1, an: 1, one: 1, two: 2, three: 3 }[match[1]]
  return n * (/^h/.test(match[2]) ? 60 : /^d/.test(match[2]) ? 1440 : 1) || null
}
