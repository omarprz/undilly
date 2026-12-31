import { tr } from './language.js'
import { sampleText } from './i18n.js'
import { trail, projectTitle } from './projects.js'
import { icon, fmt } from './workspace.js'

const spots = [
  [130, 428],
  [293, 317],
  [447, 413],
  [581, 286],
  [420, 202],
  [630, 141],
  [811, 203],
]
const curves = [
  'C104 362 262 398 293 317',
  'C332 299 334 402 447 413',
  'C565 432 590 362 581 286',
  'C566 212 439 298 420 202',
  'C408 142 589 239 630 141',
  'C681 81 682 219 811 203',
]
const size = 6
const landscapes = () => [
  ['isla', tr('map.island')],
  ['bosque', tr('map.forest')],
  ['montanas', tr('map.mountains')],
  ['desierto', tr('map.desert')],
  ['castillo', tr('map.castle')],
]
function scene(index) {
  const options = landscapes()
  return options[index % options.length]
}
// On an exact multiple of six, show the treasure until another task is scheduled.
function journey(goal) {
  const { steps, current } = trail(goal, tr)
  if (current > 0 && current % size === 0 && steps[current]?.kind === 'new') steps.pop()
  return { steps, current, now: current === steps.length ? -1 : current }
}
const mascot = `<svg class="guide" viewBox="0 0 100 99" aria-hidden="true">
<ellipse cx="50" cy="95" rx="25" ry="4" fill="#332562" opacity=".22"/>
<path fill="#9b85eb" stroke="#563e9b" stroke-width="3" d="M33 60C4 83 21 88 29 80Q50 99 71 80C79 88 96 83 67 60Z"/>
<circle cx="50" cy="78" r="5" fill="#d6f269"/>
<g fill="#efedff" stroke="#563e9b" stroke-width="3"><ellipse cx="38" cy="87" rx="8" ry="7"/><ellipse cx="62" cy="87" rx="8" ry="7"/>
<rect x="11" y="11" width="78" height="59" rx="29"/></g>
<path d="M13 50Q7 1 50 4T87 50" stroke="#45257c" stroke-width="7" fill="none"/>
<path d="M15 45Q14 7 50 8T85 45" stroke="#9970ff" stroke-width="3" fill="none"/>
<g fill="#c5eb4b" stroke="#523383" stroke-width="3"><rect x="3" y="30" width="13" height="28" rx="6"/><rect x="84" y="30" width="13" height="28" rx="6"/></g>
<g fill="#241d39"><ellipse cx="36" cy="42" rx="4" ry="6"/><ellipse cx="64" cy="42" rx="4" ry="6"/></g>
<path d="M45 50q5 6 10 0" fill="none" stroke="#231935" stroke-width="3" stroke-linecap="round"/>
<ellipse cx="29" cy="50" rx="6" ry="3" fill="#fb9eb1"/><ellipse cx="71" cy="50" rx="6" ry="3" fill="#fb9eb1"/></svg>`
const chest = `<svg class="chest" viewBox="0 0 110 99" aria-hidden="true">
<ellipse cx="55" cy="88" rx="50" ry="7" fill="#3a3157" opacity=".23"/>
<g stroke="#74422d" stroke-width="3.5" stroke-linejoin="round">
<path d="M15 49h80v33q-35 10-80 0z" fill="#a24c30"/>
<path d="M13 55V41Q13 25 30 25H80Q97 25 97 41V55Z" fill="#e8893c"/>
<path d="M22 83V36q0-7 6-11h10q-6 5-6 11v48zm66 0V36q0-7-6-11H72q6 5 6 11v48z" fill="#ffdc67"/>
<path d="M12 48H98V58H12Z" fill="#ffc843"/>
<rect x="45" y="45" width="20" height="22" rx="5" fill="#ffec86"/>
<path d="M55 53v7" stroke-width="6" stroke-linecap="round"/></g>
<path fill="#fff7a1" stroke="#eaa332" stroke-width="2" d="M56 0l4 11 10 4-10 3-4 12-4-12-10-3 10-4zm40 9 3 7 7 2-7 3-3 8-3-8-7-3 7-2zM10 17l3 8 7 2-7 3-3 7-3-7-6-3 6-2z"/></svg>`

const openChest = `<svg class="chest" viewBox="0 0 110 99" aria-hidden="true">
<ellipse cx="55" cy="88" rx="50" ry="7" fill="#3a3157" opacity=".23"/>
<g stroke="#723940" stroke-width="3" stroke-linejoin="round">
<path d="M18 48L12 18Q10 10 22 10H88Q99 10 98 18L92 48Z" fill="#d77944"/>
<path d="M24 44L20 18H90L86 44Z" fill="#703e50"/>
<path d="M12 46L23 38H86L98 46V80Q57 92 12 80Z" fill="#c96d3c"/>
<g fill="#ffdc53" stroke="#ce872a"><circle cx="30" cy="45" r="9"/><circle cx="47" cy="40" r="12"/><circle cx="68" cy="41" r="12"/><circle cx="82" cy="46" r="8"/></g>
<path d="M42 29L49 20H64L72 29 57 47Z" fill="#84fff3" stroke="#287d8a"/><path d="M42 29H72M49 20L56 29 64 20" stroke="white" fill="none" stroke-width="2"/>
<path d="M18 49v32l10 2V49m64 0v32l-10 2V49" fill="#ffcf57"/>
<path d="M10 49H100V59H10Z" fill="#ffc843"/>
<rect x="45" y="45" width="20" height="22" rx="5" fill="#ffec86"/>
<path d="M55 53v7" stroke-width="6" stroke-linecap="round"/></g>
<path fill="#fffdb2" d="M35 0l4 11 10 4-10 3-4 12-4-12-10-3 10-4zm50 17 3 7 7 2-7 3-3 8-3-8-7-3 7-2zM9 25l3 8 7 2-7 3-3 7-3-7-6-3 6-2z"/></svg>`
function mist(key, visible, flash) {
  const holes = spots
    .slice(0, visible)
    .map(
      ([x, y], i) =>
        `<ellipse cx="${x}" cy="${y}" rx="${i === visible - 1 ? 198 : 253}" ry="215" fill="url(#${key}clear)" ${flash && i === visible - 1 ? 'class="openFog"' : ''}/>`,
    )
    .join('')
  const clouds = [
    [48, 80, 1.3],
    [228, 170, 1],
    [430, 91, 1.3],
    [690, 70, 1.25],
    [903, 95, 1],
    [600, 350, 1.5],
    [838, 382, 1.3],
    [815, 555, 1.6],
    [400, 510, 1.3],
    [936, 274, 1],
    [350, 254, 1.2],
    [132, 525, 1.2],
  ]
    .map(
      ([x, y, s]) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-134 0Q-159-38-89-41Q-76-86-20-62Q22-102 61-45Q102-53 110-23Q178-15 131 13Q54 39-115 18Z" fill="url(#${key}cloud)"/></g>`,
    )
    .join('')
  return `<defs>
    <radialGradient id="${key}clear"><stop offset=".42"/><stop offset="1" stop-opacity="0"/></radialGradient>
    <linearGradient id="${key}cloud" x2=".23" y2="1"><stop stop-color="white" stop-opacity=".85"/><stop offset="1" stop-color="#dfdcfa" stop-opacity=".16"/></linearGradient>
    <mask id="${key}mist"><rect width="1000" height="600" fill="white"/>${holes}</mask>
    </defs><g mask="url(#${key}mist)"><rect width="1000" height="600" fill="#e4e0fa" opacity=".69"/><g class="vapour">${clouds}</g></g>`
}

export function routeView({ esc, btn }) {
  function board(goal, number, picked, mini, flash) {
    const { steps, current } = journey(goal)
    const start = number * size
    const items = steps.slice(start, start + size)
    const end = start + size >= steps.length
    const clear = goal.reached || current >= start + size
    const key = mini ? 'mini' : 'large'
    let path = ''
    for (const [i, c] of curves.entries()) {
      const d = 'M' + spots[i].join(' ') + c
      const done = goal.reached || start + i < current
      path += done
        ? `<path d="${d}" stroke="#cc995e" stroke-width="24"/><path d="${d}" stroke="#fff0b5" stroke-width="19"/><path d="${d}" stroke="#bd7850" stroke-width="5" stroke-dasharray="3 12"/>`
        : `<path d="${d}" stroke="white" stroke-width="10" opacity=".78" stroke-dasharray="3 15"/><path d="${d}" stroke="#75629e" stroke-width="5" stroke-dasharray="3 15"/>`
    }
    const node = (i, html, style, name, n) => {
      const attr = `class="station pos${i} ${style}"`
      return mini
        ? `<span ${attr}>${html}</span>`
        : `<button ${attr} data-do="pin" data-pin="${n}" aria-label="${esc(name)}" aria-pressed="${picked === n}">${html}</button>`
    }
    return `<span data-terrain="${scene(number)[0]}" class="isle ${flash ? 'revealing' : ''}">
      <svg aria-hidden="true" class="terrain" viewBox="0 0 1000 600">
      <g fill="none" stroke-linecap="round">${path}</g>
      ${clear ? '' : mist(key, Math.max(0, current - start + 1), flash)}
      <g transform="translate(72 71)" fill="#3b4579" opacity=".82"><circle r="31" fill="#fff" fill-opacity=".7" stroke="#68749e" stroke-width="2"/><path d="M0-36L7-7 38 0 7 7 0 36-7 7-38 0-7-7Z" fill="#7866ab"/><path d="M0-36V0L-7-7ZM38 0H0L7-7ZM0 36V0L7 7ZM-38 0H0L-7 7Z" fill="white"/><circle r="4"/></g>
      </svg>
      ${items
        .map((item, i) => {
          const n = start + i,
            now = n === current,
            done = item.kind === 'done'
          return node(
            i,
            (now ? mascot : '') +
              '<span class="pinFace">' +
              (done ? icon('check') : item.kind === 'new' ? '+' : n + 1) +
              '</span>',
            done ? 'passed' : now ? 'here' : 'future',
            (done ? `${tr('map.progress')} ` : now ? `${tr('map.now')} ` : `${tr('map.task')} `) +
              (n + 1) +
              ' · ' +
              item.title,
            n,
          )
        })
        .join('')}
      ${node(6, end ? (goal.reached ? openChest : chest) : '<span class="pinFace">→</span>', end ? 'treasure' + (goal.reached ? ' achieved' : '') : 'future', end ? (goal.reached ? tr('history.reached') : tr('map.destination')) : tr('map.next'), end ? -1 : start + size)}
    </span>`
  }
  function preview(goal) {
    const { steps, current } = journey(goal)
    const page = Math.floor(Math.min(current, steps.length - 1) / size)
    return (
      `<button class="mapPreview" data-do="overview" aria-label="${tr('map.exploreGoal')}" aria-haspopup="dialog">` +
      board(goal, page, null, true, false) +
      `<span class="previewLink">${tr('map.explore')} ` +
      icon('go') +
      '</span></button>'
    )
  }
  function map(goal, selected, flash) {
    const { steps, current, now: position } = journey(goal)
    const focus = selected ?? position
    const pages = Math.ceil(steps.length / size)
    const page = focus === -1 ? pages - 1 : Math.floor(focus / size)
    const item = steps[focus]
    const done = goal.advances.length
    const remaining = goal.pending.length
    const eligible = done > 0 && !remaining && !goal.active
    const complete = !!goal.reached
    const now = position
    const hasNext = remaining || goal.active
    const goNow =
      focus === now ? '' : btn('mapNow', complete ? tr('map.back') : tr('map.current'), 'secondary')
    const title = item?.title || projectTitle(sampleText(goal.task, goal.sample, tr))
    const when = item?.time ?? goal.reached
    const subtitle =
      item?.kind === 'done'
        ? item.label + ' · ' + (focus + 1)
        : !item
          ? complete
            ? tr('map.achieved')
            : tr('map.end')
          : item.kind === 'active'
            ? tr('history.active')
            : focus === current
              ? tr('focus.next')
              : `${tr('map.task')} ` + (focus + 1)
    let action = ''
    if (item?.kind === 'done')
      action =
        '<button class="outline" data-do="note" data-index="' +
        item.index +
        `">${tr('history.edit')}</button>`
    else if (item?.kind === 'task' || item?.kind === 'active') {
      action =
        btn('mapReview', item.kind === 'active' ? tr('map.resume') : tr('history.review')) +
        (item.id ? btn('mapComplete', tr('task.complete'), 'outline') : '')
    } else if (complete) action = btn('reopenGoal', tr('map.reopen'), 'outline')
    else if (!item && hasNext) action = `<p>${tr('map.finish')}</p>`
    else
      action =
        (goal.next ? btn('mapAdd', tr('map.schedule')) : btn('mapAdd', tr('history.add'))) +
        (eligible ? btn('reachGoal', tr('map.reach'), 'outline') : '')
    const list = steps.slice(page * size, page * size + size)
    return `<div class="mapGrid">
      <div class="chart">
        <div class="paging">
          ${pages > 1 ? `<button class="circle" data-do="pin" data-pin="${(page - 1) * size}" aria-label="${tr('map.previous')}" ${page ? '' : 'disabled'}>←</button>` : ''}
          <div class="regionTitle"><span>${tr(pages > 1 ? 'map.paging' : 'map.stage', { stage: page + 1, total: pages })} · <b>${scene(page)[1]}</b>${pages > 1 ? ' ▾' : ''}</span>
          ${pages > 1 ? `<select id="landscape" aria-label="${tr('map.jump')}">${Array.from({ length: pages }, (_, i) => `<option value="${i * size}" ${i === page ? 'selected' : ''}>${i + 1} · ${scene(i)[1]}${Math.floor(Math.min(current, steps.length - 1) / size) === i ? ` ${tr('map.active')}` : ''}</option>`).join('')}</select>` : ''}</div>
          ${pages > 1 ? `<button class="circle" data-do="pin" data-pin="${(page + 1) * size}" aria-label="${tr('map.forward')}" ${page + 1 < pages ? '' : 'disabled'}>→</button>` : ''}
        </div>
        ${board(goal, page, focus, false, flash)}
        <div class="mapFoot">
          <div class="key">${complete ? '<span>' + icon('check') + `${tr('history.reached')}</span>` : '<span>' + icon('check') + `${tr('map.done')}</span><span><i></i>${tr('map.present')}</span><span><i></i>${tr('map.pending')}</span>`}</div>
        </div>
      </div>
      <aside class="itinerary">
        <div class="mapInfo" aria-live="polite"><div class="tag">${subtitle}</div><h2>${esc(title)}</h2>
        ${when ? '<div class="pinWhen">' + icon('clock') + fmt(when) + '</div>' : ''}
        ${action}${goNow}</div>
        <div class="waypoints"><div class="line"><strong>${tr('map.section')}</strong>${!complete && hasNext ? btn('mapAdd', tr('map.add'), 'minor') : ''}</div>
        ${list.map((s, i) => `<button data-do="pin" data-pin="${page * size + i}" aria-pressed="${page * size + i === focus}"><span class="marker ${s.kind}">${s.kind === 'done' ? icon('check') : s.kind === 'new' ? '+' : page * size + i + 1}</span><span>${s.kind === 'new' && !goal.next ? tr('map.choose') : esc(s.title)}</span>${icon('go')}</button>`).join('')}</div>
      </aside></div>`
  }
  return { preview, map }
}
