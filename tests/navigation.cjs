const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
;(async () => {
  const { createApp } = await import('../src/server.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-flow-'))
  const task = 'Presentación comercial de mi proyecto'
  const title = 'Preparar la primera diapositiva'
  const before = 'Escribe una frase concreta que describa el beneficio principal de tu proyecto.'
  const next = 'Anota en tu celular el problema que resuelves.'
  const contexts = []
  const api = {
    info: async () => ({ connected: ['openrouter', 'elevenlabs'] }),
    plan: async () => before,
    chat: async (turns, project, voice, motive, context) => {
      contexts.push({ project, context, voice })
      return { reply: next, step: next }
    },
  }
  const server = createApp({ directory, api })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  let b
  try {
    b = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      args: [
        '--enable-unsafe-swiftshader',
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    })
    const p = await b.newPage({ locale: 'es-MX', viewport: { width: 1280, height: 860 } })
    p.setDefaultTimeout(8000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const url = 'http://127.0.0.1:' + server.address().port
    const headers = { 'X-Undilly': '1' }
    const read = async () => (await p.request.get(url + '/api/state', { headers })).json()
    const state = await read()
    const res = await p.request.post(url + '/api/task', {
      headers,
      data: { revision: state.revision, action: 'add', title, project: task, due: Date.now() + 3600000 },
    })
    assert(res.ok())
    const click = async (op) => p.locator('[data-do="' + op + '"]').click()
    const modes = async () => {
      await p.waitForSelector('#thought')
      assert.equal(await p.locator('.modeSwitch button').count(), 2)
      assert.equal(await p.locator('#feedback,[data-do=mic]').count(), 0)
      assert(await p.isEnabled('[data-do=startVoice]'))
    }
    const capture = async (name) => {
      await p.waitForTimeout(350)
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
      await p.screenshot({ path: 'artifacts/' + name + '.png', fullPage: true })
    }
    await p.goto(url)
    await click('chat')
    await modes()
    await click('exitChat')
    await click('review')
    await click('talkTask')
    await modes()
    assert.equal(await p.innerText('.subproject'), title)
    await p.fill('#thought', 'Me cuesta empezar.')
    await click('send')
    await p.waitForSelector('.proposal')
    assert.equal(contexts[0].context.tarea, title)
    await click('restartChat')
    assert.equal(await p.innerText('.subproject'), title)
    await click('exitChat')
    await click('work')
    await click('plan')
    await p.waitForSelector('[data-do=refine]')
    const planned = await read()
    assert.equal(planned.active.step, before)
    await capture('paso-sugerido')
    await click('refine')
    await modes()
    assert.match(await p.innerText('.currentStep'), /beneficio principal/)
    await capture('paso-charla')
    await p.fill('#thought', 'No tengo la computadora a mano.')
    await click('startVoice')
    await p.waitForSelector('#callBar[data-phase=listening]')
    await click('writeChat')
    assert.equal(await p.inputValue('#thought'), 'No tengo la computadora a mano.')
    await p.keyboard.press('Enter')
    await p.waitForSelector('[data-do=applyStep]')
    assert.equal(contexts.at(-1).context.pasoActual, before)
    assert.equal(await p.locator('[data-do=convert]').count(), 0)
    assert.equal((await read()).active.step, before)
    await p.setViewportSize({ width: 390, height: 844 })
    await capture('paso-movil')
    await click('exitChat')
    assert.equal(await p.innerText('#focusTitle'), before)
    await click('refine')
    await click('applyStep')
    await p.waitForSelector('[data-do=start]')
    const after = await read()
    assert.equal(after.active.step, next)
    assert.equal(after.active.id, planned.active.id)
    assert.equal(after.active.started, null)
    assert.deepEqual(after.tasks, planned.tasks)
    await capture('paso-sugerido-movil')
    await click('finish')
    await click('back')
    assert.equal(await p.innerText('#focusTitle'), next)
    await click('history')
    await click('projectChat')
    await modes()
    assert.match(await p.innerText('.currentStep'), /celular/)
    await click('exitChat')
    await p.waitForSelector('.projectTitle')
    await click('home')
    await click('chat')
    assert.equal(await p.locator('.currentStep,.subproject').count(), 0)
    assert.equal(await p.inputValue('#thought'), '')
    await click('exitChat')
    await click('newTask')
    await capture('formulario-movil')
    await click('leaveForm')
    await click('focus')
    await click('finish')
    await p.fill('#progress', 'Anoté el problema')
    await click('done')
    await p.waitForSelector('#panel [data-do=history]')
    const final = await read()
    assert.equal(final.active, null)
    assert.equal(final.history[0].started, null)
    assert.equal(final.history[0].progress, 'Anoté el problema')
    assert.equal(final.history[0].step, next)
    assert.deepEqual(final.tasks, planned.tasks)
    assert.deepEqual(errors, [])
    console.log(
      'OK · inicio, tarea, sesión y proyecto comparten el chat. Voz, borrador, regreso y cambio sin duplicar.',
    )
  } finally {
    await b?.close()
    server.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
