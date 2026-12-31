import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gateway } from '../src/gateway.js'
import { propose } from '../src/coach.js'
import { createApp } from '../src/server.js'

const sample = { task: 'Grabar un video', block: 'perfect', why: 'Compartir lo que sé' }
test('El agente adapta la primera acción al bloqueo y recupera el siguiente paso', async () => {
  const a = await propose(sample, [], null)
  assert.match(a.step, /sin corregir.*toma/)
  const b = await propose(sample, [{ ...sample, done: false }], null)
  assert.equal(b.seconds, 30)
  const c = await propose(sample, [{ ...sample, done: true, next: 'Grabar el cierre' }], null)
  assert.match(c.step, /Grabar el cierre/)
  const second = await propose(sample, [{ ...sample, done: true, next: 'Armar el segundo ejemplo' }], null)
  assert.match(second.step, /segundo ejemplo/)
})
test('Si falla el modelo, el plan muestra que se usaron reglas', async () => {
  assert.equal(
    (
      await propose({ ...sample, ai: true }, [], {
        plan: async () => {
          throw Error()
        },
      })
    ).source,
    'fallback',
  )
})
test('Sin Sprite, jamás se contacta un proveedor', async () => {
  const g = gateway(undefined, () => assert.fail())
  assert.equal((await g.info()).status, 'local')
  await assert.rejects(g.speak('hola'), /missing/)
})
for (const [version, base] of [
  ['1', 'https://api.sprites.dev/v1/gateway'],
  ['2', 'http://sprite.internal/v1/gateway'],
]) {
  test('Contrato simulado de Sprites ' + version + ' · solo gateway, sin credenciales', async () => {
    const calls = []
    const g = gateway(version, async (url, opt) => {
      calls.push(url)
      if (url === base + '/list')
        return Response.json({
          connections: [
            {
              provider: 'custom_api',
              upstream_host: 'openrouter.ai',
              gateway_base_url: base + '/custom_api/01',
            },
            { provider: 'deepgram', gateway_base_url: base + '/deepgram/02' },
            version === '1'
              ? { provider: 'elevenlabs', connection_id: '03' }
              : {
                  provider: 'custom_api',
                  upstream_host: 'api.elevenlabs.io',
                  gateway_base_url: base + '/custom_api/03',
                },
            {
              provider: 'custom_api',
              upstream_host: 'other.net',
              gateway_base_url: base + '/custom_api/04',
            },
            { provider: 'openrouter', gateway_base_url: 'https://example.org' },
          ],
        })
      assert.deepEqual(Object.keys(opt.headers), ['Content-Type'])
      assert.equal(opt.redirect, 'error')
      if (url.includes('chat/completions'))
        return Response.json({ choices: [{ message: { content: 'Escribe una palabra.' } }] })
      if (url.endsWith('/audio/transcriptions')) {
        assert.equal(url, base + '/custom_api/01/api/v1/audio/transcriptions')
        const data = JSON.parse(opt.body)
        assert.equal(data.language, 'es')
        assert.deepEqual(data.input_audio, { data: 'YWJj', format: 'webm' })
        return Response.json({ text: 'Mi idea' })
      }
      return Response.json({ audio_base64: 'AAA', alignment: { characters: ['A'] } })
    })
    assert.deepEqual((await g.info()).connected, ['openrouter', 'elevenlabs'])
    assert.equal((await propose({ ...sample, ai: true }, [], g)).source, 'openrouter')
    assert.equal(calls[1], base + '/custom_api/01/api/v1/chat/completions')
    assert.equal(await g.listen(Buffer.from('abc'), 'audio/webm'), 'Mi idea')
    assert.deepEqual((await g.speak('A')).times.characters, ['A'])
    if (!process.env.UNDILLY_VOICE)
      assert.ok(calls[3].endsWith('/v1/text-to-speech/Z3Yo0ZDlF39g2TT3XYHx/with-timestamps'))
    assert.equal(calls.length, 4)
  })
}
test('Usa el conector nativo de OpenRouter si también hay una conexión personalizada', async () => {
  const root = 'http://sprite.internal/v1/gateway'
  const g = gateway('2', async (url, opt) => {
    if (url === root + '/list')
      return Response.json({
        connections: [
          { provider: 'openrouter', gateway_base_url: root + '/openrouter/native' },
          {
            provider: 'custom_api',
            base_api_url: 'https://openrouter.ai/',
            gateway_base_url: root + '/custom_api/other',
          },
        ],
      })
    assert.equal(url, root + '/openrouter/native/v1/audio/transcriptions')
    assert.equal(JSON.parse(opt.body).input_audio.format, 'm4a')
    return Response.json({ text: 'Una prueba' })
  })
  assert.equal(await g.listen(Buffer.from('audio'), 'audio/mp4'), 'Una prueba')
  await assert.rejects(g.listen(Buffer.from('abc'), 'text/html'), /format/)
})
test('El fallo de descubrimiento no se confunde con una conexión válida', async () => {
  const g = gateway('1', async () => new Response('', { status: 401 }))
  assert.equal((await g.info()).status, 'unreachable')
})
import { createHash } from 'node:crypto'
const cookies = new Map()
async function open(t, directory = mkdtempSync(join(tmpdir(), 'undilly-')), api = gateway(undefined)) {
  const server = createApp({ directory, api })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const send = async (path, body, headers = {}) => {
    const cookie = cookies.has(directory)
      ? 'undilly_' + server.address().port + '=' + cookies.get(directory)
      : ''
    const response = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'x-undilly': '1', 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    })
    const set = response.headers.get('set-cookie')
    if (set) cookies.set(directory, set.split(';')[0].split('=')[1])
    return response
  }
  return { directory, base, send, get: async () => (await send('state')).json() }
}
test('Persistencia, control de concurrencia y borrado', async (t) => {
  const { directory, send, get } = await open(t)
  const { revision } = await get()
  const plan = await (await send('plan', { ...sample, revision })).json()
  const start = { id: plan.active.id, revision: plan.revision }
  assert.equal((await send('finish', { ...start, done: true, next: '' })).status, 400)
  const [first, second] = await Promise.all([send('start', start), send('start', start)])
  assert.deepEqual([first.status, second.status].sort(), [200, 409])
  const current = await get()
  assert.equal((await (await open(t, directory)).get()).active.started, current.active.started)
  assert.equal(
    (
      await send('finish', {
        ...start,
        revision: current.revision,
        done: true,
        next: 'Editar',
        due: Date.now() + 1800000,
      })
    ).status,
    200,
  )
  const end = await get()
  assert.equal(end.history.length, 1)
  await send('reset', { revision: end.revision })
  assert.doesNotMatch(
    readFileSync(
      join(
        directory,
        'visitors',
        createHash('sha256').update(cookies.get(directory)).digest('hex'),
        'sessions.json',
      ),
      'utf8',
    ),
    /Editar|Grabar/,
  )
})
test('Privacidad, tamaño y validación de peticiones', async (t) => {
  const { base, send, get } = await open(t)
  const { revision } = await get()
  for (const path of ['/api/state', '/.data/sessions.json', '/src/server.js', '/.env']) {
    assert.equal((await fetch(base + path)).status, 403)
  }
  assert.equal(
    (await send('plan', { ...sample, revision }, { origin: 'https://unrelated.example' })).status,
    403,
  )
  assert.equal((await send('plan', { ...sample, revision, task: 'x'.repeat(6500) })).status, 413)
  assert.equal((await send('plan', { ...sample, revision, block: 'constructor' })).status, 400)
  assert.equal((await send('listen', { audio: 'test' })).status, 415)
})

test('El perfil es opcional y el borrado también elimina la meta', async (t) => {
  const { send, get } = await open(t)
  const { revision } = await get()
  const result = await send('profile', { revision, name: 'Ana', goal: 'Un cuento' })
  const changed = await result.json()
  assert.equal(changed.profile.goal, 'Un cuento')
  await send('reset', { revision: changed.revision })
  assert.deepEqual((await get()).profile, { name: '', goal: '' })
})

test('El conector nativo de Fly ya incluye /api para el chat', async () => {
  const root = 'http://sprite.internal/v1/gateway'
  const g = gateway('2', async (url) => {
    if (url === root + '/list')
      return Response.json({
        connections: [{ provider: 'openrouter', gateway_base_url: root + '/openrouter/native' }],
      })
    assert.equal(url, root + '/openrouter/native/v1/chat/completions')
    return Response.json({ choices: [{ message: { content: 'Abre una nota.' } }] })
  })
  assert.equal(await g.plan(sample), 'Abre una nota.')
})

test('Las repeticiones no duplican el consumo y el límite se conserva', async () => {
  const { voiceBudget } = await import('../src/voice-budget.js')
  const dir = mkdtempSync(join(tmpdir(), 'undilly-budget-'))
  let count = 0
  const api = {
    speak: async () => {
      count++
      return { audio: 'AQ==' }
    },
  }
  writeFileSync(join(dir, 'voice-usage.json'), JSON.stringify({ used: 2996, limit: 30000 }))
  const b = voiceBudget(dir, api)
  assert.deepEqual(b.snapshot(), { used: 2996, limit: 3000, remaining: 4 })
  const replies = await Promise.all([b.speak('Hola'), b.speak('Hola')])
  assert.equal(count, 1)
  assert.equal(replies[1].cached, true)
  await assert.rejects(b.speak('Adiós'), /budget/)
  b.clear()
  assert.equal(voiceBudget(dir, api).snapshot().remaining, 0)
})
test('La desconexión de voz no consume caracteres ni activa voz del navegador', async (t) => {
  const { send, get } = await open(t)
  const { revision } = await get()
  assert.equal((await send('speak', { revision, text: 'Hola' })).status, 503)
  assert.equal((await get()).budget.used, 0)
  assert.doesNotMatch(readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), /speechSynthesis/)
})

test('Sprites 2 identifica ElevenAgents y usa únicamente Custom API para la voz, en cualquier orden', async () => {
  const root = 'http://sprite.internal/v1/gateway'
  const agents = { provider: 'elevenlabs', gateway_base_url: root + '/elevenlabs/agents' }
  const voice = {
    provider: 'custom_api',
    upstream_host: 'api.elevenlabs.io',
    gateway_base_url: root + '/custom_api/voice',
  }
  for (const connections of [[agents], [agents, voice], [voice, agents]]) {
    const g = gateway('2', async (url, opt) => {
      if (url === root + '/list') return Response.json({ connections })
      assert.match(url, /\/custom_api\/voice\/v1\/text-to-speech\/[\w-]+\/with-timestamps$/)
      assert.equal(JSON.parse(opt.body).model_id, 'eleven_multilingual_v2')
      return Response.json({ audio_base64: 'AQ==' })
    })
    assert.equal((await g.info()).elevenLabsAgentsOnly, connections.length === 1)
    if (connections.length === 1) await assert.rejects(g.speak('Hola'), /missing/)
    else assert.equal((await g.speak('Hola')).audio, 'AQ==')
  }
})

test('Avatar y voz independientes persisten, validan el catálogo y separan las grabaciones', async (t) => {
  const calls = []
  const mock = {
    info: async () => ({ connected: ['elevenlabs'] }),
    speak: async (text, key) => {
      calls.push(key)
      return { audio: key }
    },
  }
  const { send, get, directory } = await open(t, undefined, mock)
  let state = await get()
  const initial = state.companion
  const change = async (input) => {
    const r = await send('profile', { ...input, revision: state.revision })
    assert.equal(r.status, 200)
    state = await r.json()
  }
  const speak = async () => (await send('speak', { text: 'Hola', revision: state.revision })).json()
  await change({ name: 'Ana', voice: 'chepetuber', avatar: 'classic' })
  assert.equal((await speak()).audio, 'chepetuber')
  await change({ avatar: 'mint' })
  assert.equal(state.companion.avatar.id, 'mint')
  assert.equal((await speak()).cached, true)
  await change({ voice: 'janet' })
  assert.equal(state.companion.avatar.id, 'mint')
  assert.equal((await speak()).audio, 'janet')
  await change({ goal: 'Mi proyecto' })
  assert.deepEqual((await (await open(t, directory, mock)).get()).profile, {
    name: 'Ana',
    goal: 'Mi proyecto',
    avatar: 'mint',
    voice: 'janet',
  })
  assert.deepEqual(calls, ['chepetuber', 'janet'])
  assert.equal((await get()).budget.used, 8)
  for (const bad of [{ avatar: '../other' }, { voice: 'constructor' }, { voice: ['janet'] }]) {
    assert.equal((await send('profile', { ...bad, revision: state.revision })).status, 400)
  }
  await change({ voice: null, avatar: null })
  assert.deepEqual(state.companion, initial)
  assert.equal(state.profile.name, 'Ana')
})

test('El temporizador es la única duración de las sugerencias generadas', async () => {
  const task = 'Quiero preparar una presentación comercial de mi proyecto'
  for (const invalid of [
    'Toma cinco minutos para respirar profundamente y relaja tu mente. Después, organiza tus ideas en puntos breves.',
    'Dedica 5 min a leer.',
    'Respira profundamente y relájate.',
    'Escribe durante 01:00.',
  ]) {
    const result = await propose({ task, why: '', block: 'lost', ai: true }, [], {
      plan: async () => invalid,
    })
    assert.equal(result.source, 'fallback')
    assert.equal(result.seconds, 120)
    assert.match(result.step, /problema resuelve/)
  }
  const smaller = await propose({ task, why: '', block: 'lost', ai: true }, [{ task, done: false }], {
    plan: async () => 'Toma dos minutos para pensar.',
  })
  assert.equal(smaller.seconds, 30)
  assert.match(smaller.step, /título provisional/)
})

test('El dictado envía WAV independientes sin silencios largos ni fragmentos repetidos', async () => {
  const { phrases } = await import('../public/dictation.js')
  const files = []
  const session = phrases(48000, (b) => files.push(b))
  const frames = (n, v) => {
    for (let i = 0; i < n; i++) session.push(new Float32Array(1920).fill(v))
  }
  frames(50, 0)
  assert.equal(files.length, 0)
  frames(32, 0.12)
  frames(8, 0)
  assert.equal(files.length, 1)
  frames(125, 0.1)
  session.flush()
  assert.equal(files.length, 3)
  assert.equal(
    files.reduce((n, b) => n + b.size - 44, 0),
    (5 + 32 + 4 + 125) * 640 * 2,
  )
  const data = Buffer.from(await files[0].arrayBuffer())
  assert.equal(data.toString('ascii', 0, 4), 'RIFF')
  assert.equal(data.readUInt32LE(24), 16000)
  assert.equal(data.readUInt32LE(40), data.length - 44)
})

import { collectProjects, projectTitle, suggestion } from '../src/projects.js'
test('Proyectos por título, avances cronológicos y pausas separadas', async () => {
  const task = 'Quiero preparar una presentación comercial de mi proyecto'
  const history = [
    { ...sample, task, done: false, ended: 5 },
    { ...sample, task: task.toUpperCase() + ' .', done: true, ended: 4, next: 'Ilustrar el problema' },
    { ...sample, task: 'Otro', done: true, ended: 3 },
    { ...sample, task, done: true, ended: 1 },
    { ...sample, task, done: true, ended: 2 },
  ]
  const list = collectProjects(history, { task: 'Otro' })
  assert.equal(list.length, 2)
  const project = list[1]
  assert.equal(projectTitle(project.task), 'Presentación comercial de mi proyecto')
  assert.deepEqual(
    project.advances.map((a) => a.record.ended),
    [1, 2, 4],
  )
  assert.equal(project.pauses.length, 1)
  assert.equal(project.latest.index, 0)
  const plan = await propose({ ...sample, task, ai: true }, history, null)
  assert.equal(plan.step, 'Ilustrar el problema')
  assert.equal(plan.seconds, 30)
  assert.equal(
    suggestion(
      'Toma cinco minutos para respirar profundamente y relaja tu mente. Después, organiza tus ideas en puntos breves.',
    ),
    'Organiza tus ideas en puntos breves.',
  )
})
test('Editar una nota preserva fecha, propuesta, siguiente paso y versión del historial', async (t) => {
  const { send, get, directory } = await open(t)
  const { revision } = await get()
  const plan = await (await send('plan', { ...sample, revision })).json()
  const id = plan.active.id
  const started = await (await send('start', { id, revision: plan.revision })).json()
  const end = await (
    await send('finish', {
      id,
      revision: started.revision,
      done: true,
      progress: 'Grabé',
      next: 'Editar',
      due: Date.now() + 1800000,
    })
  ).json()
  assert.equal(end.history[0].progress, 'Grabé')
  const change = { recordId: id, revision: end.revision, progress: 'Grabé dos tomas' }
  assert.equal((await send('progress', { ...change, recordId: 'desconocido' })).status, 404)
  assert.equal((await send('progress', { ...change, progress: 'a'.repeat(161) })).status, 400)
  assert.equal((await send('progress', change)).status, 200)
  assert.equal((await send('progress', change)).status, 409)
  const saved = await (await open(t, directory)).get()
  assert.deepEqual(saved.history, [{ ...end.history[0], progress: change.progress }])
})

test('Voz continua descarta silencios y chasquidos, conserva pausas breves y envía una vez', async () => {
  const { utterance } = await import('../public/dictation.js')
  const blobs = []
  const input = utterance(
    16000,
    (b) => blobs.push(b),
    () => {},
  )
  const frames = (n, level = 0) => {
    for (let i = 0; i < n; i++) input(new Float32Array(640).fill(level))
  }
  frames(50, 0.001)
  frames(2, 0.25)
  frames(50)
  assert.equal(blobs.length, 0)
  frames(16, 0.15)
  frames(23)
  frames(10, 0.2)
  frames(29)
  assert.equal(blobs.length, 0)
  frames(3)
  frames(900, 0.4)
  assert.equal(blobs.length, 1)
  assert(blobs[0].size > 32000)
})

test('El perfil se hereda al conversar y planear sin copiarlo a la tarea. Un motivo propio tiene prioridad', async (t) => {
  const motives = []
  const { send, get } = await open(t, undefined, {
    info: async () => ({ connected: ['openrouter'] }),
    chat: async (turns, project, voice, motive) => {
      motives.push(motive)
      return { reply: '¿Qué sigue?' }
    },
  })
  let state = await get()
  const save = async (path, data) => {
    const res = await send(path, { ...data, revision: state.revision })
    assert.equal(res.status, 200)
    state = await res.json()
  }
  await save('profile', { goal: 'Tiempo con mi familia' })
  await save('task', { action: 'add', title: 'Caminar', project: 'Salud', due: Date.now() + 7200000 })
  const taskId = state.tasks[0].id
  assert.equal(state.tasks[0].motive, '')
  const chat = async () =>
    assert.equal(
      (
        await send('chat', {
          taskId,
          project: 'Salud',
          turns: [{ role: 'user', content: 'Hola' }],
          revision: state.revision,
        })
      ).status,
      200,
    )
  await chat()
  await save('profile', { goal: 'Más energía' })
  await chat()
  await save('task', { action: 'motive', taskId, motive: 'Salir con mi hermana' })
  await chat()
  await save('plan', { task: 'Salud', taskId, block: 'lost' })
  assert.equal(state.active.why, 'Salir con mi hermana')
  await save('cancel', { id: state.active.id })
  await save('task', { action: 'motive', taskId, motive: '  ' })
  await chat()
  await save('plan', { task: 'Salud', taskId, block: 'lost', why: '' })
  assert.equal(state.active.why, 'Más energía')
  assert.equal(state.tasks[0].motive, '')
  assert.deepEqual(motives, ['Tiempo con mi familia', 'Más energía', 'Salir con mi hermana', 'Más energía'])
})

test('Demo compartida de solo lectura conserva uso previo y rechaza solicitudes excesivas sin sintetizar', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'undilly-limit-'))
  const file = join(dir, 'voice-usage.json')
  writeFileSync(file, JSON.stringify({ limit: 1500, used: 1483 }))
  const { get, send } = await open(t, dir, {
    info: async () => ({ connected: ['elevenlabs'] }),
    speak: async () => assert.fail('No debe generar voz'),
  })
  const { revision, budget } = await get()
  assert.deepEqual(budget, { limit: 3000, used: 1483, remaining: 750, visitor: { limit: 750, used: 0 } })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { used: 1483 })
  for (const limit of [0, 30000]) assert.equal((await send('budget', { revision, limit })).status, 405)
  assert.deepEqual(await (await send('budget')).json(), budget)
  assert.equal((await send('reset', { revision })).status, 200)
  assert.deepEqual((await get()).budget, budget)
  assert.equal((await send('hola.mp3')).status, 404)
})
test('El tope se aplica a la suma de mensajes en todo el espacio y permite seguir por escrito', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'undilly-voice-'))
  writeFileSync(join(dir, 'voice-usage.json'), JSON.stringify({ used: 2996 }))
  let calls = 0
  const { get, send } = await open(t, dir, {
    info: async () => ({ connected: ['elevenlabs'] }),
    speak: async () => {
      calls++
      return { audio: 'AQ==' }
    },
  })
  const { revision } = await get()
  const speak = (text) => send('speak', { revision, text })
  const rejected = await speak('Cinco')
  assert.equal(rejected.status, 402)
  assert.equal((await rejected.json()).budget.remaining, 4)
  assert.equal(calls, 0)
  assert.equal((await speak('Hola')).status, 200)
  assert.equal((await speak('Más')).status, 402)
  assert.equal(calls, 1)
  assert.equal((await get()).budget.remaining, 0)
  assert.equal(
    (await send('chat', { revision, turns: [{ role: 'user', content: 'Quiero salir a caminar' }] })).status,
    200,
  )
})

test('Pedir un paso más pequeño conserva la tarea y no genera pausas ni hitos', async (t) => {
  const { get, send } = await open(t)
  const post = async (path, data = {}) => {
    const s = await get()
    return send(path, { revision: s.revision, id: s.active?.id, ...data })
  }
  await post('task', { action: 'add', title: 'Pedir precios', project: 'Tienda', due: Date.now() + 600000 })
  const task = (await get()).tasks[0]
  await post('plan', { task: 'Tienda', taskId: task.id, block: 'lost' })
  await post('start')
  assert.equal((await post('finish', { done: false, next: '' })).status, 400)
  assert.equal((await post('smaller')).status, 200)
  const s = await get()
  assert.equal(s.active.seconds, 30)
  assert.equal(s.active.started, null)
  assert.equal(s.active.taskId, task.id)
  assert.deepEqual(s.history, [])
  assert.deepEqual(s.tasks, [task])
  assert.equal((await post('goal', { goal: 'Tienda', reached: true })).status, 409)
  await post('task', { action: 'complete', taskId: task.id })
  assert.equal((await post('goal', { goal: 'Tienda', reached: true })).status, 200)
  assert.equal((await get()).reached.length, 1)
  await post('task', {
    action: 'add',
    title: 'Publicar catálogo',
    project: 'Tienda',
    due: Date.now() + 600000,
  })
  assert.deepEqual((await get()).reached, [])
  assert.equal((await get()).history.length, 1)
})

test('Usa modelos independientes para la conversación y para sugerir el paso breve', async () => {
  const base = 'http://sprite.internal/v1/gateway'
  const models = []
  const g = gateway('2', async (url, opt) => {
    if (url.endsWith('/list'))
      return Response.json({
        connections: [{ provider: 'openrouter', gateway_base_url: base + '/openrouter/native' }],
      })
    const body = JSON.parse(opt.body)
    models.push(body.model)
    return Response.json({
      choices: [
        {
          message: {
            content: body.response_format
              ? JSON.stringify({ reply: '¿Qué quieres lograr?', step: '' })
              : 'Escribe una idea.',
          },
        },
      ],
    })
  })
  await g.chat([{ role: 'user', content: '¿Cómo empiezo?' }], '')
  await g.plan({})
  assert.deepEqual(models, [
    process.env.UNDILLY_CHAT_MODEL || process.env.UNDILLY_MODEL || 'openai/gpt-4.1-mini',
    process.env.UNDILLY_MODEL || 'openai/gpt-4o-mini',
  ])
})

test('Una pausa con tres chasquidos o un zumbido tenue no genera texto', async () => {
  const { phrases } = await import('../public/dictation.js')
  const clips = []
  const parts = phrases(16000, (b) => clips.push(b))
  for (let i = 0; i < 80; i++) parts.push(new Float32Array(640).fill(i % 30 === 0 ? 0.1 : 0))
  parts.flush()
  for (let i = 0; i < 100; i++) parts.push(new Float32Array(640).fill(0.007))
  parts.flush()
  assert.equal(clips.length, 0)
})
test('Filtra despedidas repetidas del dictado sin eliminar frases legítimas', async () => {
  const { reviewDictation } = await import('../public/dictation.js')
  assert.equal(
    reviewDictation(
      'Lograr una semana de ir al gym... ¡Sí! ¡Adiós! ¡Adiós! sin bloqueos. ¡Adiós! ¡SUSCRÍBETE!',
    ),
    'Lograr una semana de ir al gym... sin bloqueos.',
  )
  assert.equal(reviewDictation('¡SUSCRÍBETE!'), '')
  for (const text of [
    'Escribir un botón que diga suscríbete.',
    '¡Adiós!',
    'Suscríbete al boletín antes del viernes.',
  ])
    assert.equal(reviewDictation(text), text)
})
