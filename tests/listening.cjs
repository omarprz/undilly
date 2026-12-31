const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
;(async () => {
  const { createApp } = await import('../src/server.js')
  const { wav } = await import('../public/dictation.js')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'undilly-audio-'))
  const file = path.join(directory, 'microphone.wav')
  const frames = Array.from({ length: 200 }, (_, i) =>
    Float32Array.from({ length: 640 }, (_, j) =>
      i < 140 && i % 50 < 39 ? 0.18 * Math.sin((2 * Math.PI * 300 * j) / 16000) : 0,
    ),
  )
  fs.writeFileSync(file, Buffer.from(await wav(frames, 16000).arrayBuffer()))
  const requests = []
  let crisis = false,
    generated = 0,
    chats = 0,
    voiceTurns = 0,
    calling = false
  const api = {
    info: async () => ({ connected: ['openrouter', 'elevenlabs'], sprite: '2' }),
    listen: async (bytes, type) => {
      requests.push(type)
      assert.equal(type, 'audio/wav')
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
      if (crisis) return 'Estoy en crisis y necesito ayuda urgente'
      if (calling)
        return ++voiceTurns === 1 ? 'Me cuesta terminar la presentación.' : 'Que le puedo ahorrar tiempo.'
      return requests.length === 1 ? 'una presentación comercial' : 'de mi proyecto. ¡SUSCRÍBETE!'
    },
    chat: async (turns, project, voice) => {
      chats++
      assert(voice)
      return {
        reply:
          turns.length === 1
            ? '¿Qué quieres que recuerde tu cliente al terminar?'
            : 'Podrías cerrar con una frase que explique el beneficio para tu cliente.',
        step: turns.length === 1 ? '' : 'Escribir el cierre de la presentación',
      }
    },
    plan: async () => 'Toma cinco minutos para respirar profundamente y relaja tu mente.',
    speak: async (text) => {
      generated++
      const characters = [...text]
      const scale = 1.3 / characters.length
      return {
        audio: fs.readFileSync('tests/hola.mp3', 'base64'),
        times: {
          characters,
          character_start_times_seconds: characters.map((_, i) => i * scale),
          character_end_times_seconds: characters.map((_, i) => (i + 1) * scale),
        },
      }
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
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + file,
      ],
    })
    const p = await browser.newPage({ locale: 'es-MX', viewport: { width: 390, height: 844 } })
    p.setDefaultTimeout(9500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (id) => p.locator('[data-do="' + id + '"]').click()
    const plain = async () =>
      assert.doesNotMatch(await p.innerText('body'), /OpenRouter|ElevenLabs|Sprite|Gateway|API|Fly\.io/i)
    await p.goto('http://127.0.0.1:' + server.address().port)
    await p.waitForSelector('[data-do=newTask]')
    await plain()
    await click('speak')
    await p.waitForSelector('.spoken.current')
    await p.waitForFunction(() => !document.querySelector('.reading'))
    await click('newTask')
    await p.fill('#task', 'Quiero preparar')
    const dialogs = []
    p.on('dialog', (d) => {
      dialogs.push(d.message())
      d.dismiss()
    })
    await click('mic')
    await p.waitForSelector('#scene.listening')
    await p.waitForFunction(() => document.getElementById('task').value.includes('presentación'))
    assert(await p.locator('#task').evaluate((el) => el.readOnly))
    await p.waitForFunction(
      () => Number(document.getElementById('scene').style.getPropertyValue('--level')) > 0.2,
    )
    await p.screenshot({ path: 'artifacts/escuchando.png', fullPage: true })
    await p.waitForFunction(() => document.getElementById('task').value.includes('proyecto'))
    await click('mic')
    await p.waitForFunction(() => !document.getElementById('task').readOnly)
    assert.match(await p.inputValue('#task'), /^Quiero preparar una presentación comercial de mi proyecto/)
    assert.doesNotMatch(await p.inputValue('#task'), /SUSCRÍBETE/)
    await p.click('.recoverText')
    assert.match(await p.inputValue('#task'), /SUSCRÍBETE/)
    await p.fill('#task', 'Quiero preparar una presentación comercial de mi proyecto')
    await p.click('[data-min="30"]')
    await click('saveTask')
    await click('review')
    await click('work')
    await plain()
    assert.match(await p.innerText('#panel'), /Enviar a Undilly/)
    await click('plan')
    await p.waitForSelector('[data-do=start]')
    await plain()
    assert.match(await p.innerText('#panel'), /problema resuelve/)
    assert.doesNotMatch(await p.innerText('#panel'), /cinco minutos/)
    await click('start')
    await p.waitForSelector('#clock')
    await plain()
    assert.match(await p.innerText('#panel'), /Tiempo restante/)
    await p.setViewportSize({ width: 1280, height: 860 })
    await p.waitForFunction(() => document.querySelector('#clock').textContent === '01:59')
    await p.screenshot({ path: 'artifacts/temporizador.png', fullPage: true })
    await p.evaluate(() => {
      const now = Date.now()
      Date.now = () => now + 121000
    })
    await p.waitForFunction(() => document.getElementById('clock').textContent === '00:00')
    assert.equal(await p.innerText('#clockLabel'), 'Tiempo cumplido')
    await p.locator('#voiceStatus').click()
    await plain()
    await p.locator('summary').click()
    assert.match(await p.innerText('#modal'), /OpenRouter/)
    await click('close')
    await click('home')
    await click('chat')
    calling = true
    await p.evaluate(() => {
      const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      window.streams = []
      navigator.mediaDevices.getUserMedia = async (params) => {
        const stream = await get(params)
        window.streams.push(stream)
        return stream
      }
    })
    await p.waitForTimeout(350)
    await p.screenshot({ path: 'artifacts/escribe.png', fullPage: true })
    await p.fill('#thought', 'Mi borrador')
    await click('startVoice')
    await p.waitForSelector('#callBar[data-phase=listening]')
    await p.waitForSelector('#thread .assistant .spoken.current', { timeout: 15000 })
    assert.equal(await p.evaluate(() => window.streams[0].getAudioTracks()[0].enabled), false)
    await p.waitForSelector('#callBar[data-phase=listening]')
    await p.waitForTimeout(400)
    await p.screenshot({ path: 'artifacts/voz.png', fullPage: true })
    await p.waitForSelector('#thread .assistant:nth-of-type(4) .spoken.current', { timeout: 15000 })
    assert.equal(await p.evaluate(() => window.streams.length), 1)
    await click('callControl')
    await p.waitForSelector('#callBar[data-phase=listening]')
    await click('callControl')
    assert.equal(await p.innerText('#callStatus'), 'Voz en pausa')
    await click('callControl')
    await p.setViewportSize({ width: 390, height: 844 })
    await p.waitForTimeout(400)
    await p.screenshot({ path: 'artifacts/voz-movil.png', fullPage: true })
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    await click('writeChat')
    assert.equal(await p.inputValue('#thought'), 'Mi borrador')
    assert.equal(await p.locator('#thread .user').count(), 2)
    assert.equal(await p.evaluate(() => window.streams[0].getAudioTracks()[0].readyState), 'ended')
    await click('startVoice')
    await p.waitForSelector('#callBar[data-phase=listening]')
    await click('hangup')
    assert.equal(await p.evaluate(() => window.streams[1].getAudioTracks()[0].readyState), 'ended')
    assert.equal(voiceTurns, 2)
    const before = { generated, chats }
    await p.fill('#thought', 'Quiero compartir mi contraseña por correo')
    await click('send')
    await p.waitForSelector('#panel [role=alert]')
    assert.match(await p.innerText('#panel [role=alert]'), /Por tu privacidad/)
    assert.doesNotMatch(await p.innerText('#thread'), /Quiero compartir/)
    assert.equal(await p.locator('[data-do=convert]').count(), 0)
    assert.equal(await p.inputValue('#thought'), '')
    crisis = true
    await click('startVoice')
    await p.waitForSelector('#panel .support')
    assert.match(await p.innerText('.support'), /servicios de emergencia/)
    assert.equal(await p.locator('#callBar, #thought, .proposal, [data-do=convert]').count(), 0)
    assert.equal(await p.evaluate(() => window.streams.at(-1).getAudioTracks()[0].readyState), 'ended')
    assert.deepEqual({ generated, chats }, before)
    await click('restartChat')
    await p.fill('#thought', 'Estoy en una crisis')
    await click('send')
    await p.waitForSelector('.support')
    assert.deepEqual({ generated, chats }, before)
    await click('restartChat')
    assert.equal(await p.locator('#thread .user').count(), 0)
    assert.deepEqual(dialogs, [])
    await plain()
    assert.deepEqual(errors, [])
    console.log(
      'OK · micrófono simulado, dictado progresivo, lectura sincronizada, privacidad y temporizador',
    )
  } finally {
    await browser?.close()
    server.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
