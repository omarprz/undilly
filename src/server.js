import { languages, supported, translator, detectLanguage } from './i18n.js'
import { guardResponse, risk, invalidOutput, requireSafe } from './safety.js'
import { examples } from './examples.js'
import { spaces, empty, sendReminders } from './spaces.js'
import { allowance } from './allowance.js'
import { newTask, updateTask, forProject } from './tasks.js'
import { goals, projectKey } from './projects.js'
import { dialogue } from './dialogue.js'
import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { gateway } from './gateway.js'
import { resolveCompanion, updatePreferences } from './companions.js'
import { voiceBudget } from './voice-budget.js'
import { propose, obstacles, usableStep } from './coach.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const files = {
  '/': 'public/index.html',
  '/language.js': 'public/language.js',
  '/i18n.js': 'src/i18n.js',
  ...Object.fromEntries(
    Object.keys(languages).map((code) => ['/locales/' + code + '.json', 'src/locales/' + code + '.json']),
  ),
  '/bosque.svg': 'public/bosque.svg',
  '/montanas.svg': 'public/montanas.svg',
  '/desierto.svg': 'public/desierto.svg',
  '/castillo.svg': 'public/castillo.svg',
  '/isla.svg': 'public/isla.svg',
  '/route.js': 'public/route.js',
  '/styles.css': 'public/styles.css',
  '/sw.js': 'public/sw.js',
  '/workspace.js': 'public/workspace.js',
  '/schedule.js': 'src/schedule.js',
  '/app.js': 'public/app.js',
  '/capture.js': 'public/capture.js',
  '/dictation.js': 'public/dictation.js',
  '/projects.js': 'src/projects.js',
  '/avatar.js': 'public/avatar.js',
  '/sky.svg': 'public/sky.svg',
  '/logo.svg': 'public/logo.svg',
  '/three.module.min.js': 'node_modules/three/build/three.module.min.js',
  '/three.core.min.js': 'node_modules/three/build/three.core.min.js',
  '/sans.woff2': 'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
  '/serif.woff2': 'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-italic.woff2',
}
const mime = {
  json: 'application/json',
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg',
  svg: 'image/svg+xml',
}
function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(Error(), { status })
}
function field(t, max, required = false) {
  requireThat(typeof t === 'string' && t.length <= max && (!required || t.trim()))
  return t.trim()
}
async function payload(req, audio) {
  let n = 0
  const chunks = []
  for await (const b of req) {
    n += b.length
    requireThat(n <= (audio ? 2000000 : 6000), 413)
    chunks.push(b)
  }
  if (audio) {
    requireThat(n > 0)
    return Buffer.concat(chunks)
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks))
    if (obj && typeof obj === 'object') return obj
  } catch {}
  requireThat(false)
}
export function createApp({
  directory = process.env.UNDILLY_DATA || join(root, '.data'),
  api = gateway(process.env.SPRITE_VERSION),
  clock = Date.now,
} = {}) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const voice = voiceBudget(directory, api)
  const sessions = spaces(directory, voice, clock)
  const usage = allowance(directory, clock)
  const server = createServer(async (req, res) => {
    const requested = req.headers['x-undilly-language']
    const language = supported(requested) ? requested : 'es'
    const tr = translator(language)
    const json = (d, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(d))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
    )
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self)')
    try {
      const url = req.url.split('?')[0]
      if (!process.env.SPRITE_VERSION)
        requireThat(/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host), 403)
      if (req.method === 'GET' && Object.hasOwn(files, url)) {
        const body = await readFile(join(root, files[url]))
        res.writeHead(200, { 'Content-Type': mime[files[url].split('.').pop()] })
        return res.end(body)
      }
      if (url === '/healthz') return json({ ok: true })
      requireThat(req.headers['x-undilly'] === '1', 403)
      requireThat(
        !req.headers.origin ||
          ['https://', 'http://'].some((p) => req.headers.origin === p + req.headers.host),
        403,
      )
      // Health and administrative budget checks never instantiate a visitor.
      if (
        url === '/api/budget' &&
        req.method === 'GET' &&
        !req.headers.cookie &&
        !req.headers['x-undilly-space']
      )
        return json(voice.snapshot())
      const initial = req.method === 'GET' && url === '/api/state'
      const session = sessions.connect(req, res, initial)
      const { key, entry, save } = session
      const { state, push } = entry
      const quota = (bucket) => usage.rate(entry.buckets, bucket)
      if (url === '/api/reminder' && req.method === 'GET') {
        const task = state.tasks.find(
          (t) => t.id === req.headers['x-undilly-reminder'] && !t.completed && !t.sample,
        )
        const choice = req.headers.cookie?.match(/(?:^|;\s*)undilly_lang=([a-z]+)(?:;|$)/)?.[1]
        const browser = detectLanguage(
          (req.headers['accept-language'] || '').split(',').map((tag) => tag.trim().split(';')[0]),
        )
        const notification = translator(supported(choice) ? choice : browser)
        return json({
          enabled: !!task && push.enabled(),
          one: notification('push.one'),
          many: notification('push.many'),
        })
      }
      if (initial) {
        const info = await api.info()
        return json({
          ...state,
          space: { id: session.id, owner: session.owner },
          pushEnabled: push.enabled(),
          companion: resolveCompanion(state.profile),
          info,
          budget: voice.snapshot(key),
        })
      }
      if (url === '/api/budget') {
        res.setHeader('Allow', 'GET')
        requireThat(req.method === 'GET', 405)
        return json(voice.snapshot(key))
      }
      requireThat(req.method === 'POST', 404)
      const audio = url === '/api/listen'
      const type = (req.headers['content-type'] || '').split(';')[0]
      requireThat(audio ? /^audio\/(webm|ogg|mp4|wav)$/.test(type) : type === 'application/json', 415)
      const data = await payload(req, audio)
      session.current()
      if (audio || url === '/api/speak') {
        if (!audio) requireThat(data.revision === state.revision, 409)
        const text = audio ? null : field(data.text, 520, true)
        if (type === 'audio/wav') {
          requireThat(
            data.length > 44 &&
              data.length <= 960044 &&
              data.toString('ascii', 0, 4) === 'RIFF' &&
              data.toString('ascii', 8, 12) === 'WAVE' &&
              data.readUInt32LE(24) === 16000 &&
              data.readUInt16LE(22) === 1 &&
              data.readUInt16LE(34) === 16,
            415,
          )
          quota('dictation')
        } else quota()
        if (!audio && invalidOutput(text)) return json(guardResponse(risk(text) || 'output', language), 422)
        if (audio) usage.reserve(key, 'audio')
        try {
          if (audio) {
            const transcript = await api.listen(data, type, language)
            const guard = risk(transcript)
            return json(guard ? guardResponse(guard, language) : { transcript })
          }
          return json(await voice.speak(text, resolveCompanion(state.profile).voice.id, key))
        } catch (err) {
          if (err.message === 'budget') return json({ error: 'budget', budget: voice.snapshot(key) }, 402)
          return json(
            { error: 'voice', upstreamStatus: err.upstreamStatus, reason: err.reason },
            err.status === 402 ? 402 : err.message === 'missing' ? 503 : 502,
          )
        }
      }
      const { revision, active, history } = state
      requireThat(entry.state.revision === revision, 409)
      requireThat(data.revision === revision, 409)
      if (['/api/task', '/api/profile', '/api/progress', '/api/finish', '/api/refine'].includes(url))
        requireSafe(
          data.name,
          data.goal,
          data.title,
          data.project,
          data.progress,
          data.next,
          data.nextMotive,
          data.step,
          data.motive,
        )
      if (url === '/api/link') {
        quota('link')
        requireThat(
          !state.active &&
            !state.tasks.length &&
            !state.history.length &&
            !Object.values(state.profile).some(Boolean),
          409,
        )
        session.link(data.code)
        return json({ ok: true })
      }
      if (url === '/api/logout') {
        if (session.owner) push.reset()
        session.end()
        return json({ ok: true })
      }
      if (url === '/api/examples') {
        const demos = examples(state, clock())
        return json(demos.tasks.length === state.tasks.length ? state : save(demos, revision))
      }
      if (url === '/api/chat') {
        requireThat(Array.isArray(data.turns) && data.turns.length > 0 && data.turns.length <= 9)
        const turns = data.turns.map((turn, i) => {
          requireThat(turn?.role === (i % 2 ? 'assistant' : 'user'))
          return { role: turn.role, content: field(turn.content, 400, true) }
        })
        requireThat(turns.at(-1).role === 'user')
        const project = field(data.project || '', 160)
        const task = data.taskId && forProject(state.tasks, project).find((t) => t.id === data.taskId)
        if (data.taskId) requireThat(task, 409)
        const adjust = data.adjustId !== undefined
        if (adjust)
          requireThat(
            active &&
              !active.started &&
              data.adjustId === active.id &&
              project === active.task &&
              data.taskId === active.taskId,
            409,
          )
        const context = adjust
          ? {
              tarea: active.target || active.task,
              pasoActual: active.step,
              obstáculo: tr('obstacle.' + active.block),
              segundos: active.seconds,
            }
          : task
            ? { tarea: task.title }
            : {}
        const motive = adjust ? active.why : task?.motive || state.profile.goal || ''
        const guard = risk(...turns.map((t) => t.content), project, motive, ...Object.values(context))
        if (guard) return json(guardResponse(guard, language))
        quota()
        usage.reserve(key, 'text')
        const startedAt = performance.now()
        const answer = await dialogue(api, turns, project, data.voice === true, motive, context, language)
        res.setHeader('Server-Timing', 'chat;dur=' + Math.round(performance.now() - startedAt))
        if (adjust && (!usableStep(answer.step, context.tarea) || answer.step === active.step))
          answer.step = ''
        return json(answer)
      }
      const sampleFor = (name) =>
        state.tasks.find((t) => t.sample && projectKey(t.project) === projectKey(name))?.sample
      const reopen = (name) => (state.reached || []).filter((g) => projectKey(g.task) !== projectKey(name))
      if (url === '/api/goal') {
        const name = field(data.goal, 160, true)
        const goal = goals(state).find((g) => g.key === projectKey(name))
        requireThat(goal && typeof data.reached === 'boolean', 400)
        const reached = reopen(name)
        if (data.reached) {
          requireThat(!goal.active && !goal.pending.length && goal.advances.length > 0 && !goal.reached, 409)
          reached.push({ task: goal.task, at: Date.now() })
        }
        return json(save({ reached }, revision))
      }
      if (url === '/api/task') {
        if (data.action === 'add') {
          const task = newTask(field(data.title, 160, true), field(data.project ?? '', 160), data.due)
          task.sample = sampleFor(task.project)
          task.motive = field(data.motive ?? '', 240)
          return json(save({ reached: reopen(task.project), tasks: [task, ...state.tasks] }, revision))
        }
        if (data.action === 'motive') {
          const task = state.tasks.find((t) => t.id === data.taskId && !t.completed)
          requireThat(task, 409)
          const motive = field(data.motive, 240)
          const tasks = state.tasks.map((t) => (t === task ? { ...t, motive } : t))
          return json(save({ tasks }, revision))
        }
        return json(save(updateTask(state, data), revision))
      }
      if (url === '/api/push-key') return json({ key: push.keys() })
      if (url === '/api/push') {
        push.subscribe(data.subscription, data.remove === true)
        return json({ ok: true })
      }
      if (url === '/api/profile') {
        const profile = updatePreferences(state.profile, data)
        if (Object.hasOwn(data, 'name')) profile.name = field(data.name, 32)
        if (Object.hasOwn(data, 'goal')) profile.goal = field(data.goal, 240)
        return json(save({ profile }, revision))
      }
      if (url === '/api/progress') {
        const progress = field(data.progress, 160)
        const index = history.findIndex((record) => record.id === data.recordId && record.done)
        requireThat(index >= 0 && typeof data.recordId === 'string', 404)
        const updated = history.slice()
        updated[index] = { ...history[index], progress }
        return json(save({ history: updated }, revision))
      }
      if (url === '/api/reset') {
        push.reset()
        voice.clear(key)
        return json(save(empty(), revision))
      }
      if (url === '/api/plan') {
        requireThat(!active, 409)
        const input = {
          task: field(data.task, 160, true),
          why: field(data.why ?? '', 240),
          block: data.block,
          ai: data.ai === true,
        }
        requireThat(typeof input.block === 'string' && obstacles.includes(input.block))
        const linked = forProject(state.tasks, input.task).find((t) => t.id === data.taskId)
        if (data.taskId) requireThat(linked, 409)
        if (linked) {
          input.taskId = linked.id
          input.target = linked.title
        }
        const motive = Object.hasOwn(data, 'why') ? input.why : linked?.motive || ''
        input.why = motive || state.profile.goal || ''
        input.inherited = !motive
        requireSafe(input.task, input.target, input.why)
        const tasks =
          linked && motive !== (linked.motive || '')
            ? state.tasks.map((t) => (t === linked ? { ...t, motive } : t))
            : state.tasks
        if (input.ai) {
          quota()
          usage.reserve(key, 'text')
        }
        const plan = await propose(input, history, api, language)
        return json(
          save(
            {
              reached: reopen(input.task),
              tasks,
              active: { ...input, ...plan, language, id: randomUUID(), started: null },
            },
            revision,
          ),
        )
      }
      requireThat(active && data.id === active.id, 409)
      if (url === '/api/smaller') {
        requireThat(active.started && active.seconds > 30, 409)
        const target = active.target || active.task
        const step = /presentaci[oó]n|diapositiva|presentation|slide/i.test(target)
          ? tr('smaller.slide')
          : /caminar|ejercicio|correr|walk|exercise|run|gym/i.test(target)
            ? tr('smaller.shoes')
            : /proveedor|catálogo|supplier|catalog/i.test(target)
              ? tr('smaller.supplier')
              : tr('smaller.start')
        return json(
          save(
            {
              active: {
                ...active,
                language,
                id: randomUUID(),
                step,
                source: 'rules',
                seconds: 30,
                started: null,
              },
            },
            revision,
          ),
        )
      }
      if (url === '/api/refine') {
        requireThat(!active.started, 409)
        const step = field(data.step, 160, true)
        requireThat(usableStep(step, active.target || active.task), 422)
        return json(save({ active: { ...active, language, step, source: 'conversation' } }, revision))
      }
      if (url === '/api/start') {
        requireThat(!active.started, 409)
        return json(save({ active: { ...active, started: Date.now() } }, revision))
      }
      if (url === '/api/cancel') return json(save({ active: null }, revision))
      if (url === '/api/finish') {
        requireThat(data.done === true && (active.started || data.withoutTimer === true))
        const record = {
          ...active,
          ended: Date.now(),
          done: data.done,
          progress: data.done && data.progress !== undefined ? field(data.progress, 160) : '',
          next: field(data.next, 140),
        }
        let tasks = state.tasks
        if (record.done && record.next) {
          const item = newTask(record.next, record.task, data.due)
          item.sample = sampleFor(item.project)
          item.motive = field(data.nextMotive ?? '', 240)
          tasks = [item, ...tasks]
          record.nextTaskId = item.id
        }
        return json(save({ tasks, active: null, history: [record, ...history] }, revision))
      }
      json({ error: 'not found' }, 404)
    } catch (e) {
      if (e.guard && !res.headersSent) return json(guardResponse(e.guard, language), 422)
      if (!res.headersSent) json({ error: e.message === 'daily' ? 'daily' : 'request' }, e.status || 500)
    }
  })
  let ticker
  server.on('listening', () => {
    ticker = setInterval(() => {
      try {
        sessions.cleanup()
        void sendReminders(directory, clock()).catch(() => console.warn('Avisos pendientes'))
      } catch {
        console.warn('No se completó la revisión de sesiones')
      }
    }, 15000)
    ticker.unref()
  })
  server.on('close', () => clearInterval(ticker))
  return server
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173)
  const host = process.env.SPRITE_VERSION ? '0.0.0.0' : '127.0.0.1'
  createApp().listen(port, host, () => console.log('Undilly · http://' + host + ':' + port))
}
