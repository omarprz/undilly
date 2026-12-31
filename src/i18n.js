import es from './locales/es.json' with { type: 'json' }
import en from './locales/en.json' with { type: 'json' }

// Each request or browser tab gets its own translator. Never mutate server-wide state.
export const languages = {
  es: { messages: es, locale: 'es-MX', name: 'Español' },
  en: { messages: en, locale: 'en-US', name: 'English', beta: true },
}
export const supported = (code) => typeof code === 'string' && Object.hasOwn(languages, code)
export function detectLanguage(preferences) {
  for (const tag of preferences) {
    const code = tag.toLowerCase().split(/[-_]/)[0]
    if (supported(code)) return code
  }
  return 'es'
}
export function translator(code = 'es') {
  const { messages, locale } = languages[supported(code) ? code : 'es']
  const plurals = new Intl.PluralRules(locale)
  return (key, values = {}) => {
    const entry = messages[key] ?? es[key]
    if (!entry || !Object.hasOwn(es, key)) throw Error('Unknown translation key ' + key)
    const text = typeof entry === 'string' ? entry : (entry[plurals.select(values.count)] ?? entry.other)
    return text.replace(/\{(\w+)\}/g, (_, name) => {
      if (!Object.hasOwn(values, name)) throw Error('Missing placeholder ' + key + '.' + name)
      return String(values[name])
    })
  }
}

// Preserve stable names and IDs in storage. Only translate built-in sample records.
const examples = new Map(
  Object.entries(es)
    .filter(([key]) => key.startsWith('example.'))
    .map(([key, text]) => [text, key]),
)
export function sampleText(value, sample, tr) {
  const key = sample === 'cv' && examples.get(value)
  return key ? tr(key) : value
}
