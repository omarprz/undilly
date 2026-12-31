import { detectLanguage, languages, supported, translator } from './i18n.js'

const preference = () => document.cookie.match(/(?:^|;\s*)undilly_lang=([a-z]+)(?:;|$)/)?.[1]
const browserLanguage = () =>
  detectLanguage(navigator.languages?.length ? navigator.languages : [navigator.language])
export let code, locale, tr

function activate(choice) {
  code = supported(choice) ? choice : browserLanguage()
  locale = languages[code].locale
  tr = translator(code)
  document.documentElement.lang = locale
  document.title = tr('header.title')
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = tr(node.dataset.i18n)
  for (const node of document.querySelectorAll('[data-label]')) {
    node.setAttribute('aria-label', tr(node.dataset.label))
    if (node.hasAttribute('title')) node.title = tr(node.dataset.label)
  }
  for (const node of document.querySelectorAll('[data-language]')) {
    const selected = node.dataset.language === code
    node.setAttribute('aria-pressed', String(selected))
    if (selected && languages[code].beta) node.setAttribute('aria-describedby', 'languageBeta')
    else node.removeAttribute('aria-describedby')
  }
  document.querySelector('#languageBeta').hidden = !languages[code].beta
}

export function setLanguage(choice) {
  const explicit = supported(choice)
  document.cookie =
    'undilly_lang=' +
    (explicit ? choice : '') +
    '; Path=/; SameSite=Lax; Max-Age=' +
    (explicit ? 31536000 : 0) +
    (location.protocol === 'https:' ? '; Secure' : '')
  activate(choice)
  return preference() === (explicit ? choice : undefined)
}
const group = document.querySelector('#languages')
for (const [key, language] of Object.entries(languages)) {
  const button = document.createElement('button')
  button.dataset.language = key
  button.dataset.do = 'language'
  button.lang = language.locale
  button.title = language.name
  button.setAttribute('aria-label', language.name)
  button.textContent = key.toUpperCase()
  group.append(button)
}
activate(preference())
