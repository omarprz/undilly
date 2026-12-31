import { randomUUID } from 'node:crypto'
import { newTask } from './tasks.js'
import { projectKey, goals } from './projects.js'

const project = 'Enviar mi CV a 3 vacantes en 7 días'
const sample = 'cv'
const hour = 3600000
// Hours relative to opening the example. The first six steps reveal the island.
// Visitors can finish the three applications themselves on the forest map.
const plan = [
  [-80, 'Elegir el puesto que busco y mi horario ideal'],
  [-79, 'Guardar 3 vacantes de atención al cliente que se ajusten a mi horario'],
  [-56, 'Anotar qué requisitos se repiten en las 3 ofertas'],
  [-55, 'Actualizar mi último empleo y mis datos de contacto'],
  [-32, 'Añadir al CV un ejemplo de cómo resolví una queja'],
  [-31, 'Pedirle a una amiga que revise mi CV'],
  [-8, 'Corregir el CV y guardar la versión final en PDF'],
  [16, 'Enviar mi CV a la vacante de recepción en el hotel'],
  [40, 'Postularme al puesto de atención por chat en la tienda'],
  [64, 'Enviar mi CV a la vacante de servicio al cliente en la clínica'],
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
