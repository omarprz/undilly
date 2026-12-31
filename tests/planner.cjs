const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
;(async () => {
  const { createApp } = await import('../src/server.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-planner-'))
  const api = {
    info: async () => ({ connected: ['openrouter', 'elevenlabs'] }),
    chat: async (turns) => {
      await new Promise((r) => setTimeout(r, 450))
      return turns.length === 1
        ? { reply: '¿Qué te gustaría que el cliente entendiera al final?', step: '' }
        : {
            reply: 'Abre con ese beneficio. Si ya tienes el contenido, ¿guardamos tu siguiente paso?',
            step: 'Terminar la presentación comercial',
          }
    },
  }
  const server = createApp({ directory, api })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      args: ['--enable-unsafe-swiftshader'],
    })
    const p = await browser.newPage({ locale: 'es-MX', viewport: { width: 1280, height: 860 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(6500)
    const click = (op) => p.click('[data-do="' + op + '"]')
    await p.goto('http://127.0.0.1:' + server.address().port)
    await click('chat')
    await p.fill('#thought', 'Quiero preparar una presentación para un cliente y no sé cómo cerrarla.')
    await click('send')
    await p.waitForSelector('[data-do=send][aria-busy=true]')
    await p.waitForSelector('#thread .assistant')
    await p.fill('#thought', 'Que le ahorramos tiempo. Quiero terminar la presentación en 30 minutos.')
    await click('send')
    await p.waitForSelector('.proposal b')
    await p.waitForTimeout(400)
    await p.screenshot({ path: 'artifacts/conversacion.png', fullPage: true })
    await click('convert')
    assert.equal(await p.inputValue('#task'), 'Terminar la presentación')
    assert(await p.isHidden('#due'))
    assert.equal(await p.getAttribute('[data-min="30"]', 'aria-pressed'), 'true')
    assert.match(await p.innerText('#dateHint'), /a las/)
    await click('customDue')
    await p.keyboard.press('Escape')
    assert(await p.isVisible('#due'))
    assert(await p.isHidden('#periods'))
    await click('saveTask')
    assert.match(await p.innerText('#notice'), /fecha/)
    await p.click('[data-min="30"]')
    await click('saveTask')
    await p.waitForSelector('.todo')
    await p.reload()
    await p.waitForSelector('.todo')
    assert.doesNotMatch(
      fs.readFileSync(
        path.join(
          directory,
          'visitors',
          fs.readdirSync(path.join(directory, 'visitors'))[0],
          'sessions.json',
        ),
        'utf8',
      ),
      /le ahorramos tiempo/,
    )
    await click('newTask')
    await p.fill('#task', 'Ensayar la presentación')
    await p.selectOption('#group', { index: 1 })
    await click('tomorrow')
    assert(await p.isHidden('#due'))
    await click('saveTask')
    assert.match(await p.innerText('#notice'), /mañana, tarde o noche/)
    await p.click('[data-hour="15"]')
    assert.match(await p.innerText('#dateHint'), /Mañana a las 3:00/)
    await p.screenshot({ path: 'artifacts/fecha.png', fullPage: true })
    await click('saveTask')
    await p.waitForSelector('.todo:nth-of-type(2)')
    await p.reload()
    await p.waitForSelector('.todo')
    await p.waitForTimeout(600)
    await p.screenshot({ path: 'artifacts/tareas.png', fullPage: true })
    await p.setViewportSize({ width: 390, height: 844 })
    await p.evaluate(() => {
      const now = Date.now()
      Date.now = () => now + 31 * 60000
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await p.waitForSelector('#checkin:not([hidden])')
    await p.waitForTimeout(600)
    await p.screenshot({ path: 'artifacts/seguimiento.png', fullPage: true })
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    await p.click('#checkin [data-do=review]')
    await click('complete')
    await p.waitForSelector('.finished')
    assert.equal(await p.locator('.todo').count(), 1)
    assert(await p.isHidden('#checkin'))
    await p.click('nav [data-do=history]')
    assert.equal(await p.innerText('.stepBody p'), 'Terminar la presentación')
    await click('home')
    await p.click('.todo')
    await click('move')
    await p.click('[data-min="180"]')
    assert(await p.isHidden('#periods'))
    await click('customDue')
    await p.keyboard.press('Escape')
    const today = await p.getAttribute('#due', 'min')
    await p.fill('#due', today)
    const now = await p.evaluate(() => new Date(Date.now()).getHours())
    assert.equal(await p.locator('[data-hour]:disabled').count(), [9, 15, 21].filter((h) => h <= now).length)
    const date = new Date(today + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + 2)
    await p.fill('#due', date.toISOString().slice(0, 10))
    await p.click('[data-hour="21"]')
    await p.waitForTimeout(400)
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    await p.screenshot({ path: 'artifacts/fecha-mobile.png', fullPage: true })
    await click('saveTask')
    await p.waitForSelector('[data-do=later]')
    const stored = JSON.parse(
      fs.readFileSync(
        path.join(
          directory,
          'visitors',
          fs.readdirSync(path.join(directory, 'visitors'))[0],
          'sessions.json',
        ),
        'utf8',
      ),
    ).tasks.find((t) => !t.completed)
    assert.equal(new Date(stored.due).getHours(), 21)
    await click('later')
    await p.waitForSelector('.todo')
    await click('alerts')
    assert.match(await p.innerText('#modal'), /30 minutos/)
    assert.deepEqual(errors, [])
    console.log('OK · diálogo, carga, plazos, reprogramación, persistencia, aviso y finalización')
  } finally {
    await browser?.close()
    server.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
