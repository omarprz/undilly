// An obstacle is context for the coach, not a task the user chose.
const uncertain = (text) =>
  /(?:^|\s)(?:no s[eé]|no puedo|no tengo|me cuesta|me frena|me da miedo|pero|aunque|porque)(?=[\s,.:;!?]|$)/iu.test(
    text,
  )

// Keep an explicit decision even if the model suggests scheduling it instead.
function chosenAction(turns) {
  for (const { role, content } of [...turns].reverse()) {
    if (role !== 'user') continue
    const clean = content
      .trim()
      .replace(/[.!]+$/u, '')
      .replace(
        /\s+(?:en|dentro de)\s+(?:\d{1,4}|una?|dos|tres|media)\s*(?:minutos?|min|horas?|h|d[ií]as?)$/iu,
        '',
      )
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
export async function dialogue(api, turns, project, voice = false, motive = '', context = {}) {
  const decision = chosenAction(turns)
  let result
  try {
    result = await api.chat(turns, project, voice, motive, context)
  } catch {}
  if (typeof result?.reply === 'string' && result.reply.trim() && result.reply.length <= 400) {
    const step =
      typeof result.step === 'string' && !uncertain(result.step) ? result.step.trim().slice(0, 160) : ''
    return {
      reply: result.reply.trim(),
      step: context.pasoActual ? step || decision : decision || step,
      local: false,
    }
  }
  if (context.pasoActual) {
    const step =
      decision ||
      (/presentaci[oó]n|diapositiva/i.test(context.tarea)
        ? 'Anota en el celular una idea que quieres que recuerde tu público.'
        : 'Anota lo primero que puedes hacer con lo que tienes a mano.')
    return {
      reply: '¿Te sirve este cambio? También puedes decirme qué paso prefieres.',
      step,
      local: true,
    }
  }
  const user = turns.filter((x) => x.role === 'user')
  const text = user.map((x) => x.content).join(' ')
  const presentation = /presentaci[oó]n|diapositiva/i.test(text + ' ' + project)
  const step = presentation
    ? 'Escribir la idea principal de la presentación'
    : project || (uncertain(user[0].content) ? '' : user[0].content.slice(0, 160))
  const replies = [
    presentation
      ? 'Pensemos en quien verá tu presentación. ¿Qué te gustaría que hiciera después de verla?'
      : 'Imagina que ya lo lograste. ¿Qué resultado concreto te gustaría ver?',
    '¿Qué te está frenando ahora mismo? Puede ser una duda, falta de tiempo o algo que aún no tienes claro.',
    presentation
      ? 'Prueba contar la idea en una frase, como si hablaras con una sola persona. ¿Te sirve como primer paso o prefieres otro?'
      : 'Prueba con una versión sencilla que puedas mejorar después. ¿Qué parte podrías empezar hoy?',
    'Elige una acción que dependa de ti. Puedes editarla antes de guardarla. ¿Qué te indicará que está terminada?',
  ]
  return { reply: replies[Math.min(user.length - 1, 3)], step: decision || step, local: true }
}
