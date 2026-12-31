import { invalidOutput, requireSafe, risk, refused } from './safety.js'
import { collectProjects, projectKey } from './projects.js'
export const obstacles = {
  lost: 'No sé por dónde empezar',
  perfect: 'Quiero que salga perfecto',
  distracted: 'Me distraigo',
  tired: 'Tengo poca energía',
}
// The UI owns the countdown. A generated suggestion must not start a second one.
export function usableStep(step, task) {
  if (typeof step !== 'string' || !step.trim() || step.length > 160 || invalidOutput(step) || refused(step))
    return false
  if (
    /\b(?:minutos?|segundos|un segundo|horas?|mins?|segs?)\b|\b\d+\s*(?:h|m|s|min|seg|segundo)\b|\b\d{1,2}:\d{2}\b/i.test(
      step,
    )
  )
    return false
  return !/\b(?:respir\w*|medita\w*|relaja\w*)\b/i.test(step) || /respir|medita|relaja/i.test(task)
}
export function stepFor({ task, why, block }, previous) {
  const resume = previous?.done && previous.next
  let step = 'Escribe una frase que diga qué quedaría hecho al terminar. Haz el primer gesto de esa tarea.'
  const actions = [
    [
      /presentaci.*(?:comercial|proyecto|ventas)|pitch/i,
      'Escribe en la primera diapositiva una frase que diga qué problema resuelve tu proyecto.',
    ],
    [/presentaci|diaposit/i, 'Abre una diapositiva en blanco y escribe la idea que quieres que recuerden.'],
    [
      /tesis|estudi|examen|curso|inglés|leer|libro/i,
      'Abre el material y convierte el primer subtítulo en una pregunta. Intenta responderla en una línea.',
    ],
    [
      /video|vídeo|grabar|podcast|reel/i,
      'Graba una toma de diez segundos contando a quién quieres ayudar. Guárdala en privado.',
    ],
    [/gimnasio|correr|caminar|ejercicio|entrenar/i, 'Ponte los tenis y deja lista una botella de agua.'],
    [/ordenar|lavar|limpiar|casa|cuarto/i, 'Elige una superficie pequeña y guarda solo tres objetos.'],
    [
      /correo|mensaje|propuesta|cliente/i,
      'Abre un borrador y escribe una frase con lo que quieres pedir. Déjalo sin enviar.',
    ],
    [
      /programar|código|app\b|web|negocio|proyecto|idea|undilly/i,
      'Escribe un ejemplo de lo que una persona podrá hacer con tu proyecto.',
    ],
    [
      /escribir|informe|redactar|artículo|documento|reporte/i,
      'Abre el documento y escribe una primera frase, aunque sea incompleta.',
    ],
  ]
  for (const [match, action] of actions)
    if (match.test(task)) {
      step = action
      break
    }
  if (resume && usableStep(resume, task)) step = 'Retoma el paso que elegiste la última vez. ' + resume
  const smaller = previous?.done === false
  if (smaller && /presentaci|diaposit|pitch/i.test(task))
    step = 'Escribe un título provisional en la primera diapositiva.'
  const intro = smaller
    ? 'Empieza por lo más pequeño. '
    : {
        lost: 'Una cosa a la vez. ',
        perfect: 'Hagamos una versión de prueba, sin corregir. ',
        distracted: 'Silencia las notificaciones un momento. ',
        tired: 'Haz solo lo que te alcance y descansa cuando quieras. ',
      }[block]
  return { step: intro + step, seconds: smaller ? 30 : 120, why }
}

export async function propose(input, history, api) {
  requireSafe(input.task, input.target, input.why)
  const project = collectProjects(history).find((p) => p.key === projectKey(input.task))
  const record = project?.latest?.record
  // Old records predate screening. Never forward a flagged note to the model.
  const previous = record && !risk(record.step, record.next) ? record : undefined
  const fallback = stepFor(
    input.target ? { ...input, task: input.target } : input,
    previous?.done && input.target ? null : previous,
  )
  if (input.target) {
    if (input.ai) {
      try {
        const step = await api.plan({
          tarea: input.target,
          proyecto: input.task,
          motivo: input.why,
          obstáculo: obstacles[input.block],
          segundos: fallback.seconds,
          anterior:
            previous?.taskId === input.taskId
              ? { propuesta: previous.step, avanzó: previous.done }
              : undefined,
        })
        if (usableStep(step, input.target)) return { ...fallback, step, source: 'openrouter' }
      } catch {}
    }
    return { ...fallback, step: fallback.step, source: input.ai ? 'fallback' : 'rules' }
  }
  if (project?.next && usableStep(project.next, input.task)) {
    return { ...fallback, step: project.next, source: 'rules' }
  }
  if (previous?.done && /presentaci|diaposit|pitch/i.test(input.task)) {
    const options = [
      'Elige una idea de tu esquema y escribe un ejemplo para ilustrarla.',
      'Añade una frase sobre cómo tu proyecto ayuda al cliente.',
      'Escribe una pregunta para cerrar tu presentación.',
      'Revisa una diapositiva y acorta el texto a una sola idea.',
    ]
    fallback.step = options[(project.advances.length - 1) % options.length]
  }
  if (input.ai) {
    try {
      const step = await api.plan({
        tarea: input.task,
        motivo: input.why,
        obstáculo: obstacles[input.block],
        segundos: fallback.seconds,
        anterior: previous && {
          avanzó: previous.done,
          siguiente: previous.next,
          propuesta: previous.step,
        },
      })
      if (!usableStep(step, input.task)) return { ...fallback, source: 'fallback' }
      return { ...fallback, step, source: 'openrouter' }
    } catch {
      return { ...fallback, source: 'fallback' }
    }
  }
  return { ...fallback, source: 'rules' }
}
