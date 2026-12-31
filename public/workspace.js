import { tr, locale, code } from './language.js'
import { sampleText } from './i18n.js'
import { projectTitle, projectKey } from './projects.js'
import { reminder } from './schedule.js'
const icons = {
  calendar: 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6',
  add: 'M12 5v14M5 12h14',
  chat: 'M6 18 3 21V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H6ZM8 10h.1m4 0h.1m4 0h.1',
  bell: 'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20q2 2 4 0',
  go: 'm9 6 6 6-6 6',
  check: 'M5 12l4 4L19 6',
  clock: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
}
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>'
export const fmt = (ms) =>
  new Date(ms).toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: code === 'en',
  })
export function dateValue(ms) {
  const d = new Date(ms)
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function deadline() {
  const quick = [
    [30, tr('date.minutes', { count: 30 })],
    [60, tr('date.hour')],
    [180, tr('date.threeHours')],
  ]
  const periods = [
    [9, tr('date.morning')],
    [15, tr('date.afternoon')],
    [21, tr('date.evening')],
  ]
  return (
    `<div id="deadline" role="group" aria-labelledby="deadlineTitle"><span id="deadlineTitle">${tr('date.question')}</span><div class="row">` +
    quick
      .map(
        ([n, label]) =>
          '<button class="chip" data-do="preset" data-min="' +
          n +
          '" aria-pressed="false">' +
          label +
          '</button>',
      )
      .join('') +
    `<button class="chip" data-do="tomorrow" aria-pressed="false" aria-controls="periods">${tr('date.tomorrow')}</button>` +
    '<button class="chip" data-do="customDue" aria-pressed="false" aria-expanded="false" aria-controls="customFields">' +
    icon('calendar') +
    `${tr('date.custom')}</button></div>` +
    `<div id="customFields" hidden><label for="due">${tr('date.label')}</label><input id="due" type="date"></div>` +
    `<div id="periods" hidden role="group" aria-labelledby="periodLabel"><span id="periodLabel">${tr('date.period')}</span><div class="slots">` +
    periods
      .map(
        ([hour, label]) =>
          '<button data-do="period" data-hour="' +
          hour +
          '" aria-pressed="false">' +
          label +
          '<small>' +
          (hour % 12) +
          ':00 ' +
          (hour < 12 ? tr('date.am') : tr('date.pm')) +
          '</small></button>',
      )
      .join('') +
    '</div></div><small id="dateHint" role="status"></small></div>'
  )
}
export function workspace({ esc, label, btn }) {
  function dashboard(state, projects) {
    const open = state.tasks.filter((t) => !t.completed && !t.sample).sort((a, b) => a.due - b.due)
    const done = state.tasks.filter((t) => t.completed && !t.sample).sort((a, b) => b.completed - a.completed)
    const samples = [...new Map(state.tasks.filter((t) => t.sample).map((t) => [t.sample, t.project]))]
    const p = projects.find((g) => !samples.some(([, name]) => projectKey(name) === g.key))
    const a = state.active
    const recent =
      p &&
      !state.reached?.some((g) => projectKey(g.task) === p.key) &&
      !a &&
      !open.some((t) => projectKey(t.project) === p.key) &&
      !p.latest?.record.completedTask
    const rows = open
      .map(
        (t) =>
          '<button class="todo" data-do="review" data-id="' +
          esc(t.id) +
          '"><span class="ring"></span><span>' +
          esc(sampleText(t.title, t.sample, tr)) +
          '<small class="' +
          (t.due <= Date.now() ? 'late' : '') +
          '">' +
          (t.due <= Date.now() ? `${tr('dashboard.late')} ` : '') +
          fmt(t.due) +
          (t.project === t.title ? '' : ' · ' + esc(projectTitle(sampleText(t.project, t.sample, tr)))) +
          '</small></span>' +
          icon('go') +
          '</button>',
      )
      .join('')
    return (
      '<div class="line">' +
      label(state.space.owner ? tr('dashboard.space') : tr('dashboard.demo')) +
      '<button class="minor" data-do="alerts">' +
      icon('bell') +
      ` ${tr('dashboard.alerts')}</button></div>` +
      `<h1>${tr('dashboard.my')} <em>${tr('dashboard.tasks')}</em></h1>` +
      '<div class="launch"><button class="primary" data-do="newTask">' +
      icon('add') +
      `${tr('dashboard.new')}</button><button class="outline" data-do="chat">` +
      icon('chat') +
      `${tr('dashboard.chat')}</button></div>` +
      (a
        ? `<button class="recent" data-do="focus"><span><small>${tr('dashboard.resume')}</small>` +
          esc(
            sampleText(
              a.target || projectTitle(a.task),
              state.tasks.find((t) => t.id === a.taskId)?.sample,
              tr,
            ),
          ) +
          '</span>' +
          icon('go') +
          '</button>'
        : '') +
      (open.length
        ? `<div class="line sectionTitle"><b>${tr('dashboard.pending')}</b><span>` +
          open.length +
          '</span></div>' +
          rows
        : !a && !recent && !samples.length
          ? '<div class="emptyTodo"><b>' +
            (done.length ? tr('dashboard.caughtUp') : tr('dashboard.start')) +
            '</b><p>' +
            (done.length ? tr('dashboard.next') : tr('dashboard.help')) +
            '</p>' +
            (!state.space.owner && !state.history.length && !done.length
              ? btn('examples', tr('sample.explore'), 'chip') + `<p>${tr('dashboard.expires')}</p>`
              : '') +
            '</div>'
          : '') +
      (recent
        ? `<div class="sectionTitle">${tr('dashboard.latest')}</div><button class="recent" data-do="resume` +
          p.latest.index +
          '"><span><small>' +
          tr('history.steps', { count: p.advances.length }) +
          ` ${tr('dashboard.continue')}</small>` +
          esc(projectTitle(p.task)) +
          '</span>' +
          icon('go') +
          '</button>'
        : '') +
      (done.length
        ? `<details class="finished"><summary>${tr('dashboard.completed')} ` +
          done.length +
          '</summary>' +
          done
            .map(
              (t) =>
                '<div>' +
                icon('check') +
                '<span>' +
                esc(sampleText(t.title, t.sample, tr)) +
                '<small>' +
                fmt(t.completed) +
                '</small></span></div>',
            )
            .join('') +
          '</details>'
        : '') +
      (samples.length
        ? '<section class="sampleGoals"><b>' +
          (samples.length === 1 ? tr('history.sampleGoal') : tr('dashboard.samples')) +
          `</b><small>${tr('dashboard.simulated')}</small>` +
          samples
            .map(
              ([id, name]) =>
                '<button data-do="sampleGoal" data-sample="' +
                esc(id) +
                '"><span>' +
                esc(sampleText(name, id, tr)) +
                '</span>' +
                icon('go') +
                '</button>',
            )
            .join('') +
          (samples.some(([id]) => id === 'cv')
            ? ''
            : btn('examples', tr('dashboard.exploreExample'), 'chip')) +
          '</section>'
        : '') +
      `<button class="secondary purpose" data-do="personal">${tr('profile.motivations')}</button>`
    )
  }
  function taskMotive() {
    return `<details class="taskMotive"><summary>${tr('motivation.task')} <small>${tr('focus.optional')}</small></summary><label for="taskMotive">${tr('motivation.why')}</label><textarea id="taskMotive" rows="2" maxlength="240" placeholder="${tr('motivation.placeholder')}"></textarea><small>${tr('motivation.fallback')}</small></details>`
  }
  function tip(id, question, copy) {
    return (
      '<button type="button" class="hintToggle" data-do="tip" aria-controls="' +
      id +
      '" aria-expanded="false" aria-label="' +
      question +
      '">?</button></div><div role="note" class="fieldTip" id="' +
      id +
      '" hidden>' +
      copy +
      '</div>'
    )
  }
  function form(model, tasks, projects) {
    const names = new Map()
    if (model.project) names.set(projectKey(model.project), model.project)
    for (const p of projects) names.set(p.key, p.task)
    for (const t of tasks) names.set(projectKey(t.project), t.project)
    return (
      label(model.move ? tr('form.reschedule') : tr('dashboard.new')) +
      '<h1>' +
      (model.move
        ? `${tr('form.newDate')} <em>${tr('form.dateEnd')}</em>`
        : `${tr('form.next')} <em>${tr('form.stepEnd')}</em>`) +
      '</h1>' +
      (model.move
        ? quoteTitle(sampleText(model.title, model.sample, tr))
        : `<div class="fieldCaption"><label for="task">${tr('form.action')}</label>` +
          tip('taskTip', tr('form.measurableTask'), tr('form.taskHint')) +
          `<textarea rows="2" maxlength="160" id="task" aria-describedby="taskTip" placeholder="${tr('form.taskExample')}">` +
          esc(model.title) +
          '</textarea>' +
          (names.size
            ? `<label for="group">${tr('form.goal')}</label><select id="group"><option value="">${tr('form.newGoal')}</option>` +
              [...names.values()]
                .map(
                  (n) =>
                    '<option value="' +
                    esc(n) +
                    '" ' +
                    (projectKey(n) === projectKey(model.project) ? 'selected' : '') +
                    '>' +
                    (tasks.some((t) => t.sample && t.project === n) ? `${tr('history.samplePrefix')} ` : '') +
                    esc(projectTitle(sampleText(n, tasks.find((t) => t.project === n)?.sample, tr))) +
                    '</option>',
                )
                .join('') +
              '</select>'
            : '') +
          '<div id="goalField" ' +
          (model.project ? 'hidden' : '') +
          `><div class="fieldCaption"><label for="goalName">${tr('form.goalName')} <small>${tr('focus.optional')}</small></label>` +
          tip('goalTip', tr('form.measurableGoal'), tr('form.goalHint')) +
          `<input id="goalName" aria-describedby="goalTip" maxlength="160" placeholder="${tr('form.goalExample')}"><small>${tr('form.fallback')}</small></div>`) +
      (model.move ? '' : taskMotive()) +
      deadline() +
      btn('saveTask', model.move ? tr('form.saveDate') : tr('form.saveTask')) +
      btn('leaveForm', tr('common.back'), 'secondary')
    )
  }
  const quoteTitle = (s) => '<div class="card">' + esc(s) + '</div>'
  function review(t, active, goal) {
    const now = Date.now()
    return (
      label(t.sample ? tr('task.sample') : reminder(t) ? tr('task.followUp') : tr('task.title')) +
      '<h1 class="projectTitle">' +
      esc(sampleText(t.title, t.sample, tr)) +
      '</h1>' +
      (t.title !== t.project
        ? '<p class="subproject">' + esc(projectTitle(sampleText(t.project, t.sample, tr))) + '</p>'
        : '') +
      '<div class="timing">' +
      icon('clock') +
      (t.due <= now ? `${tr('task.overdue')} ` : `${tr('task.due')} `) +
      fmt(t.due) +
      '</div>' +
      (t.snooze > now ? `<p class="snoozed">${tr('task.reminder')} ` + fmt(t.snooze) + '</p>' : '') +
      '<button class="taskReason" data-do="editMotive"><span><b>' +
      (t.motive ? tr('motivation.task') : goal ? tr('profile.motivations') : tr('task.addReason')) +
      '</b>' +
      esc(t.motive || goal || '') +
      '</span>' +
      icon('go') +
      '</button>' +
      btn('complete', tr('task.complete')) +
      '<div class="launch">' +
      (active
        ? btn('focus', active.taskId === t.id ? tr('history.returnSession') : tr('task.other'), 'outline')
        : btn('work', tr('task.start'), 'outline')) +
      btn('talkTask', tr('dashboard.chat'), 'outline') +
      '</div>' +
      '<div class="row taskTools">' +
      (t.sample ? '' : btn('later', tr('task.snooze'), 'chip')) +
      btn('move', tr('form.reschedule'), 'chip') +
      '</div>' +
      btn('home', tr('finish.tasks'), 'secondary')
    )
  }
  function chatBox(chat, voice, listen, active) {
    const lines = chat.turns
    const crisis = chat.guard?.guard === 'crisis'
    const voiceReady = voice && listen
    const back = {
      home: tr('task.list'),
      history: tr('history.goals'),
      review: tr('task.title'),
      focus: tr('task.step'),
    }[chat.origin]
    const opening = chat.adjustId
      ? tr('chat.change')
      : chat.title
        ? tr('chat.obstacle')
        : chat.project
          ? tr('chat.goal')
          : tr('chat.greeting')
    const context = chat.title || (chat.project ? projectTitle(chat.project) : '')
    const top =
      '<div class="line chatTop">' +
      btn('exitChat', '← ' + back, 'minor') +
      (lines.length || chat.guard ? btn('restartChat', tr('chat.restart'), 'minor') : '') +
      '</div>'
    if (crisis)
      return (
        top +
        `<h1>${tr('chat.support')}<em>.</em></h1><p class="support" role="alert">` +
        esc(chat.guard.reply) +
        '</p>'
      )
    return (
      top +
      '<h1>' +
      (chat.adjustId ? tr('chat.adjust') : active ? tr('chat.talk') : tr('chat.title')) +
      '<em>.</em></h1>' +
      `<div class="modeSwitch" role="group" aria-label="${tr('chat.mode')}">` +
      '<button data-do="writeChat" aria-pressed="' +
      !active +
      '">' +
      icon('chat') +
      `${tr('chat.type')}</button>` +
      '<button data-do="startVoice" aria-pressed="' +
      active +
      '" aria-describedby="voiceNote"' +
      (voiceReady ? '' : ' disabled') +
      '>' +
      icon('mic') +
      `${tr('chat.voice')}</button></div>` +
      '<small id="voiceNote">' +
      (!voiceReady ? tr('chat.unavailable') : active ? tr('chat.switch') : tr('chat.hint')) +
      '</small>' +
      (context ? '<p class="subproject">' + esc(sampleText(context, chat.sample, tr)) + '</p>' : '') +
      (chat.adjustId
        ? `<div class="currentStep"><small>${tr('chat.current')}</small>` + esc(chat.original) + '</div>'
        : '') +
      '<div id="thread" role="log">' +
      (lines.length || chat.guard ? '' : '<p>' + opening + '</p>') +
      lines.map((t) => '<p class="' + t.role + '">' + esc(t.content) + '</p>').join('') +
      '</div>' +
      (chat.guard ? '<p role="alert">' + esc(chat.guard.reply) + '</p>' : '') +
      (chat.local && !chat.guard ? `<small>${tr('chat.offline')}</small>` : '') +
      (chat.adjustId && chat.step
        ? '<div class="stepOffer">' +
          (lines.at(-1)?.content.trim() === chat.step.trim()
            ? ''
            : `<small>${tr('chat.proposal')}</small><b>` + esc(chat.step) + '</b>') +
          btn('applyStep', tr('chat.apply')) +
          '</div>'
        : '') +
      (active
        ? '<section id="callBar"><div class="liveLabel"><span class="voiceWave" aria-hidden="true">' +
          '<i></i>'.repeat(7) +
          `</span><b id="callStatus" role="status">${tr('loading.prepare')}</b></div><div class="callButtons"><button class="outline" id="callAction" data-do="callControl" hidden>${tr('call.pause')}</button>` +
          btn('hangup', tr('chat.hangup'), 'hangup') +
          '</div></section>'
        : `<div class="writeBox"><textarea aria-label="${tr('chat.input')}" id="thought" maxlength="320" rows="2" placeholder="${tr('chat.placeholder')}">` +
          esc(chat.text) +
          `</textarea><button class="sendText" data-do="send" aria-label="${tr('chat.send')}" title="${tr('chat.send')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div>`) +
      (chat.adjustId || chat.guard
        ? ''
        : chat.step
          ? `<div class="proposal"><small>${tr('focus.next')}</small><b>` +
            esc(chat.step) +
            '</b>' +
            btn('convert', tr('chat.convert'), 'minor') +
            '</div>'
          : btn('convert', chat.taskId ? tr('chat.another') : tr('chat.ready'), 'secondary'))
    )
  }
  return { dashboard, form, review, chatBox, taskMotive }
}
