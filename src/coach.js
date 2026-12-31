import { translator } from './i18n.js'
import { invalidOutput, requireSafe, risk, refused } from './safety.js'
import { collectProjects, projectKey } from './projects.js'
export const obstacles = ['lost', 'perfect', 'distracted', 'tired']
// The UI owns the countdown. A generated suggestion must not start a second one.
export function usableStep(step, task) {
  if (typeof step !== 'string' || !step.trim() || step.length > 160 || invalidOutput(step) || refused(step))
    return false
  if (
    /\b(?:minutes?|hours?|seconds?|minutos?|segundos|un segundo|horas?|mins?|segs?)\b|\b\d+\s*(?:h|m|s|min|seg|segundo)\b|\b\d{1,2}:\d{2}\b/i.test(
      step,
    )
  )
    return false
  return (
    !/\b(?:breath\w*|relax\w*|respir\w*|medita\w*|relaja\w*)\b/i.test(step) ||
    /breath|relax|respir|medita|relaja/i.test(task)
  )
}
export function stepFor({ task, why, block }, previous, language = 'es') {
  const tr = translator(language)
  const resume = previous?.done && previous.next
  let step = tr('coach.generic')
  const actions = [
    [/presentaci.*(?:comercial|proyecto|ventas)|sales presentation|pitch/i, tr('coach.pitch')],
    [/presentation|slides?|presentaci|diaposit/i, tr('coach.slide')],
    [/study|exam|course|read|book|thesis|tesis|estudi|examen|curso|inglés|leer|libro/i, tr('coach.study')],
    [/video|vídeo|grabar|podcast|reel/i, tr('coach.video')],
    [/gym|walk|exercise|running|workout|gimnasio|correr|caminar|ejercicio|entrenar/i, tr('coach.exercise')],
    [/clean|tidy|laundry|ordenar|lavar|limpiar|casa|cuarto/i, tr('coach.clean')],
    [/email|message|proposal|client|correo|mensaje|propuesta|cliente/i, tr('coach.email')],
    [
      /programming|code|business|project|programar|código|app\b|web|negocio|proyecto|idea|undilly/i,
      tr('coach.project'),
    ],
    [
      /write|report|document|article|escribir|informe|redactar|artículo|documento|reporte/i,
      tr('coach.write'),
    ],
  ]
  for (const [match, action] of actions)
    if (match.test(task)) {
      step = action
      break
    }
  if (resume && usableStep(resume, task)) step = `${tr('coach.resume')} ` + resume
  const smaller = previous?.done === false
  if (smaller && /presentation|slides?|presentaci|diaposit|pitch/i.test(task)) step = tr('coach.small')
  const intro = smaller
    ? `${tr('coach.smaller')} `
    : {
        lost: `${tr('coach.lost')} `,
        perfect: `${tr('coach.perfect')} `,
        distracted: `${tr('coach.distracted')} `,
        tired: `${tr('coach.tired')} `,
      }[block]
  return { step: intro + step, seconds: smaller ? 30 : 120, why }
}

export async function propose(input, history, api, language = 'es') {
  const tr = translator(language)
  requireSafe(input.task, input.target, input.why)
  const project = collectProjects(history).find((p) => p.key === projectKey(input.task))
  const record = project?.latest?.record
  // Old records predate screening. Never forward a flagged note to the model.
  const previous = record && !risk(record.step, record.next) ? record : undefined
  const fallback = stepFor(
    input.target ? { ...input, task: input.target } : input,
    previous?.done && input.target ? null : previous,
    language,
  )
  if (input.target) {
    if (input.ai) {
      try {
        const step = await api.plan(
          {
            tarea: input.target,
            proyecto: input.task,
            motivo: input.why,
            obstáculo: tr('obstacle.' + input.block),
            segundos: fallback.seconds,
            anterior:
              previous?.taskId === input.taskId
                ? { propuesta: previous.step, avanzó: previous.done }
                : undefined,
          },
          language,
        )
        if (usableStep(step, input.target)) return { ...fallback, step, source: 'openrouter' }
      } catch {}
    }
    return { ...fallback, step: fallback.step, source: input.ai ? 'fallback' : 'rules' }
  }
  if (project?.next && usableStep(project.next, input.task)) {
    return { ...fallback, step: project.next, source: 'rules' }
  }
  if (previous?.done && /presentation|slides?|presentaci|diaposit|pitch/i.test(input.task)) {
    const options = [tr('coach.example'), tr('coach.benefit'), tr('coach.closing'), tr('coach.shorten')]
    fallback.step = options[(project.advances.length - 1) % options.length]
  }
  if (input.ai) {
    try {
      const step = await api.plan(
        {
          tarea: input.task,
          motivo: input.why,
          obstáculo: tr('obstacle.' + input.block),
          segundos: fallback.seconds,
          anterior: previous && {
            avanzó: previous.done,
            siguiente: previous.next,
            propuesta: previous.step,
          },
        },
        language,
      )
      if (!usableStep(step, input.task)) return { ...fallback, source: 'fallback' }
      return { ...fallback, step, source: 'openrouter' }
    } catch {
      return { ...fallback, source: 'fallback' }
    }
  }
  return { ...fallback, source: 'rules' }
}
