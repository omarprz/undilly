const { chromium } = require(process.env.PW_PATH || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
;(async () => {
  const { createApp } = await import('../src/server.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-timeline-'))
  const task = 'Quiero preparar una presentación comercial de mi proyecto'
  const base = { task, why: '', block: 'lost', done: true, next: '' }
  const history = [
    {
      ...base,
      id: 'b',
      step: 'Haz un esquema rápido de los puntos clave que quieres abordar en la presentación.',
      ended: 1798676278607,
    },
    {
      ...base,
      id: 'a',
      step: 'Toma cinco minutos para respirar profundamente y relaja tu mente. Después, organiza tus ideas en puntos breves.',
      ended: 1798676208481,
    },
  ]
  fs.writeFileSync(
    path.join(directory, 'sessions.json'),
    JSON.stringify({ profile: { name: '', goal: '' }, revision: 'test', history, active: null }),
  )
  const server = createApp({ directory })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  fs.mkdirSync('artifacts', { recursive: true })
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      args: ['--enable-unsafe-swiftshader'],
    })
    const p = await browser.newPage({
      locale: 'es-MX',
      viewport: { width: 1280, height: 860 },
      timezoneId: 'America/New_York',
    })
    p.setDefaultTimeout(6000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (s) => p.locator('[data-do="' + s + '"]').click()
    const { issueCode } = await import('../src/spaces.js')
    const url = 'http://127.0.0.1:' + server.address().port
    const headers = { 'X-Undilly': '1' }
    const { revision } = await (await p.request.get(url + '/api/state', { headers })).json()
    assert(
      (
        await p.request.post(url + '/api/link', { headers, data: { revision, code: issueCode(directory) } })
      ).ok(),
    )
    await p.goto(url)
    await p.waitForSelector('[data-do=newTask]')
    await click('history')
    await p.waitForSelector('.stepBody')
    assert.equal(await p.innerText('.projectCount'), '2 avances')
    assert.equal(await p.locator('.timelineDay').count(), 1)
    assert.deepEqual(await p.locator('.stepNumber').allTextContents(), ['2', '1'])
    assert.deepEqual(await p.locator('time').allTextContents(), ['19:17', '19:16'])
    assert.equal(await p.locator('.stepBody p').last().textContent(), 'Organiza tus ideas en puntos breves.')
    assert.equal(await p.locator('[data-do^=resume]').count(), 1)
    for (const type of ['timeline', 'timeline-mobile']) {
      if (type.endsWith('mobile')) await p.setViewportSize({ width: 390, height: 844 })
      await p.waitForTimeout(550)
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
      await p.screenshot({ path: 'artifacts/' + type + '.png', fullPage: true })
    }
    await p.locator('.editStep').first().click()
    await p.fill('#noteText', 'Preparé el esquema')
    await click('saveNote')
    await p.waitForSelector('#noteText', { state: 'hidden' })
    await p.reload()
    await p.waitForSelector('[data-do=newTask]')
    await click('history')
    assert.equal(await p.locator('.stepBody p').first().innerText(), 'Preparé el esquema')
    assert.equal(await p.locator('.stepMeta span:not(.lastStep)').count(), 1)
    await p.route('**/api/state', async (route) => {
      const r = await route.fetch()
      const state = await r.json()
      const more = Array.from({ length: 6 }, (_, i) => ({
        ...base,
        id: 'c' + i,
        step: 'Otro paso',
        ended: history[1].ended - 86400000 - i * 1000,
      }))
      await route.fulfill({
        response: r,
        json: {
          ...state,
          history: [...history, ...more, { ...base, id: 'd', task: 'Leer', step: 'Un capítulo', ended: 10 }],
        },
      })
    })
    await p.reload()
    await p.waitForSelector('[data-do=newTask]')
    await click('history')
    assert.deepEqual(await p.locator('.stepNumber').allTextContents(), ['8', '7', '6', '5', '4', '3'])
    assert.equal(await p.locator('.newest .stepNumber').innerText(), '8')
    for (const width of [390, 1280]) {
      await p.setViewportSize({ width, height: 844 })
      await click('overview')
      await p.waitForSelector('#overview[open]')
      assert.equal(await p.locator('#overview .isle').count(), 1)
      assert.equal(await p.innerText('#overview .here .pinFace'), '+')
      await p.click('[aria-label="Tramo anterior"]')
      assert.equal(await p.locator('#overview .passed').count(), 6)
      await p.click('[aria-label="Tramo siguiente"]')
      assert.equal(await p.locator('#overview .passed').count(), 2)
      await p.locator('#overview [data-do=allDates]').click()
      assert.deepEqual(await p.locator('#overview .stepNumber').allTextContents(), [
        '8',
        '7',
        '6',
        '5',
        '4',
        '3',
        '2',
        '1',
      ])
      assert.equal(await p.locator('#overview .timelineDay').count(), 2)
      assert(
        await p.locator('#overview').evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollTop === 0),
      )
      await p.waitForTimeout(350)
      await p.screenshot({ path: 'artifacts/overview-' + width + '.png' })
      await p.selectOption('#byDay', '1')
      assert(
        await p
          .locator('#overview [data-group="1"][aria-current]')
          .evaluate(
            (el) =>
              el.getBoundingClientRect().top >=
                document.querySelector('.fullBar').getBoundingClientRect().bottom &&
              el.getBoundingClientRect().bottom < innerHeight,
          ),
      )
      if (width === 390) assert(await p.locator('#overview').evaluate((el) => el.scrollTop > 0))
      if (width === 390) await p.keyboard.press('Escape')
      else await click('exitOverview')
      await p.waitForSelector('#overview', { state: 'hidden' })
    }
    await p.selectOption('#projects', '1')
    assert.equal(await p.innerText('.projectTitle'), 'Leer')
    assert.equal(await p.innerText('.projectCount'), '1 avance')
    assert.deepEqual(errors, [])
    console.log(
      'OK · presentación, misma fecha, notas, varios días, vista de seis y línea completa y cambio de proyecto',
    )
  } finally {
    await browser?.close()
    server.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
