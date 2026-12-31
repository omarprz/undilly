import { translator } from './i18n.js'
import { guardResponse, invalidOutput, refused, risk } from './safety.js'
// An obstacle is context for the coach, not a task the user chose.
const uncertain = (text) =>
  /(?:^|\s)(?:i (?:can['’]t|cannot|don['’]t|am stuck)|i['’]m stuck|but|because|not sure|no s[eé]|no puedo|no tengo|me cuesta|me frena|me da miedo|pero|aunque|porque)(?=[\s,.:;!?]|$)/iu.test(
    text,
  )

// Keep an explicit decision even if the model suggests scheduling it instead.
function chosenAction(turns, language) {
  for (const { role, content } of [...turns].reverse()) {
    if (role !== 'user') continue
    const clean = content
      .trim()
      .replace(/[.!]+$/u, '')
      .replace(
        /\s+(?:en|dentro de)\s+(?:\d{1,4}|una?|dos|tres|media)\s*(?:minutos?|min|horas?|h|d[ií]as?)$/iu,
        '',
      )
    if (language === 'en') {
      const action = clean.replace(
        /\s+in\s+(?:\d{1,4}|an?|one|two|three|half an?)\s*(?:minutes?|mins?|hours?|hrs?|days?)$/i,
        '',
      )
      const match = action.match(
        /^(?:i(?: will|['’]ll| decided to| am going to|['’]m going to| want to)|my next step is to)\s+([a-z]+\s+[^.!?]{1,145})$/i,
      )
      if (
        match &&
        !uncertain(match[1]) &&
        !/^(?:try|think|decide|stop|wait|be|know|learn|understand)\b/i.test(match[1])
      )
        return match[1][0].toUpperCase() + match[1].slice(1)
      if (!/^(?:yes|ok|in |within |tomorrow|\d)/i.test(clean)) break
      continue
    }
    const match = clean.match(
      /(?:^|[.,:]\s*)(?:ya decidí|decidí|voy a|mi siguiente paso (?:es|sería)|quiero|me propongo)\s*[:,]?\s*((?:[\p{L}]+(?:ar|er|ir))\s+[^.!?]{1,145})$/iu,
    )
    if (uncertain(match?.[1] || clean)) break
    if (match && !/^(?:saber|poder|entender|pensar|decidir|dejar de)\b/i.test(match[1]))
      return match[1][0].toUpperCase() + match[1].slice(1)
    if (
      clean !== content.trim().replace(/[.!]+$/u, '') &&
      /^[\p{L}]+(?:ar|er|ir)\s+[^.!?]{1,145}$/iu.test(clean)
    )
      return clean[0].toUpperCase() + clean.slice(1)
    if (!/^(?:sí|si|ok|mejor |en |dentro de |para |mañana|\d)/i.test(content.trim())) break
  }
  return ''
}
export async function dialogue(
  api,
  turns,
  project,
  voice = false,
  motive = '',
  context = {},
  language = 'es',
) {
  const tr = translator(language)
  const guard = risk(...turns.map((t) => t.content), project, motive, ...Object.values(context))
  if (guard) return guardResponse(guard, language)
  const choice = chosenAction(turns, language)
  const decision = choice && !invalidOutput(choice) ? choice : ''
  let received = false
  let result
  try {
    result = await api.chat(turns, project, voice, motive, context, language)
    received = true
  } catch (error) {
    if (error instanceof SyntaxError) return guardResponse('output', language)
  }
  if (received) {
    const reply = result?.reply
    const step = result?.step
    if (
      typeof reply !== 'string' ||
      !reply.trim() ||
      reply.length > (voice ? 110 : 170) ||
      typeof step !== 'string' ||
      step.length > 150 ||
      (reply.match(/\?/g) || []).length > 1 ||
      invalidOutput(reply) ||
      invalidOutput(step) ||
      refused(reply) ||
      refused(step)
    )
      return guardResponse('output', language)
    // An empty step is intentional. Never turn a refusal or question into a task.
    const suggested = step.trim() && !uncertain(step) ? step.trim() : ''
    return {
      reply: reply.trim(),
      step: !suggested || context.pasoActual ? suggested : decision || suggested,
      local: false,
    }
  }
  if (context.pasoActual) {
    const step =
      decision ||
      (/presentation|slides?|presentaci[oó]n|diapositiva/i.test(context.tarea)
        ? tr('dialogue.slide')
        : tr('dialogue.small'))
    return {
      reply: tr('dialogue.change'),
      step,
      local: true,
    }
  }
  const user = turns.filter((x) => x.role === 'user')
  const text = user.map((x) => x.content).join(' ')
  const presentation = /presentation|slides?|presentaci[oó]n|diapositiva/i.test(text + ' ' + project)
  const step = presentation ? tr('dialogue.mainIdea') : ''
  const replies = [
    presentation ? tr('dialogue.audience') : tr('dialogue.result'),
    tr('dialogue.blocked'),
    presentation ? tr('dialogue.sentence') : tr('dialogue.simple'),
    tr('dialogue.control'),
  ]
  return { reply: replies[Math.min(user.length - 1, 3)], step: decision || step, local: true }
}
