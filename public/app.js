import { code, locale, tr, setLanguage } from './language.js'
import { sampleText } from './i18n.js'
import { workspace, deadline, dateValue, fmt, icon } from './workspace.js'
import { reminder, hintMinutes } from './schedule.js'
import { routeView } from './route.js'
import { goals, trail, collectProjects, projectKey, projectTitle, suggestion } from './projects.js'
import { capture, conversationInput, reviewDictation } from './dictation.js'
const $ = (id) => document.getElementById(id)
const face = { mood: 'idle', speaking: false, letter: '' }
// Keep module paths local. V2 can register new rigs with the same face state.
const avatarRenderers = { headphones: () => import('./avatar.js') }
let currentRenderer
async function showAvatar(avatar) {
  face.avatar = avatar
  const el = $('figure')
  el.dataset.avatar = avatar.id
  if (currentRenderer === avatar.renderer) return
  const previous = currentRenderer
  currentRenderer = avatar.renderer
  try {
    const module = await avatarRenderers[avatar.renderer]()
    if (currentRenderer !== avatar.renderer) return
    if (previous) unmountAvatar?.()
    unmountAvatar = module.mount(el, face)
  } catch {
    currentRenderer = null
    el.title = tr('avatar.simple')
  }
}
let unmountAvatar
const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const arrow = '<svg viewBox="0 0 24 24"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>'
const mic =
  '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/></svg>'
const btn = (action, label, style = 'primary') =>
  '<button data-do="' +
  action +
  '" class="' +
  style +
  '">' +
  label +
  (style === 'primary' ? arrow : '') +
  '</button>'
const label = (s) => '<div class="tag">' + s + '</div>'
const quote = (s) => '<div class="card">' + esc(s) + '</div>'
const panel = $('panel'),
  modal = $('modal')
let state,
  view = 'home',
  draft = { task: '', why: '', block: 'lost' },
  timer,
  busy = false,
  recording,
  voice,
  voiceFrame,
  token = 0,
  notifier
const obstacles = () => ({
  lost: tr('obstacle.lost'),
  perfect: tr('obstacle.perfect'),
  distracted: tr('obstacle.distracted'),
  tired: tr('obstacle.tired'),
})
const available = (name) => state.info.connected.includes(name)
function toast(s) {
  clearTimeout(notifier)
  if (modal.open || overview.open) {
    const parent = modal.open ? modal : overview.querySelector('.mapInfo') || overview
    let n = parent.querySelector('[role=status]')
    if (!n) {
      n = document.createElement('p')
      n.setAttribute('role', 'status')
      parent.append(n)
    }
    n.textContent = s
    return
  }
  $('notice').textContent = s
  $('notice').hidden = false
  notifier = setTimeout(() => ($('notice').hidden = true), 4500)
}
async function call(path, data, audio = false, signal) {
  const headers = { 'X-Undilly': '1', 'X-Undilly-Language': code }
  if (state?.space) headers['X-Undilly-Space'] = state.space.id
  const options = { headers, signal: AbortSignal.timeout(25000) }
  if (data) {
    if (audio) options.signal = AbortSignal.timeout(22000)
    options.method = 'POST'
    headers['Content-Type'] = audio ? data.type : 'application/json'
    options.body = audio ? data : JSON.stringify({ ...data, revision: state.revision, id: state.active?.id })
  }
  if (signal) options.signal = AbortSignal.any([signal, options.signal])
  const response = await fetch('/api/' + path, options)
  if (response.status === 401 && state?.space) {
    document.body.textContent = tr('session.switching')
    location.replace('/')
    throw Error('401')
  }
  if (response.status === 429 && (await response.json().catch(() => null))?.error === 'daily')
    throw Error('daily')
  if (path === 'speak' && response.status === 402) {
    const result = await response.json()
    if (result.error === 'budget' && result.budget) state.budget = result.budget
  }
  if (response.status === 422) {
    const detail = await response.json().catch(() => null)
    if (detail?.guard) throw Object.assign(Error('guard'), { detail })
  }
  if (!response.ok) throw Error(String(response.status))
  const result = await response.json()
  if (data && result.revision && result.revision !== state?.revision) changes?.postMessage('update')
  return result
}
function mood(name) {
  face.mood = name
  $('mood').textContent = {
    idle: tr('mood.idle'),
    focus: tr('mood.focus'),
    happy: tr('mood.happy'),
    listening: tr('mood.listening'),
    thinking: tr('mood.thinking'),
    talking: tr('mood.talking'),
  }[name]
}
// Highlight the existing words without hiding the rest of the instruction.
let reading
function followSpeech(text, times) {
  if (!times?.characters?.length || !times.character_start_times_seconds?.length) return
  const node = [
    $('message'),
    $('focusTitle'),
    panel.querySelector('.card p'),
    panel.querySelector('#thread .assistant:last-child'),
  ].find((el) => el?.textContent === text)
  if (!node) return
  const words = [...times.characters.join('').matchAll(/\S+/gu)]
  const tokens = text.split(/(\s+)/)
  const spans = []
  const fragment = document.createDocumentFragment()
  for (const token of tokens) {
    if (!token.trim()) {
      fragment.append(token)
      continue
    }
    const span = document.createElement('span')
    span.textContent = token
    fragment.append(span)
    spans.push(span)
  }
  if (!spans.length || !words.length) return
  node.replaceChildren(fragment)
  node.classList.add('reading')
  const starts = spans.map(
    (_, i) => times.character_start_times_seconds[words[Math.floor((i * words.length) / spans.length)].index],
  )
  let position = -1
  reading = {
    advance(time) {
      while (position + 1 < spans.length && starts[position + 1] <= time) {
        spans[position]?.classList.remove('current')
        spans[++position].className = 'spoken current'
      }
    },
    clear() {
      node.classList.remove('reading')
      if (node.contains(spans[0])) node.textContent = text
    },
  }
}
function silence() {
  reading?.clear()
  reading = null
  token++
  if (voice) {
    voice.pause()
    voice = null
  }
  cancelAnimationFrame(voiceFrame)
  const speaker = document.querySelector('[data-do=speak]')
  speaker.title = available('elevenlabs') ? tr('voice.listen') : tr('voice.unavailable')
  speaker.setAttribute('aria-label', speaker.title)
  face.speaking = false
  face.letter = ''
  mood(state?.active?.started ? 'focus' : 'idle')
}

let autoVoice = false
function voiceLabel() {
  if (!state) return
  $('voiceStatus').textContent = autoVoice ? tr('voice.reading') : tr('voice.settings')
  $('voiceStatus').title = tr('voice.settings')
  const speaker = document.querySelector('[data-do=speak]')
  speaker.title = face.speaking
    ? tr('voice.stop')
    : available('elevenlabs')
      ? tr('voice.listen')
      : tr('voice.unavailable')
  speaker.setAttribute('aria-label', speaker.title)
}
function spokenText() {
  const a = state.active
  if (view === 'chat' && chat?.turns.length) return chat.turns.at(-1).content
  return a && !a.started && view === 'focus' ? a.step : $('message').textContent
}
const chars = (n) => n.toLocaleString(locale)
function demoNotice() {
  const { limit, remaining } = state.budget
  const visitor = state.budget.visitor

  if (visitor && visitor.limit - visitor.used <= limit - state.budget.used) {
    return (
      tr('voice.sessionLimit', { limit: chars(visitor.limit) }) +
      ' ' +
      (remaining ? tr('voice.tooFew', { remaining: chars(remaining) }) : tr('voice.exhausted')) +
      ' ' +
      tr('voice.typeInstead')
    )
  }
  if (remaining > 0)
    return (
      tr('voice.globalLimit', { limit: chars(limit) }) +
      ' ' +
      tr('voice.left', { count: remaining, number: chars(remaining) }) +
      ' ' +
      tr('voice.insufficient')
    )
  return tr('voice.demoReached', { limit: chars(limit) })
}
async function speak(text, session = null) {
  const old = face.speaking
  silence()
  if (old) return
  if (!available('elevenlabs')) return toast(tr('voice.narrationOff'))
  const key = token
  const end = () => {
    if (key === token) silence()
  }
  mood('thinking')
  try {
    const { audio, times, budget, cached } = await call('speak', { text }, false, session?.abort.signal)
    if (budget) state.budget = budget
    voiceLabel()
    if (key !== token) return
    const player = (voice = new Audio('data:audio/mpeg;base64,' + audio))
    player.onended = () => {
      if (key === token) {
        end()
        if (budget?.remaining === 0 && !cached) {
          autoVoice = false
          voiceLabel()
          if (session) leaveVoice()
          toast(demoNotice())
        } else if (session) afterReply(session)
      }
    }
    player.onerror = () => {
      if (key === token) {
        end()
        if (session) leaveVoice(tr('voice.playbackFailed'))
      }
    }
    await player.play()
    if (key !== token) return
    if (session) setCallPhase(session, 'speaking')
    face.speaking = true
    const speaker = document.querySelector('[data-do=speak]')
    speaker.title = tr('voice.stop')
    speaker.setAttribute('aria-label', speaker.title)
    mood('talking')
    if (cached) $('mood').textContent = tr('voice.saved')
    followSpeech(text, times)
    let index = 0
    function update() {
      if (
        key !== token ||
        !times?.characters ||
        !times.character_start_times_seconds ||
        !times.character_end_times_seconds
      )
        return
      reading?.advance(player.currentTime)
      while (times.character_start_times_seconds[index + 1] <= player.currentTime) index++
      face.letter =
        times.character_end_times_seconds[index] >= player.currentTime ? times.characters[index] : ' '
      voiceFrame = requestAnimationFrame(update)
    }
    update()
  } catch (e) {
    if (key !== token) return
    end()
    if (session) leaveVoice()
    autoVoice = false
    if (e.detail) return showGuard(e.detail)
    toast(
      e.message === '402'
        ? demoNotice()
        : e.name === 'NotAllowedError'
          ? tr('voice.tapSpeaker')
          : e.message === '429'
            ? tr('voice.wait')
            : tr('voice.retry'),
    )
    try {
      state.budget = await call('budget')
    } catch {}
    voiceLabel()
  }
}
function narrate() {
  if (autoVoice && !modal.open && !recording && !document.hidden) void speak(spokenText())
}
async function dictate(button) {
  if (recording) return recording.stop()
  if (!available('openrouter')) return toast(tr('dictation.unavailable'))
  if (!navigator.mediaDevices?.getUserMedia) return toast(tr('dictation.unsupported'))
  const target = button.closest('.field').querySelector('input,textarea')
  if (!target) return
  target.closest('.field').querySelector('.recoverText')?.remove()
  const original = target.value.trim()
  if (original.length >= target.maxLength) return toast(tr('dictation.full'))
  silence()
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
  } catch {
    return toast(tr('dictation.denied'))
  }
  const close = () => stream.getTracks().forEach((t) => t.stop())
  if (document.hidden || !target.isConnected) {
    close()
    return
  }
  const scene = $('scene')
  const bar = document.createElement('div')
  bar.className = 'dictation'
  bar.innerHTML =
    '<span class="bars" aria-hidden="true">' +
    '<i></i>'.repeat(17) +
    `</span><span role="status">${tr('dictation.listening')}</span><time>0:00 / 0:20</time>`
  const bars = [...bar.querySelectorAll('i')]
  const stopButton = button.innerHTML
  const label = button.getAttribute('aria-label')
  const title = button.title
  const jobs = [],
    pieces = []
  let release,
    interval,
    timeout,
    stopping = false,
    failed = false,
    daily = false,
    blocked = null,
    full = false,
    level = 0
  let rawText = ''
  function showText() {
    const ordered = []
    for (const part of pieces) {
      if (part === undefined) break
      if (part) ordered.push(part)
    }
    const raw = ordered.join(' ')
    rawText = [original, raw].filter(Boolean).join(' ')
    const joined = [original, reviewDictation(raw)].filter(Boolean).join(' ')
    target.value = joined.slice(0, target.maxLength)
    target.dispatchEvent(new Event('input', { bubbles: true }))
    target.scrollTop = target.scrollHeight
    target.scrollLeft = target.scrollWidth
    if (joined.length > target.maxLength) full = true
    if (joined.length >= target.maxLength && !stopping) {
      full = true
      void stop()
    }
  }
  function send(blob) {
    const index = jobs.length
    jobs.push(
      call('listen', blob, true)
        .then((result) => {
          if (blocked) return
          if (result.guard) {
            blocked = result
            void stop()
            return
          }
          const { transcript } = result
          pieces[index] = transcript.trim()
          showText()
        })
        .catch((e) => {
          if (e.message === 'daily') daily = true
          failed = true
          pieces[index] = ''
          showText()
        }),
    )
  }
  function meter(value) {
    level = Math.max(value, level * 0.79)
    face.level = level
    scene.style.setProperty('--level', level)
    bars.forEach(
      (b, i) =>
        (b.style.height = 4 + level * (10 + 9 * Math.abs(Math.sin(i * 4 + performance.now() / 170))) + 'px'),
    )
  }
  async function stop(error = false) {
    if (stopping) return
    stopping = true
    failed = failed || error
    clearInterval(interval)
    clearTimeout(timeout)
    document.removeEventListener('visibilitychange', hide)
    window.removeEventListener('pagehide', hide)
    close()
    face.level = 0
    scene.classList.remove('listening')
    scene.style.removeProperty('--level')
    button.disabled = true
    button.classList.remove('record')
    button.innerHTML = stopButton
    button.setAttribute('aria-label', label)
    button.title = title
    bar.classList.add('processing')
    bar.querySelector('[role=status]').textContent = tr('dictation.processing')
    mood('thinking')
    try {
      await release()
      await Promise.all(jobs)
    } catch {
      failed = true
    } finally {
      recording = null
      target.readOnly = false
      target.closest('.field').classList.remove('dictating')
      bar.remove()
      button.disabled = false
      mood('idle')
      if (!document.hidden) target.focus({ preventScroll: true })
    }
    if (blocked) {
      target.value = original
      target.dispatchEvent(new Event('input', { bubbles: true }))
      return showGuard(blocked)
    }
    if (rawText && rawText.length <= target.maxLength && rawText !== target.value) {
      const recover = document.createElement('button')
      recover.type = 'button'
      recover.className = 'minor recoverText'
      recover.textContent = tr('dictation.restore')
      recover.onclick = () => {
        target.value = rawText
        target.dispatchEvent(new Event('input', { bubbles: true }))
        target.focus()
      }
      target.addEventListener('input', () => recover.remove(), { once: true })
      target.closest('.field').append(recover)
    }
    if (daily) toast(tr('call.daily'))
    else if (failed) toast(tr('dictation.partial'))
    else if (!pieces.length) toast(tr('dictation.noSpeech'))
    else if (full) toast(tr('dictation.truncated'))
  }
  function hide() {
    if (document.hidden) void stop()
  }
  try {
    release = await capture(stream, send, meter, stop)
    recording = { stop }
    target.readOnly = true
    const field = target.closest('.field')
    field.classList.add('dictating')
    field.after(bar)
    button.classList.add('record')
    button.setAttribute('aria-label', tr('dictation.finish'))
    button.title = tr('dictation.finish')
    button.innerHTML = `<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>${tr('dictation.stop')}`
    mood('listening')
    scene.classList.add('listening')
    const started = performance.now()
    interval = setInterval(() => {
      const elapsed = Math.min(20, Math.floor((performance.now() - started) / 1000))
      bar.querySelector('time').textContent = '0:' + String(elapsed).padStart(2, '0') + ' / 0:20'
    }, 250)
    timeout = setTimeout(() => stop(), 20000)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', hide)
    stream.getAudioTracks()[0].onended = () => stop()
    if (document.hidden || stream.getAudioTracks()[0].readyState === 'ended') void stop()
  } catch {
    close()
    recording = null
    toast(tr('dictation.startFailed'))
  }
}
function message(text, m = 'idle') {
  $('message').textContent = text
  mood(m)
}
let lastNotified
function updateClock() {
  if (!$('clock')) return
  const a = state.active
  const s = Math.min(a.seconds, Math.max(0, Math.ceil((a.started + a.seconds * 1000 - Date.now()) / 1000)))
  $('clock').textContent = [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':')
  $('timeLeft').value = s
  if (s === 0) {
    clearInterval(timer)
    message(tr('timer.checkIn'))
    $('clockLabel').textContent = tr('timer.elapsed')
    $('timeHint').textContent = tr('timer.after')
    if (a.started !== lastNotified && Date.now() - a.started - a.seconds * 1000 < 2000) {
      lastNotified = a.started
      narrate()
    }
  }
}
function addMic(field) {
  const input = $(field)
  if (!input || !available('openrouter')) return
  const wrap = document.createElement('div')
  wrap.className = 'field'
  input.replaceWith(wrap)
  const caption = document.querySelector('label[for="' + field + '"]')
  const line = caption.closest('.fieldCaption') || document.createElement('div')
  if (!line.isConnected) {
    line.className = 'line micLabel'
    line.append(caption)
    wrap.append(line)
  } else {
    const note = line.nextElementSibling
    wrap.append(line, note)
  }
  wrap.append(input)
  line.insertAdjacentHTML(
    'beforeend',
    '<button id="mic-' +
      field +
      `" data-do="mic" class="dictateText" title="${tr('dictation.convert')}" aria-label="${tr('dictation.dictate')} ` +
      esc(caption.textContent.split('·')[0].trim() || tr('dictation.text')) +
      '">' +
      mic +
      `${tr('dictation.dictate')}</button>`,
  )
}
const route = routeView({ esc, btn })
let selectedProject = null,
  mapPin = null,
  mapMode = 'map'
const selectedGoal = () => goals(state).find((g) => g.key === selectedProject)
function logButton() {
  return (
    `<button class="allSteps" data-do="allDates" aria-haspopup="dialog">${tr('history.open')} ` +
    icon('go') +
    '</button>'
  )
}

const overview = $('overview')
const recentLimit = 6
const dayFormat = () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' })
const timeFormat = () =>
  new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: code === 'en',
  })
const editIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>'
function timeline(projects) {
  const project = projects.find((p) => p.key === selectedProject) || projects[0]
  if (!project) {
    message(tr('history.firstStep'))
    return (
      label(tr('history.progress')) +
      `<h1>${tr('history.firstIntro')} <em>${tr('history.goal')}</em></h1><p>${tr('history.intro')}</p>` +
      btn('newTask', tr('history.create'))
    )
  }
  selectedProject = project.key
  const { advances, latest, active } = project
  const count = advances.length
  const switcher =
    projects.length > 1
      ? `<div class="switchProject"><span>${tr('history.switchMenu')}</span><select id="projects" aria-label="${tr('history.switch')}">` +
        projects
          .map(
            (p, i) =>
              '<option value="' +
              i +
              '" ' +
              (p === project ? 'selected' : '') +
              '>' +
              (p.sample ? `${tr('history.samplePrefix')} ` : '') +
              esc(projectTitle(sampleText(p.task, p.sample, tr))) +
              '</option>',
          )
          .join('') +
        '</select></div>'
      : ''
  message(
    project.reached
      ? tr('history.achieved')
      : active
        ? tr('history.resume')
        : count
          ? tr('history.keepGoing')
          : tr('history.reveal'),
    count ? 'happy' : 'idle',
  )
  let html =
    '<div class="line projectTop">' +
    label(
      project.sample
        ? tr('history.sampleGoal')
        : project.reached
          ? tr('history.reached')
          : tr('history.mine'),
    ) +
    switcher +
    '</div>' +
    '<h1 class="projectTitle">' +
    esc(projectTitle(sampleText(project.task, project.sample, tr))) +
    '</h1>' +
    '<div class="projectCount"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' +
    tr('history.steps', { count }) +
    '</div>'
  html = '<div class="progressHead">' + html + (count ? logButton() : '') + '</div>' + route.preview(project)
  html += activeStep(project)
  if (count && count <= recentLimit) html += `<div class="line logHead"><b>${tr('history.recent')}</b></div>`
  if (count > recentLimit)
    html += `<small class="recentCaption">${tr('history.latestSteps', { shown: recentLimit, count })}</small>`
  if (!count) html += '<p class="emptySteps">' + (active ? tr('history.saved') : tr('history.empty')) + '</p>'
  html += timelineRows(project, recentLimit)
  if (project.reached) return html
  if (state.active)
    return (
      html +
      (active ? '' : `<small>${tr('history.another')}</small>`) +
      btn('focus', active ? tr('history.continue') : tr('history.returnSession')) +
      btn('projectChat', tr('history.discuss'), 'secondary')
    )
  return (
    html +
    (latest
      ? btn('resume' + latest.index, tr('history.resumeGoal'))
      : project.pending.length
        ? '<button class="primary" data-do="review" data-id="' +
          esc(project.pending[0].id) +
          `">${tr('history.review')}</button>`
        : btn('mapAdd', tr('history.add'))) +
    btn('projectChat', tr('history.discuss'), 'secondary')
  )
}

function activeStep(project) {
  const { active } = project
  const pending = pendingTask(project.task)
  const next = pending?.title || project.next
  if (project.reached) return ''
  if (!active && !next) return ''
  return (
    '<div class="upNext"><b>' +
    (active ? tr('history.active') : tr('history.next')) +
    '</b>' +
    esc(active?.step || sampleText(next, pending?.sample, tr)) +
    (!active && pending ? '<small class="dueNote">' + fmt(pending.due) + '</small>' : '') +
    '</div>'
  )
}
function timelineRows({ advances, sample }, limit = Infinity) {
  const count = advances.length
  let html = ''
  let day = ''
  let group = 0
  for (let i = count - 1; i >= Math.max(0, count - limit); i--) {
    const { record, index } = advances[i]
    const date = new Date(record.ended)
    const formatted = dayFormat().format(date)
    if (formatted !== day) {
      if (day) html += '</ol>'
      html +=
        '<h2 class="timelineDay" data-group="' +
        group++ +
        '">' +
        formatted +
        '</h2><ol class="timeline" reversed start="' +
        (i + 1) +
        '">'
      day = formatted
    }
    const title = record.progress ? tr('history.edit') : tr('history.log')
    html +=
      '<li ' +
      (i === count - 1 ? 'class="newest"' : '') +
      '><span class="stepNumber" aria-hidden="true">' +
      (i + 1) +
      '</span>' +
      '<div class="stepBody"><div class="stepMeta"><time datetime="' +
      date.toISOString() +
      '">' +
      timeFormat().format(date) +
      '</time>' +
      (i === count - 1 ? `<span class="lastStep">${tr('history.latest')}</span>` : '') +
      (record.completedTask
        ? `<span>${tr('history.complete')}</span>`
        : record.progress
          ? ''
          : `<span>${tr('history.suggestion')}</span>`) +
      '</div>' +
      '<p>' +
      esc(
        sampleText(
          record.progress || (record.completedTask ? record.step : suggestion(record.step)),
          record.completedTask && sample,
          tr,
        ),
      ) +
      '</p></div>' +
      '<button class="editStep" title="' +
      title +
      '" aria-label="' +
      title +
      ` ${tr('history.stepNumber')} ` +
      (i + 1) +
      '" data-do="note" data-index="' +
      index +
      '">' +
      editIcon +
      '</button></li>'
  }
  if (day) html += '</ol>'
  return html
}
function showOverview(index, flash = false) {
  const project = selectedGoal()
  if (!project) return overview.close()
  const { advances } = project
  const dates = [...new Set(advances.map((x) => dayFormat().format(x.record.ended)).reverse())]
  const n = advances.length
  const oldY = overview.open ? overview.scrollTop : 0
  const choose =
    dates.length > 1
      ? `<label for="byDay">${tr('history.jump')}</label><select id="byDay"><option value="">${tr('history.allDates')}</option>` +
        dates.map((d, i) => '<option value="' + i + '">' + d + '</option>').join('') +
        '</select>'
      : ''
  const meta = esc(projectTitle(sampleText(project.task, project.sample, tr)))
  const list = goals(state)
  const counts =
    (project.sample ? `${tr('history.samplePrefix')} ` : '') +
    tr('history.steps', { count: n }) +
    (dates.length ? ' ' + tr('history.days', { count: dates.length }) : '')
  const chooseGoal =
    list.length < 2
      ? ''
      : `<div class="switchProject"><span>${tr('history.switchMenu')}</span><select id="fullGoals" aria-label="${tr('history.switch')}">` +
        list
          .map(
            (g, i) =>
              '<option value="' +
              i +
              '" ' +
              (g.key === project.key ? 'selected' : '') +
              '>' +
              (g.sample ? `${tr('history.samplePrefix')} ` : '') +
              esc(projectTitle(sampleText(g.task, g.sample, tr))) +
              '</option>',
          )
          .join('') +
        '</select></div>'
  overview.innerHTML =
    `<div class="fullBar"><div class="mapBrand"><img src="/logo.svg" alt="">${tr('history.goals')}</div><div class="routeTabs"><button data-do="mapTab" aria-pressed="` +
    (mapMode === 'map') +
    `">${tr('history.map')}</button><button data-do="allDates" aria-pressed="` +
    (mapMode === 'log') +
    `">${tr('history.history')}</button></div><button data-do="exitOverview" class="chip" autofocus>${tr('history.close')}</button></div>` +
    (mapMode === 'map'
      ? '<div class="expedition"><div class="line routeHeading"><div><h1 id="fullTitle">' +
        meta +
        '</h1><div class="stats">' +
        icon('check') +
        counts +
        '<span>·</span>' +
        (project.reached ? tr('history.reached') : tr('history.pending', { count: project.pending.length })) +
        '</div></div>' +
        chooseGoal +
        '</div>' +
        route.map(project, mapPin, flash) +
        '</div>'
      : '<div class="fullColumns"><div class="fullSummary"><h1 class="projectTitle" id="fullTitle">' +
        meta +
        '</h1><p class="overviewCount">' +
        counts +
        '</p>' +
        activeStep(project) +
        chooseGoal +
        choose +
        `</div><section aria-label="${tr('history.all')}" class="allRows">` +
        (timelineRows(project) || `<p>${tr('history.emptyHistory')}</p>`) +
        '</section></div>')
  if ($('landscape'))
    $('landscape').onchange = (e) => {
      mapPin = Number(e.target.value)
      showOverview()
      overview.scrollTop = 0
      $('landscape').focus({ preventScroll: true })
    }
  if ($('fullGoals'))
    $('fullGoals').onchange = (e) => {
      selectedProject = list[Number(e.target.value)].key
      mapPin = null
      render()
      showOverview()
      overview.scrollTop = 0
      $('fullGoals').focus({ preventScroll: true })
    }
  if (!overview.open) {
    silence()
    overview.showModal()
  }
  overview.scrollTop = oldY
  if (mapMode === 'log' && index !== undefined)
    overview.querySelector('[data-index="' + index + '"]')?.focus({ preventScroll: true })
  if ($('byDay'))
    $('byDay').onchange = (e) => {
      overview.querySelector('[aria-current]')?.removeAttribute('aria-current')
      if (!e.target.value) {
        overview.scrollTop = 0
        return
      }
      const heading = overview.querySelector('[data-group="' + Number(e.target.value) + '"]')
      heading.setAttribute('aria-current', 'true')
      heading.scrollIntoView({ block: 'start' })
    }
}
overview.addEventListener('close', () => {
  if (overview.open) return
  overview.replaceChildren()
  panel.querySelector(mapMode === 'map' ? '.mapPreview' : '.allSteps')?.focus({ preventScroll: true })
})
function editProgress(index) {
  const record = state.history[index]
  if (!record?.done) return
  silence()
  modal.innerHTML =
    `<div class="line"><h2>${tr('history.done')}</h2>` +
    btn('close', '✕', 'circle') +
    '</div><p>' +
    esc(projectTitle(sampleText(record.task, selectedGoal()?.sample, tr))) +
    ' · ' +
    dayFormat().format(record.ended) +
    ' · ' +
    timeFormat().format(record.ended) +
    '</p><div class="upNext"><b>' +
    (record.completedTask ? tr('history.complete') : tr('history.suggestion')) +
    '</b>' +
    esc(sampleText(record.step, record.completedTask && selectedGoal()?.sample, tr)) +
    `</div><label for="noteText">${tr('history.progressLabel')}</label><textarea id="noteText" maxlength="160" rows="3" placeholder="${tr('history.placeholder')}">` +
    esc(sampleText(record.progress, record.completedTask && selectedGoal()?.sample, tr)) +
    '</textarea>' +
    btn('saveNote', tr('history.save'))
  modal.dataset.recordId = record.id
  modal.showModal()
  $('noteText').focus()
}

const ui = workspace({ esc, label, btn })
let model = {},
  currentId,
  chat,
  preset = 0
const activeSample = () => state.tasks.find((item) => item.id === state.active?.taskId)?.sample
const currentTask = () => state.tasks.find((t) => t.id === currentId && !t.completed)
function pendingTask(project) {
  const pending = state.tasks
    .filter((t) => !t.completed && projectKey(t.project) === projectKey(project))
    .sort((x, y) => x.due - y.due)
  const record = state.history.find((r) => r.done && projectKey(r.task) === projectKey(project))
  return pending.find((t) => t.id === record?.nextTaskId) || pending[0]
}
function taskDraft(t) {
  return { task: t.project, taskId: t.id, why: t.motive || '', block: 'lost' }
}
function openChat(origin, restart = false) {
  const a = state.active
  const task = origin === 'review' ? currentTask() : null
  if (origin === 'review' && !task) return go('home')
  const project = origin === 'history' ? selectedGoal()?.task : origin === 'focus' ? a?.task : task?.project
  const adjust =
    a &&
    !a.started &&
    (origin === 'focus' ||
      (task?.id && task.id === a.taskId) ||
      (origin === 'history' && project && projectKey(project) === projectKey(a.task)))
      ? a
      : null
  const taskId = task?.id || adjust?.taskId
  if (
    !restart &&
    chat &&
    chat.origin === origin &&
    chat.taskId === taskId &&
    chat.adjustId === adjust?.id &&
    chat.project === (adjust?.task || project || '') &&
    chat.original === adjust?.step
  )
    return go('chat')
  chat = {
    origin,
    project: adjust?.task || project || '',
    taskId,
    title: task?.title || adjust?.target,
    sample:
      task?.sample ||
      (origin === 'history' ? selectedGoal()?.sample : origin === 'focus' ? activeSample() : undefined),
    adjustId: adjust?.id,
    original: adjust?.step,
    text: '',
    turns: [],
    step: '',
    minutes: null,
    local: false,
  }
  go('chat')
}
function closeChat() {
  if (chat.origin === 'review') return review(chat.taskId)
  if (chat.origin === 'history') selectedProject = projectKey(chat.project)
  go(chat.origin === 'focus' && !state.active ? 'home' : chat.origin)
}
function localDay(offset = 0) {
  const day = new Date(Date.now())
  day.setDate(day.getDate() + offset)
  return dateValue(day.getTime()).slice(0, 10)
}
function slotTime(hour) {
  const date = $('due').value
  return date ? new Date(date + 'T' + String(hour).padStart(2, '0') + ':00').getTime() : NaN
}
function deadlineTime() {
  if (preset) return Date.now() + preset * 60000
  const slot = $('periods').querySelector('[aria-pressed="true"]')
  return slot ? slotTime(slot.dataset.hour) : NaN
}
function showDue(hour) {
  $('notice').hidden = true
  const input = $('due')
  input.min = localDay()
  let available = false
  for (const b of $('periods').querySelectorAll('[data-hour]')) {
    const time = slotTime(b.dataset.hour)
    b.disabled = !(time > Date.now())
    if (!b.disabled) available = true
    b.setAttribute('aria-pressed', !b.disabled && hour === b.dataset.hour)
  }
  const due = deadlineTime()
  let hint = ''
  if (due > Date.now()) {
    const date = dateValue(due).slice(0, 10)
    const day =
      date === localDay()
        ? tr('date.today')
        : date === localDay(1)
          ? tr('date.tomorrow')
          : dayFormat().format(due)
    hint = tr('date.when', {
      day,
      time: new Date(due).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true }),
    })
  } else if (input.value && !available) hint = tr('date.past')
  $('dateHint').textContent = hint
}
function setDue(minutes, mode = 'preset', restore) {
  preset = minutes
  const custom = mode === 'customDue'
  const input = $('due')
  for (const b of $('deadline').querySelectorAll('.chip')) {
    const picked = b.dataset.do === mode && (mode !== 'preset' || Number(b.dataset.min) === minutes)
    b.classList.toggle('selected', picked)
    b.setAttribute('aria-pressed', picked)
    if (b.dataset.do === 'customDue') b.setAttribute('aria-expanded', custom)
  }
  $('customFields').hidden = !custom
  if (restore) input.value = restore.date
  else if (!custom) input.value = mode === 'tomorrow' ? localDay(1) : ''
  $('periods').hidden = !input.value
  showDue(restore?.hour)
  if (custom && !restore) {
    input.focus()
    try {
      input.showPicker?.()
    } catch {
      /* Native date field remains available. */
    }
  }
}
function readDue() {
  const due = deadlineTime()
  if (!(due > Date.now())) {
    showDue()
    const slot = $('periods').querySelector('button:enabled')
    if ($('due').value && slot) {
      slot.focus()
      toast(tr('date.pickPeriod'))
    } else {
      ;($('customFields').hidden ? $('deadline').querySelector('.chip') : $('due')).focus()
      toast(tr('date.pickDate'))
    }
    return null
  }
  return due
}
function dates(minutes) {
  preset = 0
  $('due').oninput = () => {
    $('periods').hidden = !$('due').value
    showDue()
  }
  if (minutes) setDue(minutes)
}
function updateNext() {
  if (!$('next')) return
  $('deadline').hidden = !$('next').value.trim()
  $('taskMotive').closest('details').hidden = $('deadline').hidden
}
function displayWorkspace() {
  const projects = collectProjects(state.history, state.active)
  const t = currentTask()
  if (view === 'home') {
    const due = state.tasks.filter((x) => reminder(x))
    message(
      due.length
        ? tr('companion.pending')
        : state.active
          ? tr('companion.resume')
          : (state.profile.name ? state.profile.name + ', ' : '') + tr('companion.start'),
    )
    panel.innerHTML = ui.dashboard(state, projects)
  } else if (view === 'form') {
    message(tr('companion.schedule'))
    panel.innerHTML = ui.form(model, state.tasks, projects)
    if ($('group')) {
      const updateGoal = () => {
        $('goalField').hidden = !!$('group').value
        const sample = state.tasks.some((t) => t.sample && t.project === $('group').value)
        message(sample ? tr('companion.sample') : tr('companion.schedule'))
      }
      $('group').onchange = updateGoal
      updateGoal()
    }
    for (const input of [$('task'), $('goalName')])
      if (input) {
        const note = $(input.getAttribute('aria-describedby'))
        const trigger = note.previousElementSibling.querySelector('.hintToggle')
        const reveal = (show) => {
          note.hidden = !show
          trigger.setAttribute('aria-expanded', String(show))
        }
        input.addEventListener('focus', () => {
          if (!input.value) reveal(true)
        })
        input.addEventListener('input', () => {
          if (input.value.length > 0) reveal(false)
        })
        input.addEventListener('blur', (e) => {
          if (e.relatedTarget !== trigger && !e.relatedTarget) reveal(false)
        })
        for (const el of [trigger, input])
          el.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') reveal(false)
          })
      }
    addMic('task')
    dates(model.minutes)
  } else if (view === 'review' && t) {
    message(reminder(t) ? tr('companion.followUp') : tr('companion.begin'))
    panel.dataset.reviewSlot = String(reminder(t))
    panel.innerHTML = ui.review(t, state.active, state.profile.goal)
  } else if (view === 'chat') {
    message(
      chat.guard
        ? chat.guard.guard === 'crisis'
          ? tr('companion.safety')
          : tr('companion.rephrase')
        : chat.adjustId
          ? tr('companion.adjust')
          : chat.turns.length
            ? tr('companion.nextStep')
            : tr('companion.greeting'),
    )
    panel.innerHTML = ui.chatBox(chat, available('elevenlabs'), available('openrouter'), !!voiceSession)
    if (chat.guard?.guard === 'crisis') return true
    if (voiceSession) {
      $('thread').scrollTop = $('thread').scrollHeight
      return true
    }
    const thread = $('thread')
    thread.scrollTop = thread.scrollHeight
    $('thought').oninput = () => (chat.text = $('thought').value)
    $('thought').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        $('panel').querySelector('[data-do=send]').click()
      }
    }
  } else return false
  return true
}
function go(dest) {
  $('notice').hidden = true
  view = dest
  render()
}
function review(id) {
  currentId = id
  if (!currentTask()) return go('home')
  go('review')
}
async function saveTask(payload) {
  state = { ...state, ...(await call('task', payload)) }
}
let voiceSession = null
const callLabels = () => ({
  opening: tr('call.opening'),
  listening: tr('mood.listening'),
  processing: tr('call.processing'),
  thinking: tr('mood.thinking'),
  speaking: tr('call.speaking'),
  paused: tr('call.paused'),
})
function setCallPhase(session, phase) {
  if (session !== voiceSession) return
  session.phase = phase
  const scene = $('scene'),
    listening = phase === 'listening'
  scene.classList.toggle('listening', listening)
  scene.classList.add('voiceActive')
  scene.querySelector('.listeningHint').textContent = tr('call.pauseHint')
  if (!listening) {
    face.level = 0
    scene.style.removeProperty('--level')
    $('callBar').style.removeProperty('--loud')
  }
  $('callBar').dataset.phase = phase
  $('callStatus').textContent = callLabels()[phase]
  $('callAction').hidden = !['speaking', 'listening', 'paused'].includes(phase)
  $('callAction').textContent =
    phase === 'speaking' ? tr('call.interrupt') : phase === 'paused' ? tr('call.resume') : tr('call.pause')
  message(
    phase === 'opening'
      ? tr('call.permission')
      : phase === 'paused'
        ? tr('call.resumeHint')
        : phase === 'speaking'
          ? tr('call.interruptHint')
          : listening
            ? tr('call.listening')
            : tr('call.wait'),
    listening ? 'listening' : phase === 'paused' ? 'idle' : phase === 'speaking' ? 'talking' : 'thinking',
  )
}
function leaveVoice(reason) {
  const session = voiceSession
  if (!session) return
  voiceSession = null
  session.abort.abort()
  session.input?.close()
  clearTimeout(session.timer)
  silence()
  face.level = 0
  $('scene').classList.remove('listening', 'voiceActive')
  $('scene').style.removeProperty('--level')
  $('scene').querySelector('.listeningHint').textContent = tr('call.stopHint')
  if (view === 'chat') render()
  if (reason) toast(reason)
}
function readyForTurn(session) {
  if (session !== voiceSession) return
  if (document.hidden) return leaveVoice()
  clearTimeout(session.timer)
  setCallPhase(session, 'listening')
  session.input.listen()
}
function afterReply(session) {
  if (session !== voiceSession) return
  silence()
  // Let the last syllable die away before enabling the device again.
  clearTimeout(session.timer)
  session.timer = setTimeout(() => readyForTurn(session), 240)
}
function callControl() {
  const session = voiceSession
  if (!session) return
  if (session.phase === 'speaking') return afterReply(session)
  if (session.phase === 'paused') return readyForTurn(session)
  if (session.phase === 'listening') {
    session.input.mute()
    setCallPhase(session, 'paused')
    session.timer = setTimeout(() => {
      if (voiceSession === session) leaveVoice(tr('call.idle'))
    }, 60000)
  }
}

async function handleSpeech(session, blob) {
  if (voiceSession !== session) return
  setCallPhase(session, 'processing')
  try {
    const result = await call('listen', blob, true, session.abort.signal)
    if (session !== voiceSession) return
    if (result.guard) return showGuard(result)
    const text = reviewDictation(result.transcript.trim())
    if (!text) {
      toast(tr('call.repeat'))
      return readyForTurn(session)
    }
    setCallPhase(session, 'thinking')
    await sendChat(session, text)
  } catch (error) {
    if (session !== voiceSession) return
    leaveVoice(
      error.message === 'daily'
        ? tr('call.daily')
        : error.message === '429'
          ? tr('call.slow')
          : error.message === '409'
            ? tr('call.stale')
            : tr('call.failed'),
    )
  }
}
async function startVoice() {
  if (voiceSession || view !== 'chat') return
  if (state.budget?.remaining === 0) return toast(demoNotice())
  const session = (voiceSession = { abort: new AbortController(), phase: 'opening' })
  render()
  setCallPhase(session, 'opening')
  try {
    session.input = conversationInput({
      level(value, speech) {
        if (voiceSession !== session || session.phase !== 'listening') return
        const volume = Math.max(value, face.level * 0.76 || 0)
        face.level = volume
        $('scene').style.setProperty('--level', volume)
        $('callBar').style.setProperty('--loud', volume)
        $('callBar').classList.toggle('speakingNow', speech)
      },
      turn: (blob) => void handleSpeech(session, blob),
      error: (kind) => {
        if (session === voiceSession)
          leaveVoice(kind === 'idle' ? tr('call.timeout') : tr('call.disconnected'))
      },
    })
    session.timer = setTimeout(() => {
      if (voiceSession === session) leaveVoice(tr('call.permissionFailed'))
    }, 30000)
    await session.input.open()
    readyForTurn(session)
  } catch (e) {
    if (session === voiceSession)
      leaveVoice(e.name === 'NotAllowedError' ? tr('call.allow') : tr('call.unavailable'))
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leaveVoice(tr('call.switched'))
})
window.addEventListener('pagehide', () => leaveVoice())
window.addEventListener('resize', () => {
  const thread = $('thread')
  if (voiceSession && thread) thread.scrollTop = thread.scrollHeight
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && voiceSession) leaveVoice(tr('call.ended'))
})

function showGuard(detail) {
  silence()
  if (view === 'chat' && chat) {
    // Keep a blocked turn out of later requests and hide any previous task proposal.
    chat.guard = detail
    chat.text = chat.step = ''
    chat.minutes = null
    if (voiceSession) leaveVoice()
    else render()
    return
  }
  if (detail.guard !== 'crisis') return toast(detail.reply)
  const dialog = document.createElement('dialog')
  dialog.className = 'safetyDialog'
  dialog.setAttribute('aria-label', tr('safety.immediate'))
  const p = document.createElement('p')
  p.textContent = detail.reply
  const close = document.createElement('button')
  close.className = 'primary'
  close.textContent = tr('common.close')
  close.onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  dialog.append(p, close)
  document.body.append(dialog)
  dialog.showModal()
}
async function sendChat(session = null, spoken = '') {
  const text = session ? spoken : $('thought').value.trim()
  if (!text) {
    $('thought').focus()
    return toast(tr('chat.enter'))
  }
  if (!session) chat.text = text
  silence()
  mood('thinking')
  const turns = [...chat.turns, { role: 'user', content: text }]
  if (!session) $('thought').readOnly = true
  const pending = document.createElement('p')
  pending.className = 'user'
  pending.textContent = tr('chat.sending')
  const thread = $('thread')
  const typing = document.createElement('p')
  typing.className = 'typing'
  typing.setAttribute('role', 'status')
  typing.innerHTML = `${tr('chat.thinking')}<span aria-hidden="true"><i></i><i></i><i></i></span>`
  thread.append(pending, typing)
  thread.scrollTop = thread.scrollHeight
  try {
    const answer = await call(
      'chat',
      {
        turns: turns.slice(-9),
        project: chat.project,
        taskId: chat.taskId,
        adjustId: chat.adjustId,
        voice: !!session,
      },
      false,
      session?.abort.signal,
    )
    if (session && session !== voiceSession) return
    if (answer.guard) return showGuard(answer)
    chat.guard = null
    chat.turns = [...turns, { role: 'assistant', content: answer.reply }].slice(-20)
    if (!session) chat.text = ''
    chat.local = answer.local
    chat.step = answer.step
    chat.minutes = hintMinutes(text) || chat.minutes
    render()
    if (session) {
      setCallPhase(session, 'thinking')
      await speak(answer.reply, session)
    } else if (autoVoice && !document.hidden) void speak(answer.reply)
  } finally {
    pending.remove()
    typing.remove()
    if (!session) {
      if ($('thought')) {
        $('thought').readOnly = false
        $('thought').focus({ preventScroll: true })
      }
      if (chat?.text) mood('idle')
    }
  }
}
const loadingLabels = () => ({
  snooze: tr('loading.snooze'),
  saveTask: tr('loading.task'),
  complete: tr('loading.save'),
  later: tr('loading.snooze'),
  send: tr('mood.thinking'),
  plan: tr('loading.prepare'),
  start: tr('loading.start'),
  done: tr('loading.save'),
  saveNote: tr('loading.save'),
  applyStep: tr('loading.save'),
  saveprofile: tr('loading.save'),
  saveMotive: tr('loading.save'),
  smaller: tr('loading.adjust'),
  mapComplete: tr('loading.save'),
  reachGoal: tr('loading.save'),
  reopenGoal: tr('loading.open'),
  refresh: tr('loading.refresh'),
  enable: tr('loading.enable'),
  disable: tr('loading.disable'),
  cancel: tr('loading.back'),
  reset: tr('loading.delete'),
  link: tr('loading.link'),
  logout: tr('loading.logout'),
  examples: tr('loading.prepare'),
  mic: tr('loading.microphone'),
  speak: tr('loading.audio'),
  sample: tr('loading.audio'),
})
function feedback(b, op) {
  const text = loadingLabels()[op]
  if (!text || recording) return () => {}
  const compact = b.classList.contains('circle') || op === 'send' || op === 'mic'
  const old = b.innerHTML
  const wasDisabled = b.disabled
  b.setAttribute('aria-busy', 'true')
  b.disabled = true
  if (!compact) b.textContent = text
  const slow = setTimeout(() => toast(tr('loading.slow')), 6000)
  return () => {
    clearTimeout(slow)
    b.removeAttribute('aria-busy')
    b.disabled = wasDisabled
    if (!compact) b.innerHTML = old
  }
}
let pushActive = false
const support = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
function alerts() {
  modal.innerHTML =
    `<div class="line"><h2>${tr('alerts.title')}</h2>` +
    btn('close', '✕', 'circle') +
    `</div><p>${tr('alerts.introduction')}</p><p>${tr('alerts.frequency')}</p>` +
    (support()
      ? `<p>${tr('alerts.permission')}</p>` +
        btn(pushActive ? 'disable' : 'enable', pushActive ? tr('alerts.off') : tr('alerts.on'))
      : `<p>${tr('alerts.unsupported')}</p>`)
  if (!modal.open) modal.showModal()
}
async function togglePush(enable) {
  if (enable && (await Notification.requestPermission()) !== 'granted') return toast(tr('alerts.denied'))
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (enable) {
    const { key } = await call('push-key', {})
    if (sub) {
      const bytes = new Uint8Array(sub.options.applicationServerKey)
      if (
        btoa(String.fromCharCode(...bytes))
          .replaceAll('+', '-')
          .replaceAll('/', '_')
          .replaceAll('=', '') !== key
      ) {
        await sub.unsubscribe()
        sub = null
      }
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  }
  if (sub) {
    await call('push', { subscription: sub.toJSON(), remove: !enable })
    if (!enable) await sub.unsubscribe()
  }
  pushActive = enable
  alerts()
  toast(enable ? tr('alerts.enabled') : tr('alerts.disabled'))
}
function checkDue() {
  if (!state) return
  const box = $('checkin')
  const now = Date.now()
  const visible = view === 'review' && currentTask()
  if (visible && !busy && !modal.open && String(reminder(visible, now)) !== panel.dataset.reviewSlot) {
    displayWorkspace()
    if (!document.hidden) toast(tr('alerts.prompt'))
  }
  const due = state.tasks
    .filter((t) => reminder(t, now) && !(view === 'review' && currentId === t.id))
    .sort((a, b) => a.due - b.due)
  const t = due[0]
  box.hidden = !t
  document.title = t ? tr('alerts.pageTitle', { count: due.length }) : tr('alerts.home')
  if (!t) {
    box.replaceChildren()
    box.dataset.key = ''
    return
  }
  const key = due.map((x) => x.id + '-' + reminder(x, now)).join(',')
  if (box.dataset.key === key) return
  box.dataset.key = key
  box.innerHTML =
    `<span><b>${tr('alerts.checkIn')}</b>` +
    esc(t.title) +
    '</span><button class="chip" data-do="review" data-id="' +
    esc(t.id) +
    `">${tr('alerts.review')}` +
    (due.length > 1 ? ' (' + due.length + ')' : '') +
    '</button><button class="minor" data-do="snooze" data-id="' +
    esc(t.id) +
    `">${tr('alerts.later')}</button>`
  if (view === 'home' && !modal.open && !busy) displayWorkspace()
  if (!modal.open && !busy && !document.hidden && !recording) toast(tr('alerts.checkTask'))
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    box.animate(
      [
        { opacity: 0.3, transform: 'translateY(-10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 450 },
    )
}
const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('undilly-tasks') : null
async function syncWorkspace() {
  if (!state || busy || recording || modal.open || overview.open) return
  const revision = state.revision
  try {
    const latest = await call('state')
    if (
      latest.revision === revision ||
      state.revision !== revision ||
      busy ||
      recording ||
      modal.open ||
      overview.open
    )
      return
    if (['home', 'review', 'history', 'chat'].includes(view)) {
      state = latest
      if (view !== 'chat') render()
      else checkDue()
    } else if (['form', 'finish', 'block', 'focus'].includes(view)) {
      if (latest.active?.id === state.active?.id && latest.active?.started === state.active?.started) {
        state = latest
        checkDue()
      }
    }
  } catch {}
}
function watchReminders() {
  if (changes)
    changes.onmessage = (event) => {
      if (event.data === 'session') {
        document.body.textContent = tr('session.switching')
        location.replace('/')
      } else void syncWorkspace()
    }
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  window.addEventListener('focus', () => {
    if (modal.open || overview.open || busy || recording) void call('budget').catch(() => {})
    else void syncWorkspace()
  })
  setInterval(checkDue, 10000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDue()
  })
  if (support()) {
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg) void reg.update().catch(() => {})
        return reg?.pushManager.getSubscription()
      })
      .then((s) => {
        pushActive = !!s && state.pushEnabled && Notification.permission === 'granted'
      })
      .catch(() => {})
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.open && !busy && !recording && !modal.open && view === 'home') review(e.data.open)
      checkDue()
    })
  }
  const id = new URLSearchParams(location.search).get('review')
  if (id) {
    review(id)
    window.history.replaceState(null, '', '/')
  }
}

function render() {
  const old = panel.dataset.page
  panel.dataset.page = view
  renderPage()
  checkDue()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    panel.animate(
      [
        { opacity: 0.48, transform: 'translateY(7px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 220, easing: 'ease-out' },
    )
  }
  if (old && old !== view && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start' })
}
function renderPage() {
  void showAvatar(state.companion.avatar)
  voiceLabel()
  document.querySelector('[data-do=speak]').hidden = view === 'chat' && !!chat?.guard
  silence()
  clearInterval(timer)
  const { active: a, history: h } = state
  for (const b of document.querySelectorAll('nav button'))
    b.classList.toggle(
      'active',
      b.dataset.do ===
        (view === 'history' || (view === 'chat' && chat.origin === 'history') ? 'history' : 'home'),
    )
  const projects = collectProjects(h, a)
  const current = projects.find((p) => p.key === projectKey(a?.task || draft.task))
  const returning = !!current?.advances.length
  const reference = current?.next && !draft.taskId ? current.next : ''
  panel.classList.toggle('progressView', view === 'history')
  if (displayWorkspace()) return
  if (view === 'history') {
    const all = goals(state)
    panel.innerHTML = timeline(all)
    if (!all.some((g) => g.sample === 'cv'))
      panel.insertAdjacentHTML('beforeend', btn('examples', tr('sample.explore'), 'secondary'))
    if ($('projects'))
      $('projects').onchange = (e) => {
        selectedProject = all[Number(e.target.value)].key
        render()
        $('projects').focus({ preventScroll: true })
      }
  } else if (a) {
    const duration = a.seconds === 30 ? tr('focus.short') : tr('focus.long')
    if (view === 'finish') {
      message(tr('focus.log'))
      panel.innerHTML =
        label(tr('focus.number', { number: current.advances.length + 1 })) +
        `<h1>${tr('focus.doneIntro')} <em>${tr('focus.doneEnd')}</em></h1><p>` +
        esc(projectTitle(sampleText(a.task, activeSample(), tr))) +
        `</p><label for="progress">${tr('focus.progress')} <small>${tr('focus.optional')}</small></label><textarea id="progress" rows="2" maxlength="160" placeholder="${tr('focus.example')}"></textarea><label for="next">${tr('history.next')} <small>${tr('focus.optional')}</small></label><input id="next" maxlength="140" placeholder="${tr('focus.nextExample')}">` +
        ui.taskMotive() +
        deadline() +
        btn('done', tr('focus.save')) +
        btn('back', a.started ? tr('focus.timer') : tr('focus.back'), 'secondary')
      addMic('progress')
      addMic('next')
      dates()
      $('next').oninput = updateNext
      updateNext()
    } else {
      message(
        a.started ? tr('focus.countdown') : a.why ? `${tr('focus.reason')} ` + a.why : tr('focus.tryStep'),
        a.started ? 'focus' : 'idle',
      )
      const clock = a.started
        ? `<div class="countdown"><span id="clockLabel">${tr('focus.remaining')}</span><div class="clock" id="clock" role="timer" aria-labelledby="clockLabel"></div><progress id="timeLeft" aria-label="${tr('focus.seconds')}" max="` +
          a.seconds +
          '" value="' +
          a.seconds +
          `"></progress></div><p id="timeHint" class="timerHint">${tr('focus.anyTime')}</p>`
        : '<div class="optionalClock"><span>' +
          icon('clock') +
          `${tr('focus.optionalTimer')}</span>` +
          btn('start', `${tr('focus.start')} ` + duration, 'chip') +
          '</div>'
      panel.innerHTML =
        label(returning ? tr('focus.next') : tr('focus.first')) +
        '<p class="focusTask">' +
        esc(sampleText(a.target || projectTitle(a.task), activeSample(), tr)) +
        '</p><h1 id="focusTitle">' +
        esc(a.step) +
        '</h1>' +
        clock +
        btn('finish', tr('focus.record')) +
        (a.started
          ? a.seconds > 30
            ? btn('smaller', tr('focus.smaller'), 'secondary')
            : btn('cancel', tr('focus.obstacle'), 'secondary')
          : '<div class="stepOptions"><button data-do="refine" class="minor">' +
            icon('chat') +
            `${tr('focus.adjust')}</button>` +
            btn('cancel', tr('focus.obstacle'), 'minor') +
            '</div>')
      if (a.started) {
        timer = setInterval(updateClock, 500)
        updateClock()
      }
    }
  } else if (view === 'block') {
    const selectedTask = state.tasks.find((t) => t.id === draft.taskId)
    const last = current?.advances.at(-1)?.record
    const example =
      selectedTask?.sample || state.tasks.find((t) => t.sample && t.project === draft.task)?.sample
    message(tr('focus.clarify'))
    panel.innerHTML =
      label(returning ? tr('focus.resume') : tr('focus.task')) +
      (returning
        ? `<h1>${tr('focus.continueIntro')} <em>${tr('focus.continueEnd')}</em></h1>`
        : `<h1>${tr('focus.blockIntro')} <em>${tr('focus.blockEnd')}</em></h1>`) +
      '<strong>' +
      esc(
        sampleText(selectedTask?.title, selectedTask?.sample, tr) ||
          sampleText(returning ? projectTitle(draft.task) : draft.task, example, tr),
      ) +
      '</strong>' +
      (returning
        ? '<div class="upNext"><b>' +
          (reference ? tr('history.next') : last.progress ? tr('focus.latest') : tr('focus.suggested')) +
          '</b>' +
          esc(
            reference ||
              sampleText(last.progress || suggestion(last.step), last.completedTask && example, tr),
          ) +
          `</div><label>${tr('focus.blocked')}</label>`
        : '') +
      '<div class="row">' +
      Object.entries(obstacles())
        .map(
          ([key, name]) =>
            '<button data-block="' +
            key +
            '" aria-pressed="' +
            (draft.block === key) +
            '" class="option ' +
            (draft.block === key ? 'selected' : '') +
            '">' +
            name +
            '</button>',
        )
        .join('') +
      `</div><details class="taskMotive" id="reasonDetails"><summary>${tr('motivation.task')} <small>${tr('focus.optional')}</small></summary><label for="why">${tr('motivation.why')}</label><textarea id="why" rows="2" maxlength="240" placeholder="${tr('motivation.example')}">` +
      esc(draft.why) +
      `</textarea><small>${tr('motivation.fallback')}</small></details>` +
      (available('openrouter')
        ? `<label><input type="checkbox" id="ai" checked> ${tr('focus.process')}</label>`
        : '') +
      btn('plan', returning ? tr('focus.proceed') : tr('focus.find')) +
      btn('home', tr('common.back'), 'secondary')
  } else if (view === 'thanks') {
    message(tr('finish.encouragement'), 'happy')
    panel.innerHTML =
      label(tr('finish.saved')) +
      `<h1>${tr('focus.number', { number: projects[0].advances.length })} <em>${tr('finish.savedEnd')}</em></h1>` +
      quote(
        h[0].progress ||
          projectTitle(sampleText(h[0].task, state.tasks.find((t) => t.id === h[0].taskId)?.sample, tr)),
      ) +
      btn('history', tr('finish.progress')) +
      (h[0].taskId && state.tasks.some((t) => t.id === h[0].taskId && !t.completed)
        ? '<button class="secondary" data-do="review" data-id="' +
          esc(h[0].taskId) +
          `">${tr('finish.review')}</button>`
        : '') +
      btn('home', tr('finish.tasks'), 'secondary')
  } else {
    view = 'home'
    displayWorkspace()
  }
  if ($('why')) {
    addMic('why')
    $('reasonDetails').open = !!draft.why
  }
}
function personal() {
  const { name, goal } = state.profile || {}
  modal.innerHTML =
    `<div class="line"><h2>${tr('profile.title')}</h2>` +
    btn('close', '✕', 'circle') +
    `</div><label for="name">${tr('profile.name')}</label><input id="name" maxlength="32" value="` +
    esc(name) +
    `" placeholder="${tr('profile.placeholder')}"><label for="goal">${tr('profile.motivations')}</label><p>${tr('profile.why')}</p><textarea id="goal" rows="4" maxlength="240" placeholder="${tr('profile.example')}">` +
    esc(goal) +
    `</textarea><p>${tr('profile.use')}</p>` +
    btn('saveprofile', tr('profile.save'))
  if (!modal.open) modal.showModal()
}
function editMotive() {
  const t = currentTask()
  if (!t) return
  modal.innerHTML =
    `<div class="line"><h2>${tr('motivation.task')}</h2>` +
    btn('close', '✕', 'circle') +
    `</div><label for="editReason">${tr('motivation.why')}</label><textarea id="editReason" rows="3" maxlength="240">` +
    esc(t.motive) +
    `</textarea><p>${tr('profile.default')}</p>` +
    btn('saveMotive', tr('profile.saveMotive'))
  modal.showModal()
  $('editReason').focus()
}
function spaceSettings() {
  if (state.space.owner)
    return (
      `<div class="spaceInfo"><b>${tr('space.personal')}</b><p>${tr('space.retained')}</p>` +
      btn('logout', tr('space.logout'), 'chip') +
      '</div>'
    )
  const empty =
    !state.tasks.length &&
    !state.active &&
    !state.history.length &&
    !Object.values(state.profile).some(Boolean)
  return (
    `<div class="spaceInfo"><b>${tr('space.demo')}</b><p>${tr('space.expiry')}</p>` +
    (empty ? btn('showLink', tr('space.restore'), 'chip') : btn('logout', tr('space.exit'), 'chip')) +
    '</div>'
  )
}
function linkForm() {
  modal.innerHTML =
    `<div class="line"><h2>${tr('space.previous')}</h2>` +
    btn('close', '✕', 'circle') +
    `</div><p>${tr('space.instructions')} <code>npm run mi-espacio</code>${tr('space.admin')}</p><div class="spaceInfo"><label for="pairCode">${tr('space.code')}</label><input type="password" autocomplete="one-time-code" id="pairCode" maxlength="32" spellcheck="false" /><p>${tr('space.expires')}</p>` +
    btn('link', tr('space.connect')) +
    '</div>'
  $('pairCode').focus()
  $('pairCode').onkeydown = (e) => {
    if (e.key === 'Enter') modal.querySelector('[data-do=link]').click()
  }
}
function demoUsage() {
  const { limit, used, remaining } = state.budget
  return (
    `<section class="demoUsage" aria-label="${tr('budget.usage')}"><div class="line"><strong>${tr('budget.title')}</strong><span>` +
    tr('budget.meter', { used: chars(used), limit: chars(limit) }) +
    `</span></div><progress aria-label="${tr('budget.characters')}" value="` +
    used +
    '" max="' +
    limit +
    '"></progress><small>' +
    (state.budget.visitor
      ? tr('budget.share', { limit: chars(limit), personal: chars(state.budget.visitor.limit) })
      : tr('budget.includes', { limit: chars(limit) })) +
    ' ' +
    (remaining
      ? tr('voice.left', { count: remaining, number: chars(remaining) })
      : tr(state.budget.visitor ? 'budget.visitorEmpty' : 'budget.depleted')) +
    '</small></section>'
  )
}
function settings() {
  const exhausted = state.budget.remaining === 0
  if (exhausted || !available('elevenlabs')) autoVoice = false
  modal.innerHTML =
    `<div class="line"><h2>${tr('settings.title')}</h2>` +
    btn('close', '✕', 'circle') +
    '</div>' +
    btn('personal', tr('settings.profile'), 'chip') +
    btn('autoLanguage', tr('header.automatic'), 'chip') +
    spaceSettings() +
    `<h3>${tr('settings.voice')}</h3><p>` +
    esc(state.companion.voice.name) +
    ` · ${tr('settings.accent')}</p>` +
    demoUsage() +
    (exhausted
      ? ''
      : available('elevenlabs')
        ? '<div id="demoControls"><label><input type="checkbox" id="autoVoice" aria-describedby="readHelp" ' +
          (autoVoice ? 'checked' : '') +
          `> ${tr('settings.readAloud')}</label><p id="readHelp">${tr('settings.explain')}</p>` +
          btn('sample', tr('settings.sample'), 'chip') +
          '</div>'
        : `<p>${tr('voice.narrationOff')}</p>`) +
    `<h3>${tr('settings.privacy')}</h3><p>${tr('settings.policy')}</p>` +
    `<details><summary>${tr('settings.details')}</summary>` +
    `<p>${tr('settings.providers')}</p>` +
    '<p>' +
    (state.info.sprite ? tr('settings.sprite') : tr('settings.local')) +
    '</p>' +
    '<p>OpenRouter · ' +
    (available('openrouter') ? tr('settings.connected') : tr('settings.disconnected')) +
    '<br>ElevenLabs · ' +
    (available('elevenlabs') ? tr('settings.connected') : tr('settings.noVoice')) +
    '</p>' +
    `<p>${tr('settings.processing')}</p>` +
    (state.companion.voice.preview && code === 'es'
      ? '<p><a href="' +
        esc(state.companion.voice.preview) +
        `" target="_blank" rel="noopener noreferrer">${tr('settings.preview')} ` +
        esc(state.companion.voice.name) +
        ' ↗</a></p>'
      : '') +
    btn('refresh', tr('settings.refresh'), 'chip') +
    '</details>' +
    btn('reset', tr('settings.delete'), 'secondary danger')
  modal.showModal()
  if ($('autoVoice'))
    $('autoVoice').onchange = () => {
      autoVoice = $('autoVoice').checked
      if (!autoVoice) silence()
      voiceLabel()
    }
}
// Only replace presentation. Keep drafts, deadline, chat and the running timer in memory.
function changeLanguage(choice) {
  if (choice === code) return
  if (recording) return toast(tr('feedback.stop'))
  if (voiceSession) leaveVoice()
  const fields = [...panel.querySelectorAll('input[id],textarea[id],select[id]')].map((el) => ({
    id: el.id,
    value: el.value,
    checked: el.checked,
  }))
  const expanded = [...panel.querySelectorAll('details')].map((el) => el.open)
  const minutes = preset
  const mode = $('deadline')?.querySelector('.chip[aria-pressed=true]')?.dataset.do
  const hour = $('periods')?.querySelector('[aria-pressed=true]')?.dataset.hour
  const persisted = setLanguage(choice)
  if (chat?.guard) chat.guard.reply = tr('guard.' + chat.guard.guard)
  $('checkin').dataset.key = ''
  render()
  for (const { id, value, checked } of fields) {
    const el = $(id)
    if (!el) continue
    el.value = value
    if (el.type === 'checkbox') el.checked = checked
  }
  panel.querySelectorAll('details').forEach((el, i) => (el.open = !!expanded[i]))
  $('group')?.onchange?.()
  updateNext()
  if ($('due')) setDue(minutes, mode || 'preset', { date: $('due').value, hour })
  if (modal.open) settings()
  toast(tr(persisted ? 'header.switched' : 'header.noStorage'))
}

async function action(b) {
  if (busy) return toast(tr('feedback.busy'))
  const op = b.dataset.do
  if (op === 'language' || op === 'autoLanguage') return changeLanguage(b.dataset.language)

  if (op === 'tip') {
    const text = $(b.getAttribute('aria-controls'))
    text.hidden = !text.hidden
    b.setAttribute('aria-expanded', String(!text.hidden))
    return
  }
  if (op === 'writeChat') {
    leaveVoice()
    $('thought')?.focus()
    return
  }
  if (voiceSession) {
    if (op === 'callControl') return callControl()
    if (op === 'hangup') return leaveVoice(tr('call.ended'))
    if (op === 'speak' || op === 'startVoice') return
    if (op !== 'snooze') leaveVoice()
  }
  if (op === 'startVoice') {
    if (chat?.guard?.guard === 'crisis') return
    if ($('thought')) chat.text = $('thought').value
    void startVoice()
    return
  }
  if (
    op === 'review' &&
    b.closest('#checkin') &&
    ['form', 'finish', 'block'].includes(view) &&
    !confirm(tr('feedback.leave'))
  )
    return
  if (recording && (op !== 'mic' || !b.classList.contains('record'))) return toast(tr('feedback.stop'))
  if (b.dataset.block) {
    draft.block = b.dataset.block
    for (const el of document.querySelectorAll('[data-block]')) {
      el.classList.toggle('selected', el === b)
      el.setAttribute('aria-pressed', String(el === b))
    }
    return
  }
  if ($('thought')) chat.text = $('thought').value
  if ($('why')) draft.why = $('why').value.trim()
  const a = state?.active
  busy = true
  const restore = feedback(b, op)
  try {
    if (op === 'sampleGoal') return openSample(b.dataset.sample)
    if (op === 'examples') {
      state = { ...state, ...(await call('examples', {})) }
      if (openSample('cv')) return
      return toast(tr('feedback.duplicate'))
    }
    if (op === 'showLink') return linkForm()
    if (op === 'link' || op === 'logout') {
      if (op === 'logout' && !state.space.owner && !confirm(tr('feedback.exit'))) return
      if (op === 'link' && !$('pairCode').value.trim()) return toast(tr('feedback.code'))
      await call(op, op === 'link' ? { code: $('pairCode').value.trim() } : {})
      silence()
      changes?.postMessage('session')
      document.body.textContent = tr('session.switching')
      return location.replace('/')
    }
    if (op === 'preset') return setDue(Number(b.dataset.min))
    if (op === 'customDue' || op === 'tomorrow') return setDue(0, op)
    if (op === 'period') return showDue(b.dataset.hour)
    if (op === 'chat') return openChat('home')
    if (op === 'restartChat') return openChat(chat.origin, true)
    if (op === 'exitChat') return closeChat()
    if (op === 'refine') return openChat('focus')
    if (op === 'talkTask') return openChat('review')
    if (op === 'projectChat') return openChat('history')
    if (op === 'newTask') {
      model = { title: '', project: '', returnTo: 'home' }
      return go('form')
    }
    if (op === 'alerts') return alerts()
    if (op === 'enable' || op === 'disable') return await togglePush(op === 'enable')
    if (op === 'review') return review(b.dataset.id)
    if (op === 'applyStep') {
      if (chat.guard) return
      if (!chat.adjustId || !chat.step || chat.adjustId !== a?.id || a.started || chat.original !== a.step)
        return toast(tr('feedback.stale'))
      state = { ...state, ...(await call('refine', { step: chat.step })) }
      chat = null
      go('focus')
      return toast(tr('feedback.updated'))
    }
    if (op === 'send') return await sendChat()
    if (op === 'convert') {
      if (chat.guard) return
      model = {
        title: chat.step || chat.text.trim().slice(0, 160),
        project: chat.project,
        minutes: chat.minutes,
        returnTo: 'chat',
      }
      return go('form')
    }
    if (op === 'leaveForm') {
      if (model.returnTo === 'map') {
        go('history')
        showOverview()
        return
      }
      return go(model.returnTo)
    }
    if (op === 'move') {
      model = { title: currentTask().title, sample: currentTask().sample, move: true, returnTo: 'review' }
      return go('form')
    }
    if (op === 'saveTask') {
      const title = $('task')?.value.trim()
      if (!model.move && !title) {
        $('task').focus()
        return toast(tr('feedback.title'))
      }
      const due = readDue()
      if (!due) return
      await saveTask(
        model.move
          ? { action: 'move', taskId: currentId, due }
          : {
              action: 'add',
              title,
              due,
              motive: $('taskMotive').value,
              project: $('group')?.value || $('goalName')?.value.trim() || '',
            },
      )
      if (model.returnTo === 'chat') chat = null
      if (!model.move) selectedProject = projectKey(state.tasks[0].project)
      if (model.returnTo === 'map') {
        mapPin = null
        go('history')
        showOverview()
        return
      }
      if (model.move) review(currentId)
      else go('home')
      return toast((model.move ? tr('feedback.date') : tr('feedback.saved')) + ' · ' + fmt(due))
    }
    if (op === 'later' || op === 'snooze' || op === 'complete') {
      const complete = op === 'complete'
      const id = b.dataset.id || currentId
      const t = state.tasks.find((x) => x.id === id)
      await saveTask({ action: complete ? 'complete' : 'later', taskId: id })
      if (complete) {
        selectedProject = projectKey(t.project)
      }
      if (op !== 'snooze' || view === 'home') go('home')
      checkDue()
      return toast(
        complete && t.sample ? tr('feedback.sample') : complete ? tr('feedback.done') : tr('feedback.remind'),
      )
    }
    if (op === 'work') {
      draft = taskDraft(currentTask())
      return go('block')
    }
    if (op === 'mic') return await dictate(b)
    if (['overview', 'mapTab', 'allDates'].includes(op)) {
      mapMode = op === 'allDates' ? 'log' : 'map'
      if (!overview.open) {
        mapPin = null
        $('notice').hidden = true
      }
      showOverview()
      overview.scrollTop = 0
      overview.querySelector('.routeTabs [aria-pressed=true]')?.focus({ preventScroll: true })
      return
    }
    if (op === 'pin' || op === 'mapNow') {
      mapPin = op === 'pin' ? Number(b.dataset.pin) : null
      const fromList = b.closest('.waypoints')
      const paging = b.closest('.paging')
      showOverview()
      const focus = overview.querySelector('.station[aria-pressed=true]')
      focus?.focus({ preventScroll: true })
      if (fromList && innerWidth <= 800)
        overview.querySelector('.mapInfo').scrollIntoView({ block: 'center' })
      if (paging) overview.scrollTop = 0
      return
    }
    if (['mapReview', 'mapComplete', 'mapAdd', 'reachGoal', 'reopenGoal'].includes(op)) {
      const goal = selectedGoal()
      const { steps, current } = trail(goal, tr)
      const item = steps[mapPin ?? current]
      if (op === 'mapReview') {
        overview.close()
        if (item.kind === 'active') return go('focus')
        return review(item.id)
      }
      if (op === 'mapAdd') {
        overview.close()
        model = { title: goal.next || '', project: goal.task, returnTo: 'map' }
        return go('form')
      }
      if (op === 'mapComplete') await saveTask({ action: 'complete', taskId: item.id })
      else state = { ...state, ...(await call('goal', { goal: goal.task, reached: op === 'reachGoal' })) }
      mapPin = null
      render()
      showOverview(undefined, op !== 'reopenGoal')
      overview.scrollTop = 0
      overview.querySelector('.station[aria-pressed=true]')?.focus({ preventScroll: true })
      return
    }
    if (op === 'exitOverview') return overview.close()
    if (op === 'note') return editProgress(Number(b.dataset.index))
    if (op === 'saveNote') {
      state = {
        ...state,
        ...(await call('progress', { recordId: modal.dataset.recordId, progress: $('noteText').value })),
      }
      modal.close()
      render()
      if (overview.open) showOverview(state.history.findIndex((r) => r.id === modal.dataset.recordId))
      return
    }
    if (op === 'sample') {
      modal.close()
      silence()
      return await speak(tr('voice.intro'))
    }
    if (op === 'speak' && view === 'chat' && chat.guard) return
    if (op === 'speak') return await speak(spokenText())
    if (op === 'settings') {
      silence()
      settings()
      // A different visitor can use voice without changing the task revision.
      const meter = modal.querySelector('.demoUsage')
      void call('budget')
        .then((budget) => {
          if (modal.open && meter.isConnected) {
            state.budget = budget
            meter.outerHTML = demoUsage()
            if (!budget.remaining) {
              autoVoice = false
              voiceLabel()
              $('demoControls')?.remove()
            }
          }
        })
        .catch(() => {
          /* Keep the last known reading when offline. */
        })
      return
    }
    if (op === 'personal') return personal()
    if (op === 'saveprofile') {
      state = { ...state, ...(await call('profile', { name: $('name').value, goal: $('goal').value })) }
      modal.close()
      if (['home', 'review'].includes(view)) render()
      return toast(tr('feedback.profile'))
    }
    if (op === 'editMotive') return editMotive()
    if (op === 'saveMotive') {
      await saveTask({ action: 'motive', taskId: currentId, motive: $('editReason').value })
      modal.close()
      render()
      return toast(tr('feedback.reason'))
    }
    if (op === 'close') {
      modal.close()
      return
    }

    if (op === 'refresh') {
      state = await call('state')
      modal.close()
      render()
      settings()
      modal.querySelector('details').open = true
      return
    }
    if (op === 'reset' && !confirm(tr('feedback.delete'))) return
    if (op === 'history') $('notice').hidden = true
    if (op === 'history' && state.active && !selectedProject) selectedProject = projectKey(state.active.task)
    if (op.startsWith('resume')) {
      const r = state.history[Number(op.slice(6))]
      const pending = pendingTask(r.task)
      draft = pending
        ? taskDraft(pending)
        : { task: r.task, why: r.inherited || r.taskId ? '' : r.why, block: r.block }
      view = 'block'
    } else if (['plan', 'start', 'cancel', 'done', 'smaller', 'reset'].includes(op)) {
      silence()
      if (op === 'plan') {
        mood('thinking')
      }
      const finish = op === 'done'
      const due = op === 'done' && $('next').value.trim() ? readDue() : undefined
      if (due === null) return
      const input = finish
        ? {
            due,
            done: true,
            withoutTimer: !a.started,
            progress: $('progress')?.value || '',
            next: $('next')?.value || '',
            nextMotive: $('taskMotive')?.value || '',
          }
        : op === 'plan'
          ? { ...draft, ai: $('ai')?.checked }
          : {}
      state = { ...state, ...(await call(finish ? 'finish' : op, input)) }
      view = finish ? 'thanks' : op === 'cancel' ? 'block' : op === 'reset' ? 'home' : 'focus'
      if (op === 'cancel')
        draft = { task: a.task, taskId: a.taskId, why: a.inherited ? '' : a.why, block: a.block }
      if (finish || op === 'reset') {
        selectedProject = finish ? projectKey(a.task) : null
      }
      if (finish || op === 'reset') draft = { task: '', why: '', block: 'lost' }
      if (op === 'reset') {
        modal.close()
        autoVoice = false
        chat = null
        model = {}
        currentId = null
        pushActive = false
        if (support())
          navigator.serviceWorker
            .getRegistration()
            .then((r) => r?.pushManager.getSubscription())
            .then((x) => x?.unsubscribe())
            .catch(() => {})
      }
    } else view = op === 'back' ? 'focus' : op
    render()
    if (['block', 'plan', 'start', 'finish', 'done', 'smaller'].includes(op) || op.startsWith('resume'))
      narrate()
  } catch (err) {
    if (err.detail) return showGuard(err.detail)
    if (err.message === '403' && op === 'link') return toast(tr('feedback.access'))
    if (err.message === 'daily') return toast(tr('call.daily'))
    if (err.message === '422' && op === 'applyStep') return toast(tr('feedback.duration'))
    if (err.message === '422') return toast(tr('feedback.invalidDate'))
    if (err.name === 'TimeoutError') return toast(tr('feedback.timeout'))
    if (err.message === '409') {
      toast(tr('feedback.changed'))
      return location.reload()
    }
    toast(err.message === '429' ? tr('feedback.retry') : tr('feedback.failed'))
    if (op === 'plan') mood('idle')
  } finally {
    restore()
    busy = false
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (b && state && !b.classList.contains('recoverText')) action(b)
})
function openSample(sample) {
  if (!sample) return false
  const goal = goals(state).find((g) => g.sample === sample)
  if (!goal) return false
  selectedProject = goal.key
  mapMode = 'map'
  mapPin = null
  go('history')
  showOverview()
  overview.scrollTop = 0
  return true
}
window.addEventListener('hashchange', () => {
  if (state && !busy && !modal.open && !voiceSession && !recording) openSample(location.hash.slice(1))
})
async function init() {
  try {
    state = await call('state')
    if (state.active) view = 'focus'
    if (!openSample(location.hash.slice(1))) render()
    watchReminders()
  } catch {
    panel.textContent = `${tr('feedback.open')} `
    const b = document.createElement('button')
    b.textContent = tr('feedback.retryButton')
    b.onclick = init
    panel.append(b)
  }
}
init()
