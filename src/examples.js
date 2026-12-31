import { translator } from './i18n.js'
import { randomUUID } from 'node:crypto'
import { newTask } from './tasks.js'
import { projectKey, goals } from './projects.js'

const tr = translator()
const project = tr('example.goal')
const sample = 'cv'
const hour = 3600000
// Hours relative to opening the example. The first six steps reveal the island.
// Visitors can finish the three applications themselves on the forest map.
const plan = [
  [-80, tr('example.role')],
  [-79, tr('example.search')],
  [-56, tr('example.requirements')],
  [-55, tr('example.update')],
  [-32, tr('example.complaint')],
  [-31, tr('example.review')],
  [-8, tr('example.pdf')],
  [16, tr('example.hotel')],
  [40, tr('example.store')],
  [64, tr('example.clinic')],
]

export function examples(state, now = Date.now()) {
  if (goals(state).some((g) => g.sample === sample || g.key === projectKey(project)))
    return { tasks: state.tasks, history: state.history }

  const history = [...state.history]
  const tasks = plan.map(([offset, title]) => {
    const due = now + offset * hour
    const task = { ...newTask(title, project, due, now - 81 * hour), sample }
    if (offset < 0) {
      task.completed = due
      history.push({
        id: randomUUID(),
        task: project,
        step: title,
        progress: title,
        done: true,
        ended: due,
        why: '',
        block: 'lost',
        next: '',
        completedTask: task.id,
        sample,
      })
    }
    return task
  })
  return { tasks: [...state.tasks, ...tasks], history: history.sort((a, b) => b.ended - a.ended) }
}
