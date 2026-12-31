import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newTask, updateTask } from '../src/tasks.js'
import { reminder, hintMinutes } from '../src/schedule.js'
import { pushStore, dispatch } from '../src/push.js'
import { dialogue } from '../src/dialogue.js'
const min = 60000,
  hr = 60 * min,
  day = 24 * hr
const now = 1700000000000
const task = newTask('Terminar presentación', 'Ventas', now + 30 * min, now)
test('Plazo corto, insistencia, posponer y reprogramar', () => {
  assert.throws(() => newTask('A', 'B', now, now))
  assert.equal(hintMinutes('en media hora'), 30)
  assert.equal(hintMinutes('para dentro de 3 días'), 4320)
  assert.equal(hintMinutes('en 30 minutos'), 30)
  assert.equal(reminder(task, task.due - 1), null)
  for (const gap of [0, 30 * min, hr, 90 * min, 2 * hr, 4 * hr, day, 2 * day])
    assert.equal(reminder(task, task.due + gap), task.due + gap)
  const state = { history: [], tasks: [task] }
  const later = updateTask(state, { action: 'later', taskId: task.id }, task.due + min).tasks[0]
  assert.equal(reminder(later, task.due + 30 * min), null)
  assert.equal(reminder(later, task.due + 31 * min), later.snooze)
  const moved = updateTask(state, { action: 'move', taskId: task.id, due: now + 4 * day }, now).tasks[0]
  assert.equal(reminder(moved, now + day), now + day)
  assert.equal(reminder(moved, now + 2 * day), now + 2 * day)
  assert.equal(reminder(moved, moved.due - hr), moved.due - hr)
  const hours = newTask('A', 'B', now + 4 * hr, now)
  assert.equal(reminder(hours, now + 2 * hr), now + 2 * hr)
})
test('Al terminar se cierra su sesión, se conserva el proyecto y cesan los avisos', () => {
  const state = { history: [], tasks: [task], active: { taskId: task.id } }
  const update = { action: 'complete', taskId: task.id }
  const done = updateTask(state, update, now + hr)
  assert.equal(done.active, null)
  assert.equal(reminder(done.tasks[0], now + day), null)
  assert.equal(done.history[0].task, 'Ventas')
  assert.equal(done.history[0].completedTask, task.id)
  assert.throws(() => updateTask(done, update, now + day))
})
test('Entrega simulada de push sin duplicar, sin contenido de la tarea y con baja', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'push-undilly-'))
  const push = pushStore(directory)
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/mock',
    keys: { auth: 'a'.repeat(22), p256dh: push.keys() },
  }
  assert.throws(() => push.subscribe({ ...subscription, endpoint: 'http://localhost/' }))
  push.subscribe(subscription)
  const sent = []
  const send = async (sub, data) => sent.push(JSON.parse(data))
  writeFileSync(join(directory, 'sessions.json'), JSON.stringify({ tasks: [task] }))
  for (const gap of [-1, 0, 1, 30 * min]) await dispatch(directory, send, task.due + gap)
  assert.deepEqual(
    sent.map((x) => x.at),
    [task.due, task.due + 30 * min],
  )
  assert.equal(JSON.stringify(sent).includes(task.title), false)
  push.subscribe(subscription, true)
  await dispatch(directory, send, task.due + day)
  assert.equal(sent.length, 2)
})
test('El diálogo funciona con guía básica si falla el servicio', async () => {
  const result = await dialogue({}, [{ role: 'user', content: 'Una presentación' }], '')
  assert.equal(result.local, true)
  assert.match(result.reply, /presentación/)
})

test('Separa el plazo de la decisión incluso si el modelo propone guardar el plazo', async () => {
  const api = { chat: async () => ({ reply: '¿La guardamos?', step: 'Guardar plazo de 30 minutos' }) }
  const turns = [{ role: 'user', content: 'Ya decidí terminar la presentación en 30 minutos.' }]
  const result = await dialogue(api, turns, '')
  assert.equal(result.step, 'Terminar la presentación')
  assert.equal(result.local, false)
})

test('Completar una tarea mantiene los avances anteriores de otros proyectos', () => {
  const history = Array.from({ length: 70 }, (_, index) => ({
    id: String(index),
    task: 'Leer',
    ended: now - index,
    done: true,
  }))
  const result = updateTask({ tasks: [task], history }, { action: 'complete', taskId: task.id }, now + hr)
  assert.deepEqual(result.history.slice(1), history)
})

test('Una duda sobre cómo empezar no sustituye a la acción concreta del asistente', async () => {
  const api = {
    chat: async () => ({ reply: 'Empecemos por una foto.', step: 'Tomar una foto del primer producto' }),
  }
  const turns = [
    { role: 'user', content: 'Quiero vender mis 10 productos en línea y no sé por dónde empezar.' },
  ]
  assert.equal((await dialogue(api, turns, '')).step, 'Tomar una foto del primer producto')
  assert.equal((await dialogue({}, turns, '')).step, '')
})
