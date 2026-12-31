const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
;(async () => {
  const { createApp } = await import('../src/server.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-map-'))
  // Cover all five terrains independently of the public example's length.
  const { issueCode, empty } = await import('../src/spaces.js')
  const state = empty()
  const task = 'Completar un reto de lectura de 30 días'
  const now = Date.now()
  state.history = Array.from({ length: 30 }, (_, i) => ({
    id: String(i),
    task,
    step: 'Capítulo ' + (30 - i),
    done: true,
    ended: now - i * 86400000,
  }))
  state.reached.push({ task, at: now })
  fs.writeFileSync(path.join(directory, 'sessions.json'), JSON.stringify(state))
  const s = createApp({ directory })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      args: ['--enable-unsafe-swiftshader'],
    })
    const p = await browser.newPage({ locale: 'es-MX', viewport: { width: 1440, height: 860 } })
    const errors = []
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    const click = (op) =>
      p
        .locator('[data-do="' + op + '"]')
        .first()
        .click()
    const map = (op) =>
      p
        .locator('#overview [data-do="' + op + '"]')
        .first()
        .click()
    const shot = async (name) => {
      await p.waitForTimeout(550)
      assert(await p.locator('#overview').evaluate((el) => !el.open || el.scrollWidth <= el.clientWidth))
      await p.screenshot({ path: 'artifacts/map-' + name + '.png', fullPage: false })
    }
    await p.goto('http://127.0.0.1:' + s.address().port)
    await p.click('#voiceStatus')
    await click('showLink')
    await p.fill('#pairCode', issueCode(directory))
    await click('link')
    await p.waitForSelector('#panel:has-text("Mi espacio")')
    await click('history')
    await click('examples')
    await p.waitForSelector('#overview[open] .here')
    await p.selectOption('#fullGoals', {
      label: await p.locator('#fullGoals option').filter({ hasText: 'lectura' }).innerText(),
    })
    await p.waitForSelector('#overview .achieved')
    assert.equal(await p.locator('.todo').count(), 0)
    assert.equal(await p.locator('#overview .passed').count(), 6)
    assert.equal(await p.locator('#landscape option').count(), 5)
    const scenes = ['isla', 'bosque', 'montanas', 'desierto', 'castillo']
    for (let i = 4; i >= 0; i--) {
      assert.equal(await p.getAttribute('#overview .isle', 'data-terrain'), scenes[i])
      if (i !== 4) assert.equal(await p.locator('#overview .passed').count(), 6)
      await shot(scenes[i])
      if (i) await p.click('[aria-label="Tramo anterior"]')
    }
    await map('mapNow')
    await map('reopenGoal')
    await p.waitForSelector('[data-do=reachGoal]')
    assert.equal(await p.locator('#landscape option').count(), 5)
    assert.equal(await p.locator('#overview mask').count(), 0)
    await map('mapAdd')
    await p.fill('#task', 'Escribir una reseña del libro')
    await p.click('[data-min="60"]')
    await click('saveTask')
    await p.waitForSelector('#overview[open] .here')
    assert.equal(await p.locator('#landscape option').count(), 6)
    await p.click('[aria-label="Tramo anterior"]')
    assert.equal(await p.locator('#overview .passed').count(), 6)
    await p.selectOption('#landscape', '6')
    assert.equal(await p.getAttribute('#overview .isle', 'data-terrain'), 'bosque')
    await p.selectOption('#fullGoals', {
      label: await p.locator('#fullGoals option').filter({ hasText: 'CV a 3 vacantes' }).innerText(),
    })
    await shot('desktop')
    assert.equal(await p.locator('#overview .passed').count(), 1)
    await p.setViewportSize({ width: 390, height: 844 })
    await shot('mobile')
    await p.click('#overview .passed')
    await map('note')
    await p.fill('#noteText', 'Revisé el CV.')
    await click('saveNote')
    await p.waitForSelector('#noteText', { state: 'hidden' })
    assert.match(await p.innerText('.mapInfo'), /el CV/)
    await map('mapNow')
    for (const left of [2, 1, 0]) {
      await map('mapComplete')
      await p.waitForFunction(
        (n) => document.querySelectorAll('#overview .station.passed').length === 4 - n,
        left,
      )
    }
    await p.waitForSelector('[data-do=reachGoal]')
    await map('reachGoal')
    await p.waitForSelector('.achieved')
    await shot('won')
    await map('reopenGoal')
    await map('mapAdd')
    await p.fill('#task', 'Pedir retroalimentación')
    await p.click('[data-min="60"]')
    await click('saveTask')
    await p.waitForSelector('#overview[open]')
    assert.match(await p.innerText('.mapInfo'), /Pedir retroalimentación/)
    await map('exitOverview')
    await p.reload()
    await p.waitForSelector('.sampleGoals')
    // Only the personal reading task should trigger a reminder.
    assert.equal(await p.locator('.todo').count(), 1)
    assert.match(await p.innerText('.todo'), /Escribir una reseña del libro/)
    await click('newTask')
    await p.focus('#task')
    await p.waitForSelector('#taskTip')
    await p.fill('#task', 'Caminar por el parque')
    await p.focus('#goalName')
    await p.waitForSelector('#goalTip')
    await p.screenshot({ path: 'artifacts/hint.png', fullPage: true })
    await p.fill('#goalName', 'Mi primer 5K')
    await p.click('[data-min="30"]')
    await click('saveTask')
    await p.waitForSelector('.todo')
    await click('history')
    await click('overview')
    assert.equal(await p.innerText('#fullTitle'), 'Mi primer 5K')
    assert.equal(await p.locator('#overview .passed').count(), 0)
    assert.deepEqual(errors, [])
    console.log('OK · mapa, historial, tarea, meta, cofre y reapertura')
  } finally {
    await browser?.close()
    s.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
