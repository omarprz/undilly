import { replyLimit } from './dialogue.js'
import { supported } from './i18n.js'
import es from './prompts/es.json' with { type: 'json' }
import en from './prompts/en.json' with { type: 'json' }
const prompts = { es, en }
// Only the server can select destinations. Never take a URL or API key from the client.
const roots = { 1: 'https://api.sprites.dev/v1/gateway', 2: 'http://sprite.internal/v1/gateway' }
const providers = ['openrouter', 'elevenlabs']
import { resolveCompanion, voices } from './companions.js'
export function gateway(version, request = fetch) {
  const root = roots[version]
  let routes = {},
    expires = 0,
    status = root ? 'pending' : 'local'
  async function refresh() {
    if (!root || Date.now() < expires) return
    try {
      const res = await request(root + '/list', { signal: AbortSignal.timeout(4000), redirect: 'error' })
      if (!res.ok) throw Error()
      const listing = await res.json()
      const found = {}
      let nativeAgents = false
      for (const c of listing.connections) {
        let p = c.provider
        // Sprites 2's built-in ElevenLabs gateway only proxies ElevenAgents.
        if (p === 'elevenlabs' && String(version) === '2') {
          nativeAgents = true
          continue
        }
        if (p === 'custom_api') {
          const host = String(c.upstream_host || c.host || c.base_api_url || '')
            .toLowerCase()
            .replace(/^https:\/\//, '')
            .replace(/\/$/, '')
          const name = String(c.name || c.display_name || c.account_name || '').toLowerCase()
          if (host === 'openrouter.ai' || (!host && name === 'openrouter')) p = 'openrouter'
          else if (host === 'api.elevenlabs.io' || (!host && name === 'elevenlabs')) p = 'elevenlabs'
          else continue
          if (found[p]) continue
        }
        if (!providers.includes(p)) continue
        const url = c.gateway_base_url || (c.connection_id && root + '/' + c.provider + '/' + c.connection_id)
        if (
          typeof url !== 'string' ||
          !url.startsWith(root + '/') ||
          !new URL(url).href.startsWith(root + '/')
        )
          continue
        // Fly's native OpenRouter connector already forwards through /api.
        // A Custom API connected to the host root needs the full path.
        const base = url.replace(/\/$/, '')
        found[p] =
          p === 'openrouter' && c.provider === 'custom_api' && !base.endsWith('/api') ? base + '/api' : base
      }
      routes = { ...found, nativeAgents }
      status = 'ready'
    } catch {
      status = 'unreachable'
      routes = {}
    }
    expires = Date.now() + 15000
  }
  async function info() {
    await refresh()
    return {
      sprite: root ? version : null,
      status,
      connected: providers.filter((p) => routes[p]),
      elevenLabsAgentsOnly: Boolean(routes.nativeAgents && !routes.elevenlabs),
    }
  }
  async function post(provider, path, body) {
    await refresh()
    if (!routes[provider]) throw Error('missing')
    const res = await request(routes[provider] + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(16000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      const detail = await res.json().catch(() => null)
      const code = detail?.detail?.status || detail?.error?.code
      const reason = typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? code : undefined
      throw Object.assign(
        Error([400, 401, 402, 403, 404, 422, 429].includes(res.status) ? 'rejected' : 'provider'),
        { upstreamStatus: res.status, reason },
      )
    }
    return res.json()
  }
  return {
    info,
    async chat(turns, project, voice = false, motive = '', context = {}, language = 'es') {
      const prompt = prompts[supported(language) ? language : 'es']
      const answer = await post('openrouter', '/v1/chat/completions', {
        model: process.env.UNDILLY_CHAT_MODEL || process.env.UNDILLY_MODEL || 'openai/gpt-4.1-mini',
        max_tokens: 240,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: [
              prompt.chat.replace('{replyLimit}', String(replyLimit(voice))),
              context.pasoActual && prompt.adjust,
              voice && prompt.voice,
            ]
              .filter(Boolean)
              .join(' '),
          },
          ...(project || motive
            ? [
                {
                  role: 'user',
                  content: JSON.stringify({ proyecto: project, motivo: motive, ...context }),
                },
              ]
            : []),
          ...turns,
        ],
      })
      return JSON.parse(answer.choices[0].message.content)
    },
    async plan(context, language = 'es') {
      const answer = await post('openrouter', '/v1/chat/completions', {
        model: process.env.UNDILLY_MODEL || 'openai/gpt-4o-mini',
        max_tokens: 170,
        messages: [
          {
            role: 'system',
            content: prompts[supported(language) ? language : 'es'].plan,
          },
          { role: 'user', content: JSON.stringify(context) },
        ],
      })
      const text = answer.choices?.[0]?.message?.content?.trim()
      if (!text || text.length > 240 || /https?:|www\./i.test(text)) throw Error('format')
      return text
    },
    async speak(text, voice = resolveCompanion().voice.id) {
      if (!Object.hasOwn(voices, voice)) throw Error('missing')
      const id = voices[voice].providerId
      if (!/^[\w-]{4,80}$/.test(id)) throw Error()
      const a = await post('elevenlabs', '/v1/text-to-speech/' + id + '/with-timestamps', {
        text,
        model_id: 'eleven_multilingual_v2',
      })
      if (!a.audio_base64) throw Error()
      return { audio: a.audio_base64, times: a.normalized_alignment || a.alignment }
    },
    async listen(body, type, language = 'es') {
      const format = {
        'audio/wav': 'wav',
        'audio/webm': 'webm',
        'audio/ogg': 'ogg',
        'audio/mp4': 'm4a',
      }[type]
      if (!format || !Buffer.isBuffer(body) || !body.length) throw Error('format')
      const a = await post('openrouter', '/v1/audio/transcriptions', {
        model: process.env.UNDILLY_STT_MODEL || 'openai/whisper-1',
        input_audio: { data: body.toString('base64'), format },
        language: supported(language) ? language : 'es',
      })
      const transcript = typeof a.text === 'string' && a.text.trim()
      if (!transcript) throw Error()
      return transcript.slice(0, 400)
    },
  }
}
