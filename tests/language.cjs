const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

;(async () => {
  const { createApp } = await import('../src/server.js')
  const { wav } = await import('../public/dictation.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-lang-'))
  const input = path.join(directory, 'input.wav')
  const frames = Array.from({ length: 100 }, (_, i) =>
    Float32Array.from({ length: 640 }, (_, j) =>
      i < 45 ? 0.18 * Math.sin((2 * Math.PI * 300 * j) / 16000) : 0,
    ),
  )
  fs.writeFileSync(input, Buffer.from(await wav(frames, 16000).arrayBuffer()))
  const calls = []
  const api = {
    info: async () => ({ connected: ['openrouter', 'elevenlabs'], sprite: '2' }),
    listen: async (bytes, type, language) => {
      calls.push(['listen', language])
      return 'I will write the menu in 30 minutes.'
    },
    chat: async (turns, project, voice, motive, context, language) => {
      calls.push(['chat', language, voice])
      return { reply: 'Which drinks would you list first?', step: 'List the drinks' }
    },
    speak: async (text) => {
      calls.push(['speak', text])
      return { audio: fs.readFileSync('tests/hola.mp3', 'base64') }
    },
    plan: async (ctx, language) => {
      calls.push(['plan', language])
      return 'Write down the first two drinks.'
    },
  }
  const server = createApp({ directory, api })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      args: [
        '--enable-unsafe-swiftshader',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--use-file-for-fake-audio-capture=' + input,
      ],
    })
    const page = await browser.newPage({ locale: 'en-GB', viewport: { width: 1280, height: 820 } })
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    page.setDefaultTimeout(10000)
    const url = 'http://127.0.0.1:' + server.address().port
    const click = (op) =>
      page
        .locator('[data-do="' + op + '"]')
        .first()
        .click()
    const choose = (lang) => page.locator('[data-language="' + lang + '"]').click()
    const verify = async (lang) => {
      assert.equal(await page.locator('html').getAttribute('lang'), lang === 'en' ? 'en-US' : 'es-MX')
      assert.equal(await page.getAttribute('[data-language="' + lang + '"]', 'aria-pressed'), 'true')
      assert.equal(await page.isVisible('#languageBeta'), lang === 'en')
      if (lang === 'en') assert.equal(await page.innerText('#languageBeta'), 'Beta')
    }
    const home = async () => {
      await page.goto(url)
      await page.waitForSelector('[data-do=newTask]')
    }
    await home()
    await verify('en')
    assert.equal(await page.innerText('nav [data-do=home]'), 'My tasks')
    fs.mkdirSync('artifacts', { recursive: true })
    for (const width of [1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 820 })
      await page.waitForTimeout(280)
      assert(
        await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('header > *')].map((el) => el.getBoundingClientRect())
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            boxes.every((a, i) =>
              boxes.every(
                (b, j) =>
                  i === j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
              ),
            )
          )
        }),
        'Header collision at ' + width,
      )
      if (width === 1280 || width === 390)
        await page.screenshot({ path: 'artifacts/en-' + width + '.png', fullPage: true })
    }
    await choose('es')
    await home()
    await verify('es')
    assert.match(await page.innerText('#panel'), /Mis tareas/)
    await click('settings')
    await click('autoLanguage')
    await verify('en')
    assert.match(await page.innerText('#modal'), /Voice|voice/)
    await click('close')
    await home()
    await verify('en')
    await click('examples')
    await page.waitForSelector('#overview[open]')
    assert.match(await page.innerText('#fullTitle'), /Apply for 3 jobs/)
    assert.match(await page.innerText('.mapInfo'), /hotel receptionist/)
    assert.doesNotMatch(await page.innerText('#overview'), /CV|Enviar|avances|Tramo|Meta/)
    await page.selectOption('#landscape', { index: 0 })
    assert.match(await page.innerText('.regionTitle'), /Island/)
    await page.click('#overview [data-do=allDates]')
    assert.match(await page.innerText('#overview'), /Proofread/)
    await page.locator('#overview .editStep').first().click()
    assert.match(await page.innerText('#modal'), /Apply for 3 jobs/)
    assert.match(await page.inputValue('#noteText'), /Proofread/)
    await page.click('#modal [data-do=close]')
    await click('exitOverview')
    await choose('es')
    assert.match(await page.innerText('#panel'), /Enviar mi CV/)
    await choose('en')
    await click('home')
    await page.setViewportSize({ width: 1280, height: 820 })
    await click('chat')
    await page.fill('#thought', 'A draft')
    await choose('es')
    assert.equal(await page.inputValue('#thought'), 'A draft')
    await choose('en')
    await page.fill('#thought', 'Tell me a joke')
    await click('send')
    await page.waitForSelector('#panel [role=alert]')
    assert.match(await page.innerText('#panel [role=alert]'), /goal/)
    assert.deepEqual(calls, [])
    await click('restartChat')
    await click('startVoice')
    await page.waitForSelector('#callBar[data-phase=speaking]', { timeout: 18000 })
    await click('hangup')
    assert.deepEqual(calls.slice(0, 3), [
      ['listen', 'en'],
      ['chat', 'en', true],
      ['speak', 'Which drinks would you list first?'],
    ])
    await click('convert')
    assert.equal(await page.inputValue('#task'), 'Write the menu')
    assert.equal(await page.getAttribute('[data-min="30"]', 'aria-pressed'), 'true')
    await page.fill('#goalName', 'Café · 20 bebidas')
    await click('tomorrow')
    await page.click('[data-hour="15"]')
    await choose('es')
    assert.match(await page.innerText('#dateHint'), /Mañana a las/)
    await choose('en')
    assert.match(await page.innerText('#dateHint'), /Tomorrow at/)
    assert.equal(await page.inputValue('#goalName'), 'Café · 20 bebidas')
    assert.equal(await page.inputValue('#task'), 'Write the menu')
    await page.click('[data-min="30"]')
    await click('saveTask')
    await page.waitForSelector('.todo')
    await page.click('.todo')
    await click('work')
    await click('plan')
    await page.waitForSelector('#focusTitle')
    assert.deepEqual(calls.at(-1), ['plan', 'en'])
    await click('home')
    await page.evaluate(() => {
      const now = Date.now()
      Date.now = () => now + 31 * 60000
    })
    await choose('es')
    await page.waitForSelector('#checkin:not([hidden])')
    assert.match(await page.innerText('#checkin'), /Cómo vas/)
    await choose('en')
    assert.match(await page.innerText('#checkin'), /How’s it going/)
    await page.click('#checkin [data-do=review]')
    await click('complete')
    await page.waitForSelector('.finished')
    await home()
    await verify('en')
    assert.match(await page.textContent('.finished'), /Write the menu/)
    assert.deepEqual(errors, [])
    console.log(
      'OK · languages, browser and manual choice, mobile, map, guard, simulated voice, task, deadline, reminders',
    )
  } finally {
    await browser?.close()
    server.close()
    fs.rmSync(directory, { recursive: true, force: true })
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
