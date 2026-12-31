// Stable keys belong to the profile. Provider identifiers and assets stay in the catalog.
export const voices = {
  chepetuber: {
    name: 'ChepeTuber',
    providerId: 'Z3Yo0ZDlF39g2TT3XYHx',
    preview:
      'https://storage.googleapis.com/eleven-public-prod/database/workspace/524f974973d64b1ebcaaf8a50632b2a0/voices/Z3Yo0ZDlF39g2TT3XYHx/7t2PWkFmNyv8aiYN8mS1.mp3',
  },
  janet: { name: 'Janet', providerId: 'eN69TiMb3rVFwNZe37yM' },
}

export const avatars = {
  classic: {
    name: 'Undilly',
    renderer: 'headphones',
    shell: 0xf1eaff,
    body: 0xcabaff,
    headphones: 0x7042b7,
    accent: 0xc4ef50,
  },
  mint: {
    name: 'Menta',
    renderer: 'headphones',
    shell: 0xe0fff4,
    body: 0x72dcce,
    headphones: 0x156464,
    accent: 0xffbe69,
  },
}

export const defaultVoiceId = voices.chepetuber.providerId
const configured = process.env.UNDILLY_VOICE || defaultVoiceId
if (!/^[\w-]{4,80}$/.test(configured)) throw Error('UNDILLY_VOICE inválida')
const voiceKey = Object.keys(voices).find((k) => voices[k].providerId === configured) || 'custom'
if (voiceKey === 'custom') voices.custom = { name: 'Voz personalizada', providerId: configured }
const avatarKey = process.env.UNDILLY_AVATAR || 'classic'
if (!Object.hasOwn(avatars, avatarKey)) throw Error('UNDILLY_AVATAR desconocido')

export function resolveCompanion(profile = {}) {
  const voice = Object.hasOwn(voices, profile.voice) ? profile.voice : voiceKey
  const avatar = Object.hasOwn(avatars, profile.avatar) ? profile.avatar : avatarKey
  const { providerId, ...details } = voices[voice]
  return { voice: { id: voice, ...details }, avatar: { id: avatar, ...avatars[avatar] } }
}

export function updatePreferences(profile, input) {
  const next = { ...profile }
  for (const [key, options] of [
    ['voice', voices],
    ['avatar', avatars],
  ]) {
    if (!Object.hasOwn(input, key)) continue
    const id = input[key]
    if (id === null) delete next[key]
    else if (typeof id === 'string' && Object.hasOwn(options, id)) next[key] = id
    else throw Object.assign(Error('Invalid preference'), { status: 400 })
  }
  return next
}
