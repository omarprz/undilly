import { projectTitle, projectKey } from './projects.js'
import { reminder } from './schedule.js'
const icons = {
  calendar: 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6',
  add: 'M12 5v14M5 12h14',
  chat: 'M6 18 3 21V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H6ZM8 10h.1m4 0h.1m4 0h.1',
  bell: 'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20q2 2 4 0',
  go: 'm9 6 6 6-6 6',
  check: 'M5 12l4 4L19 6',
  clock: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
}
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>'
export const fmt = (ms) =>
  new Date(ms).toLocaleString('es-MX', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
export function dateValue(ms) {
  const d = new Date(ms)
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function deadline() {
  const quick = [
    [30, '30 min'],
    [60, '1 hora'],
    [180, '3 horas'],
  ]
  const periods = [
    [9, 'Mañana'],
    [15, 'Tarde'],
    [21, 'Noche'],
  ]
  return (
    '<div id="deadline" role="group" aria-labelledby="deadlineTitle"><span id="deadlineTitle">¿Para cuándo la tendrás lista?</span><div class="row">' +
    quick
      .map(
        ([n, label]) =>
          '<button class="chip" data-do="preset" data-min="' +
          n +
          '" aria-pressed="false">' +
          label +
          '</button>',
      )
      .join('') +
    '<button class="chip" data-do="tomorrow" aria-pressed="false" aria-controls="periods">Mañana</button>' +
    '<button class="chip" data-do="customDue" aria-pressed="false" aria-expanded="false" aria-controls="customFields">' +
    icon('calendar') +
    'Personalizado</button></div>' +
    '<div id="customFields" hidden><label for="due">Fecha</label><input id="due" type="date"></div>' +
    '<div id="periods" hidden role="group" aria-labelledby="periodLabel"><span id="periodLabel">¿En qué momento del día?</span><div class="slots">' +
    periods
      .map(
        ([hour, label]) =>
          '<button data-do="period" data-hour="' +
          hour +
          '" aria-pressed="false">' +
          label +
          '<small>' +
          (hour % 12) +
          ':00 ' +
          (hour < 12 ? 'a. m.' : 'p. m.') +
          '</small></button>',
      )
      .join('') +
    '</div></div><small id="dateHint" role="status"></small></div>'
  )
}
export function workspace({ esc, label, btn }) {
  function dashboard(state, projects) {
    const open = state.tasks.filter((t) => !t.completed && !t.sample).sort((a, b) => a.due - b.due)
    const done = state.tasks.filter((t) => t.completed && !t.sample).sort((a, b) => b.completed - a.completed)
    const samples = [...new Map(state.tasks.filter((t) => t.sample).map((t) => [t.sample, t.project]))]
    const p = projects.find((g) => !samples.some(([, name]) => projectKey(name) === g.key))
    const a = state.active
    const recent =
      p &&
      !state.reached?.some((g) => projectKey(g.task) === p.key) &&
      !a &&
      !open.some((t) => projectKey(t.project) === p.key) &&
      !p.latest?.record.completedTask
    const rows = open
      .map(
        (t) =>
          '<button class="todo" data-do="review" data-id="' +
          esc(t.id) +
          '"><span class="ring"></span><span>' +
          esc(t.title) +
          '<small class="' +
          (t.due <= Date.now() ? 'late' : '') +
          '">' +
          (t.due <= Date.now() ? 'Venció · ' : '') +
          fmt(t.due) +
          (t.project === t.title ? '' : ' · ' + esc(projectTitle(t.project))) +
          '</small></span>' +
          icon('go') +
          '</button>',
      )
      .join('')
    return (
      '<div class="line">' +
      label(state.space.owner ? 'Mi espacio' : 'Mi demo') +
      '<button class="minor" data-do="alerts">' +
      icon('bell') +
      ' Avisos</button></div>' +
      '<h1>Mis <em>tareas.</em></h1>' +
      '<div class="launch"><button class="primary" data-do="newTask">' +
      icon('add') +
      'Nueva tarea</button><button class="outline" data-do="chat">' +
      icon('chat') +
      'Hablar con Undilly</button></div>' +
      (a
        ? '<button class="recent" data-do="focus"><span><small>Sesión en curso · Volver</small>' +
          esc(a.target || projectTitle(a.task)) +
          '</span>' +
          icon('go') +
          '</button>'
        : '') +
      (open.length
        ? '<div class="line sectionTitle"><b>Pendientes</b><span>' + open.length + '</span></div>' + rows
        : !a && !recent && !samples.length
          ? '<div class="emptyTodo"><b>' +
            (done.length ? 'Estás al día' : '¿Por dónde empiezo?') +
            '</b><p>' +
            (done.length
              ? 'Aquí aparecerá tu próxima tarea.'
              : 'Si ya tienes algo en mente, crea una tarea. Si te cuesta decidir, cuéntame qué quieres lograr.') +
            '</p>' +
            (!state.space.owner && !state.history.length && !done.length
              ? btn('examples', 'Explorar una meta de ejemplo', 'chip') +
                '<p>Esta demo se borra tras 7 días sin uso.</p>'
              : '') +
            '</div>'
          : '') +
      (recent
        ? '<div class="sectionTitle">Última meta</div><button class="recent" data-do="resume' +
          p.latest.index +
          '"><span><small>' +
          p.advances.length +
          (p.advances.length === 1 ? ' avance' : ' avances') +
          ' · Retomar</small>' +
          esc(projectTitle(p.task)) +
          '</span>' +
          icon('go') +
          '</button>'
        : '') +
      (done.length
        ? '<details class="finished"><summary>Completadas · ' +
          done.length +
          '</summary>' +
          done
            .map(
              (t) =>
                '<div>' +
                icon('check') +
                '<span>' +
                esc(t.title) +
                '<small>' +
                fmt(t.completed) +
                '</small></span></div>',
            )
            .join('') +
          '</details>'
        : '') +
      (samples.length
        ? '<section class="sampleGoals"><b>' +
          (samples.length === 1 ? 'Meta de ejemplo' : 'Metas de ejemplo') +
          '</b><small>Avances simulados · Sin avisos</small>' +
          samples
            .map(
              ([id, name]) =>
                '<button data-do="sampleGoal" data-sample="' +
                esc(id) +
                '"><span>' +
                esc(name) +
                '</span>' +
                icon('go') +
                '</button>',
            )
            .join('') +
          (samples.some(([id]) => id === 'cv') ? '' : btn('examples', 'Explorar el ejemplo del CV', 'chip')) +
          '</section>'
        : '') +
      '<button class="secondary purpose" data-do="personal">Mis motivadores</button>'
    )
  }
  function taskMotive() {
    return '<details class="taskMotive"><summary>Motivo de esta tarea <small>· Opcional</small></summary><label for="taskMotive">¿Por qué te importa?</label><textarea id="taskMotive" rows="2" maxlength="240" placeholder="Ej. Quiero caminar con mi hermana los domingos"></textarea><small>Si lo dejas vacío, usaré los motivadores de tu perfil.</small></details>'
  }
  function tip(id, question, copy) {
    return (
      '<button type="button" class="hintToggle" data-do="tip" aria-controls="' +
      id +
      '" aria-expanded="false" aria-label="' +
      question +
      '">?</button></div><div role="note" class="fieldTip" id="' +
      id +
      '" hidden>' +
      copy +
      '</div>'
    )
  }
  function form(model, tasks, projects) {
    const names = new Map()
    if (model.project) names.set(projectKey(model.project), model.project)
    for (const p of projects) names.set(p.key, p.task)
    for (const t of tasks) names.set(projectKey(t.project), t.project)
    return (
      label(model.move ? 'Cambiar fecha' : 'Nueva tarea') +
      '<h1>' +
      (model.move ? 'Otra <em>fecha.</em>' : 'Mi siguiente <em>paso.</em>') +
      '</h1>' +
      (model.move
        ? quoteTitle(model.title)
        : '<div class="fieldCaption"><label for="task">¿Qué vas a hacer?</label>' +
          tip(
            'taskTip',
            'Cómo definir una tarea medible',
            'Elige una acción que puedas terminar en el tiempo disponible. ¿Cómo sabrás que la hiciste? Por ejemplo, «Tomar 3 fotos del primer producto».',
          ) +
          '<textarea rows="2" maxlength="160" id="task" aria-describedby="taskTip" placeholder="Ej. Tomar 3 fotos de un producto">' +
          esc(model.title) +
          '</textarea>' +
          (names.size
            ? '<label for="group">Meta</label><select id="group"><option value="">Nueva meta</option>' +
              [...names.values()]
                .map(
                  (n) =>
                    '<option value="' +
                    esc(n) +
                    '" ' +
                    (projectKey(n) === projectKey(model.project) ? 'selected' : '') +
                    '>' +
                    (tasks.some((t) => t.sample && t.project === n) ? 'Ejemplo · ' : '') +
                    esc(projectTitle(n)) +
                    '</option>',
                )
                .join('') +
              '</select>'
            : '') +
          '<div id="goalField" ' +
          (model.project ? 'hidden' : '') +
          '><div class="fieldCaption"><label for="goalName">Nombre de la meta <small>· Opcional</small></label>' +
          tip(
            'goalTip',
            'Cómo definir una meta medible y alcanzable',
            'Define cuánto quieres lograr y para cuándo. Elige algo alcanzable con tu tiempo y recursos. Por ejemplo, «Caminar 20 minutos 3 veces por semana durante un mes».',
          ) +
          '<input id="goalName" aria-describedby="goalTip" maxlength="160" placeholder="Ej. Publicar 10 productos para el 31 de julio"><small>Si lo dejas vacío, la tarea será tu meta.</small></div>') +
      (model.move ? '' : taskMotive()) +
      deadline() +
      btn('saveTask', model.move ? 'Guardar fecha' : 'Guardar tarea') +
      btn('leaveForm', 'Volver', 'secondary')
    )
  }
  const quoteTitle = (s) => '<div class="card">' + esc(s) + '</div>'
  function review(t, active, goal) {
    const now = Date.now()
    return (
      label(t.sample ? 'Tarea de ejemplo' : reminder(t) ? 'Seguimiento' : 'Mi tarea') +
      '<h1 class="projectTitle">' +
      esc(t.title) +
      '</h1>' +
      (t.title !== t.project ? '<p class="subproject">' + esc(projectTitle(t.project)) + '</p>' : '') +
      '<div class="timing">' +
      icon('clock') +
      (t.due <= now ? 'Venció el ' : 'Para el ') +
      fmt(t.due) +
      '</div>' +
      (t.snooze > now ? '<p class="snoozed">Próximo aviso · ' + fmt(t.snooze) + '</p>' : '') +
      '<button class="taskReason" data-do="editMotive"><span><b>' +
      (t.motive ? 'Motivo de esta tarea' : goal ? 'Mis motivadores' : 'Agregar un motivo') +
      '</b>' +
      esc(t.motive || goal || '') +
      '</span>' +
      icon('go') +
      '</button>' +
      btn('complete', 'Marcar como completada') +
      '<div class="launch">' +
      (active
        ? btn('focus', active.taskId === t.id ? 'Volver a mi sesión' : 'Ver otra sesión en curso', 'outline')
        : btn('work', 'Empezar', 'outline')) +
      btn('talkTask', 'Hablar con Undilly', 'outline') +
      '</div>' +
      '<div class="row taskTools">' +
      (t.sample ? '' : btn('later', 'Recordar en 30 min', 'chip')) +
      btn('move', 'Cambiar fecha', 'chip') +
      '</div>' +
      btn('home', 'Ver mis tareas', 'secondary')
    )
  }
  function chatBox(chat, voice, listen, active) {
    const lines = chat.turns
    const crisis = chat.guard?.guard === 'crisis'
    const voiceReady = voice && listen
    const back = { home: 'Mis tareas', history: 'Mis metas', review: 'Mi tarea', focus: 'Mi paso' }[
      chat.origin
    ]
    const opening = chat.adjustId
      ? '¿Qué te gustaría cambiar de este paso?'
      : chat.title
        ? '¿Qué te está frenando en esta tarea?'
        : chat.project
          ? '¿En qué te gustaría avanzar con esta meta?'
          : '¿Qué te gustaría lograr y qué se te está haciendo difícil?'
    const context = chat.title || (chat.project ? projectTitle(chat.project) : '')
    const top =
      '<div class="line chatTop">' +
      btn('exitChat', '← ' + back, 'minor') +
      (lines.length || chat.guard ? btn('restartChat', 'Nueva charla', 'minor') : '') +
      '</div>'
    if (crisis)
      return (
        top +
        '<h1>Estoy contigo<em>.</em></h1><p class="support" role="alert">' +
        esc(chat.guard.reply) +
        '</p>'
      )
    return (
      top +
      '<h1>' +
      (chat.adjustId ? 'Ajustemos el paso' : active ? 'Hablemos' : 'Chatea') +
      '<em>.</em></h1>' +
      '<div class="modeSwitch" role="group" aria-label="Cómo conversar">' +
      '<button data-do="writeChat" aria-pressed="' +
      !active +
      '">' +
      icon('chat') +
      'Escribe</button>' +
      '<button data-do="startVoice" aria-pressed="' +
      active +
      '" aria-describedby="voiceNote"' +
      (voiceReady ? '' : ' disabled') +
      '>' +
      icon('mic') +
      'Conversa con Undilly</button></div>' +
      '<small id="voiceNote">' +
      (!voiceReady
        ? 'La voz no está disponible ahora. Puedes escribir.'
        : active
          ? 'Puedes volver a escribir sin perder el hilo.'
          : 'En voz, Undilly recibe tu mensaje al hacer una pausa.') +
      '</small>' +
      (context ? '<p class="subproject">' + esc(context) + '</p>' : '') +
      (chat.adjustId
        ? '<div class="currentStep"><small>Paso actual</small>' + esc(chat.original) + '</div>'
        : '') +
      '<div id="thread" role="log">' +
      (lines.length || chat.guard ? '' : '<p>' + opening + '</p>') +
      lines.map((t) => '<p class="' + t.role + '">' + esc(t.content) + '</p>').join('') +
      '</div>' +
      (chat.guard ? '<p role="alert">' + esc(chat.guard.reply) + '</p>' : '') +
      (chat.local && !chat.guard ? '<small>Guía básica disponible. Puedes seguir escribiendo.</small>' : '') +
      (chat.adjustId && chat.step
        ? '<div class="stepOffer">' +
          (lines.at(-1)?.content.trim() === chat.step.trim()
            ? ''
            : '<small>Paso propuesto</small><b>' + esc(chat.step) + '</b>') +
          btn('applyStep', 'Usar este paso') +
          '</div>'
        : '') +
      (active
        ? '<section id="callBar"><div class="liveLabel"><span class="voiceWave" aria-hidden="true">' +
          '<i></i>'.repeat(7) +
          '</span><b id="callStatus" role="status">Preparando…</b></div><div class="callButtons"><button class="outline" id="callAction" data-do="callControl" hidden>Pausar</button>' +
          btn('hangup', 'Terminar voz', 'hangup') +
          '</div></section>'
        : '<div class="writeBox"><textarea aria-label="Escribe tu mensaje" id="thought" maxlength="320" rows="2" placeholder="Escribe tu mensaje…">' +
          esc(chat.text) +
          '</textarea><button class="sendText" data-do="send" aria-label="Enviar" title="Enviar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div>') +
      (chat.adjustId || chat.guard
        ? ''
        : chat.step
          ? '<div class="proposal"><small>Tu siguiente paso</small><b>' +
            esc(chat.step) +
            '</b>' +
            btn('convert', 'Editar y crear tarea', 'minor') +
            '</div>'
          : btn('convert', chat.taskId ? 'Crear otra tarea' : 'Ya sé qué tarea crear', 'secondary'))
    )
  }
  return { dashboard, form, review, chatBox, taskMotive }
}
