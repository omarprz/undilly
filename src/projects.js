import { translator, sampleText } from './i18n.js'
// Old sessions only have a task title. Use one identity rule for the
// timeline, the resume button, and the coach, without rewriting records.
export function projectKey(task) {
  return (
    task
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[.!。]+$/u, '')
      .trim()
      .toLocaleLowerCase('es-MX') || task.trim()
  )
}
export function projectTitle(task) {
  const title = task
    .trim()
    .replace(/^(?:quiero\s+)?preparar\s+(?:una?\s+|la\s+|el\s+)?(?=presentaci[oó]n\b)/iu, '')
  return title.charAt(0).toLocaleUpperCase('es-MX') + title.slice(1)
}

export function collectProjects(history, active = null) {
  const projects = new Map()
  function get(task) {
    const key = projectKey(task)
    if (!projects.has(key))
      projects.set(key, { key, task, advances: [], pauses: [], active: null, latest: null, next: '' })
    return projects.get(key)
  }
  if (active) get(active.task).active = active
  const ordered = history
    .map((record, index) => ({ record, index }))
    .sort((a, b) => b.record.ended - a.record.ended || a.index - b.index)
  for (const item of ordered) {
    const project = get(item.record.task)
    project.latest ??= item
    if (item.record.done) project.advances.push(item)
    else project.pauses.push(item)
  }
  for (const project of projects.values()) {
    project.advances.reverse()
    project.next = project.advances.at(-1)?.record.next || ''
  }
  return [...projects.values()]
}

// Keep the original suggestion in storage. Remove coaching boilerplate
// from the timeline, without reporting an instruction as an accomplishment.
export function suggestion(text) {
  const raw = text
    .trim()
    .replace(
      /^(?:One thing at a time|Let’s make a rough draft without editing|Start with the smallest part|Mute notifications for a moment|Do what you can and rest whenever you need to|Una cosa a la vez|Hagamos una versión de prueba, sin corregir|Empieza por lo más pequeño|Silencia las notificaciones un momento|Haz solo lo que te alcance y descansa cuando quieras|Vamos a hacerlo más pequeño\. Solo 30 segundos)\.\s*/i,
      '',
    )
    .replace(/^Retoma el paso que elegiste la última vez\.\s*/i, '')
  const action = raw.replace(/^[^.!?]*(?:respirar|relaja)[^.!?]*[.!?]\s*(?:después,?\s*)?(?=\S)/iu, '')
  return action.charAt(0).toLocaleUpperCase('es-MX') + action.slice(1)
}

// A goal exists as soon as its first task is scheduled, even before the first win.
export function goals(state) {
  const list = collectProjects(state.history, state.active)
  const byKey = new Map(list.map((p) => [p.key, p]))
  for (const task of state.tasks) {
    const key = projectKey(task.project)
    if (!byKey.has(key))
      byKey.set(key, {
        key,
        task: task.project,
        advances: [],
        pauses: [],
        active: null,
        latest: null,
        next: '',
      })
  }
  for (const goal of byKey.values()) {
    goal.sample = state.tasks.find((t) => t.sample && projectKey(t.project) === goal.key)?.sample
    goal.reached = state.reached?.find((g) => projectKey(g.task) === goal.key)?.at
    goal.pending = state.tasks
      .filter((t) => !t.completed && projectKey(t.project) === goal.key)
      .sort((a, b) => a.due - b.due)
    const first = goal.active?.taskId || goal.advances.at(-1)?.record.nextTaskId
    const pos = goal.pending.findIndex((t) => t.id === first)
    if (pos > 0) goal.pending.unshift(...goal.pending.splice(pos, 1))
    if (goal.advances.at(-1)?.record.nextTaskId) goal.next = ''
  }
  return [...byKey.values()]
}
export function trail(goal, tr = translator()) {
  const steps = goal.advances.map(({ record, index }) => ({
    kind: 'done',
    index,
    title: sampleText(record.progress || suggestion(record.step), record.completedTask && goal.sample, tr),
    time: record.ended,
    label: record.completedTask
      ? tr('history.complete')
      : record.progress
        ? tr('finish.saved')
        : tr('history.suggestion'),
  }))
  if (goal.active && !goal.active.taskId)
    steps.push({ kind: 'active', title: goal.active.step, label: tr('history.active') })
  for (const t of goal.pending) {
    const running = goal.active?.taskId === t.id
    steps.push({
      kind: running ? 'active' : 'task',
      id: t.id,
      title: sampleText(t.title, t.sample, tr),
      time: t.due,
      label: running ? tr('history.active') : tr('map.pendingTask'),
    })
  }
  const current = goal.advances.length
  if (!goal.reached && steps.length === current)
    steps.push({ kind: 'new', label: tr('history.next'), title: goal.next || tr('map.nextQuestion') })
  return { steps, current: goal.reached ? steps.length : current }
}
