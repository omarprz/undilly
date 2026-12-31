import { randomUUID } from 'node:crypto'
import { projectKey } from './projects.js'
function check(ok, status = 400) {
  if (!ok) throw Object.assign(Error('task'), { status })
}
function validateDate(due, now) {
  check(Number.isSafeInteger(due) && due > now && due < now + 10 * 366 * 86400000, 422)
}
export function newTask(title, project, due, now = Date.now()) {
  validateDate(due, now)
  return {
    id: randomUUID(),
    title,
    project: project || title,
    due,
    base: now,
    created: now,
    completed: null,
    snooze: null,
  }
}
export function updateTask(state, data, now = Date.now()) {
  const tasks = [...state.tasks]
  const index = tasks.findIndex((t) => t.id === data.taskId)
  const t = tasks[index]
  check(t && !t.completed, 409)
  if (data.action === 'complete') {
    const record = {
      id: randomUUID(),
      task: t.project,
      step: t.title,
      progress: t.title,
      done: true,
      ended: now,
      why: '',
      block: 'lost',
      next: '',
      completedTask: t.id,
    }
    tasks[index] = { ...t, completed: now, snooze: null }
    return {
      tasks,
      history: [record, ...state.history],
      active: state.active?.taskId === t.id ? null : state.active,
    }
  }
  if (data.action === 'later') {
    tasks[index] = { ...t, snooze: now + 30 * 60000 }
  } else {
    check(data.action === 'move')
    validateDate(data.due, now)
    tasks[index] = { ...t, due: data.due, base: now, snooze: null }
  }
  return { tasks }
}
export function forProject(tasks, project) {
  return tasks
    .filter((t) => !t.completed && projectKey(t.project) === projectKey(project))
    .sort((a, b) => a.due - b.due)
}
