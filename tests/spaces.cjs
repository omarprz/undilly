const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
;(async () => {
  const { createApp } = await import('../src/server.js')
  const { issueCode } = await import('../src/spaces.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-session-ui-'))
  fs.writeFileSync(
    path.join(directory, 'sessions.json'),
    JSON.stringify({
      revision: 'old',
      history: [],
      tasks: [
        {
          id: 'secret',
          title: 'Tarea privada de prueba',
          project: 'Proyecto personal',
          base: Date.now(),
          due: Date.now() + 1800000,
        },
      ],
      profile: { name: 'Persona', goal: 'Personal' },
      active: null,
    }),
  )
  const s = createApp({ directory })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      args: ['--enable-unsafe-swiftshader'],
    })
    const a = await browser.newPage({ locale: 'es-MX', viewport: { width: 390, height: 844 } })
    const b = await browser.newPage({ locale: 'es-MX' })
    const errors = []
    for (const p of [a, b]) {
      p.setDefaultTimeout(12000)
      p.on('pageerror', (e) => errors.push(e.message))
      await p.goto('http://127.0.0.1:' + s.address().port)
      await p.waitForSelector('[data-do=examples]')
      assert.doesNotMatch(await p.innerText('body'), /Tarea privada/)
    }
    await a.screenshot({ path: 'artifacts/demo-invitado.png', fullPage: true })
    await b.click('[data-do=examples]')
    await b.waitForSelector('#overview[open] .here')
    assert.match(await b.innerText('#fullTitle'), /CV a 3 vacantes/)
    assert.match(await b.innerText('.mapInfo'), /recepción en el hotel/)
    await b.screenshot({ path: 'artifacts/cv.png' })
    await b.click('[data-do=exitOverview]')
    await b.click('nav [data-do=home]')
    await b.waitForSelector('.sampleGoals button')
    assert.equal(await b.locator('.sampleGoals button').count(), 1)
    await b.reload()
    await b.waitForSelector('.sampleGoals button')
    await a.reload()
    await a.waitForSelector('[data-do=examples]')
    assert.equal(await a.locator('.todo').count(), 0)
    await a.click('#voiceStatus')
    await a.locator('#modal').screenshot({ path: 'artifacts/ajustes-invitado.png' })
    await a.click('[data-do=showLink]')
    await a.fill('#pairCode', issueCode(directory))
    await a.click('[data-do=link]')
    await a.waitForSelector('.todo')
    assert.match(await a.innerText('.todo'), /Tarea privada/)
    await b.reload()
    await b.waitForSelector('.sampleGoals button')
    assert.doesNotMatch(await b.innerText('body'), /Tarea privada/)
    await a.click('#voiceStatus')
    await a.click('[data-do=logout]')
    await a.waitForSelector('[data-do=examples]')
    assert.doesNotMatch(await a.innerText('body'), /Tarea privada/)
    assert.equal(await b.locator('.sampleGoals button').count(), 1)
    assert.deepEqual(errors, [])
    console.log('OK · dos navegadores, demo, acceso al espacio original y cierre sin mezclar proyectos')
  } finally {
    await browser?.close()
    s.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
