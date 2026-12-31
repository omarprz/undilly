// Standalone PCM WAV files allow the existing transcription endpoint to process
// each span once. Appending fragments of a WebM recording would lose its header.
export function wav(frames, rate) {
  const outputRate = 16000
  const stride = rate / outputRate
  const n = Math.floor((frames.length * frames[0].length) / stride)
  const raw = new Uint8Array(44 + n * 2)
  const data = new DataView(raw.buffer)
  const tag = (offset, value) => raw.set(new TextEncoder().encode(value), offset)
  const uint = (offset, v) => data.setUint32(offset, v, true)
  tag(0, 'RIFF')
  uint(4, raw.length - 8)
  tag(8, 'WAVEfmt ')
  uint(16, 16)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  uint(24, outputRate)
  uint(28, outputRate * 2)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  tag(36, 'data')
  uint(40, n * 2)
  const width = frames[0].length
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * stride),
      b = Math.max(a + 1, Math.floor((i + 1) * stride))
    let sum = 0
    for (let j = a; j < b; j++) sum += frames[Math.floor(j / width)][j % width]
    data.setInt16(44 + i * 2, Math.min(1, Math.max(-1, sum / (b - a))) * 32767, true)
  }
  return new Blob([raw], { type: 'audio/wav' })
}

// Only apply to speech recognizer output. The editor keeps the unfiltered
// original available until the next edit. Never rewrite the typed prefix.
export function reviewDictation(text) {
  const promo = /(?:^|(?<=[.!?…]))\s*(?:¡?suscr[ií]bete(?: al canal)?|subscribe to (?:my|the) channel)[!.]+(?=\s|$)/giu
  const goodbye = /¡adi[oó]s!/giu
  const repeated = (text.match(goodbye) || []).length > 1
  let result = text.replace(promo, ' ')
  if (repeated) {
    result = result.replace(/(?:¡s[ií]!\s*)?¡adi[oó]s!/giu, ' ')
  }
  return result === text ? text : result.replace(/\s+/gu, ' ').trim()
}

export function phrases(rate, send) {
  let frames = [],
    levels = []
  function cut(n) {
    const part = frames.splice(0, n)
    const energy = levels.splice(0, n)
    // A few 40 ms peaks or a constant low hum aren't enough to transcribe.
    const loud = energy.filter((v) => v > 0.006)
    if (loud.length < 7) return
    const peak = Math.max(...loud)
    if (peak < 0.018 && peak < 1.5 * Math.min(...energy)) return
    const first = energy.findIndex((v) => v > 0.005)
    const last = energy.findLastIndex((v) => v > 0.005)
    send(wav(part.slice(Math.max(0, first - 5), last + 5), rate))
  }
  return {
    push(frame) {
      let power = 0
      for (const v of frame) power += v * v
      const level = Math.sqrt(power / frame.length)
      frames.push(frame)
      levels.push(level)
      // Prefer a pause of 320 ms. For sustained speech use a quiet point
      // near the end of a four-second window without duplicating any audio.
      if (levels.length >= 40 && levels.slice(-8).every((v) => v < 0.005)) cut(levels.length)
      else if (levels.length >= 100) {
        let best = 99
        for (let i = 98; i >= 75; i--) if (levels[i] < levels[best]) best = i
        cut(best + 1)
      }
      return Math.min(1, level * 12)
    },
    flush() {
      if (frames.length) cut(frames.length)
    },
  }
}

export async function capture(stream, send, onLevel, onEnd) {
  let context
  try {
    context = new AudioContext()
    if (!context.audioWorklet) throw Error('AudioWorklet unavailable')
    await Promise.race([
      context.resume(),
      new Promise((_, reject) => setTimeout(() => reject(Error('suspended')), 2000)),
    ])
    await context.audioWorklet.addModule('/capture.js')
    const mic = context.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(context, 'capture', {
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    const parts = phrases(context.sampleRate, send)
    node.port.onmessage = ({ data }) => onLevel(parts.push(data))
    node.onprocessorerror = () => onEnd(true)
    // The processor writes no output, so the microphone never plays back.
    mic.connect(node).connect(context.destination)
    return () => {
      node.port.onmessage = null
      node.port.close()
      mic.disconnect()
      node.disconnect()
      context.close().catch(() => {})
      parts.flush()
    }
  } catch {
    context?.close().catch(() => {})
    // Browsers without AudioWorklet still support a single recording.
    const recorder = new MediaRecorder(stream)
    const chunks = []
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    let resolve
    const done = new Promise((r) => {
      resolve = r
    })
    recorder.onerror = () => {
      resolve()
      onEnd(true)
    }
    recorder.onstop = () => {
      if (chunks.length) send(new Blob(chunks, { type: recorder.mimeType.split(';')[0] }))
      resolve()
      onEnd()
    }
    recorder.start()
    return () => {
      if (recorder.state !== 'inactive') recorder.stop()
      return done
    }
  }
}

// capture.js supplies 40 ms frames. Keep the beginning of the first syllable,
// ignore isolated peaks and leave enough silence for a pause mid-sentence.
export function utterance(rate, onTurn, onLevel) {
  let frames = [],
    votes = [],
    speaking = false,
    quiet = 0,
    floor = 0.002,
    ended = false
  return (frame) => {
    if (ended) return
    let energy = 0
    for (const x of frame) energy += x * x
    const rms = Math.sqrt(energy / frame.length)
    const voiced = rms > Math.max(0.006, floor * (speaking ? 2 : 3))
    frames.push(frame)
    if (!speaking) {
      if (!voiced) floor = 0.94 * floor + 0.06 * rms
      votes.push(voiced)
      if (votes.length > 6) votes.shift()
      if (frames.length > 12) frames.shift()
      speaking = votes.filter(Boolean).length >= 4
    }
    onLevel(Math.min(rms * 14, 1), speaking)
    if (!speaking) return
    quiet = voiced ? 0 : quiet + 1
    if (quiet >= 30 || frames.length >= 750) {
      ended = true
      // Keep a short tail, without uploading the entire pause.
      onTurn(wav(frames.slice(0, frames.length - Math.max(0, quiet - 4)), rate))
    }
  }
}

// One device grant for the whole call. While waiting for the reply the track
// is disabled and no frames are retained, including the avatar's own speech.
export function conversationInput({ level, turn, error }) {
  const context = new AudioContext()
  let stream,
    node,
    source,
    timeout,
    closed = false,
    receive
  function mute() {
    clearTimeout(timeout)
    receive = null
    if (stream) stream.getAudioTracks()[0].enabled = false
  }
  function close() {
    if (closed) return
    closed = true
    mute()
    stream?.getTracks().forEach((t) => t.stop())
    if (node) {
      node.port.onmessage = null
      node.port.close()
      node.disconnect()
    }
    source?.disconnect()
    context.close().catch(() => {})
  }
  function listen() {
    if (closed) return
    const track = stream.getAudioTracks()[0]
    if (track.readyState === 'ended') return error('lost')
    receive = utterance(
      context.sampleRate,
      (blob) => {
        mute()
        turn(blob)
      },
      level,
    )
    track.enabled = true
    timeout = setTimeout(() => error('idle'), 60000)
  }
  async function open() {
    if (!context.audioWorklet || !navigator.mediaDevices?.getUserMedia) throw Error('unsupported')
    await context.resume()
    await context.audioWorklet.addModule('/capture.js')
    if (closed) return
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    if (closed) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    stream.getAudioTracks()[0].onended = () => {
      if (!closed) error('lost')
    }
    source = context.createMediaStreamSource(stream)
    node = new AudioWorkletNode(context, 'capture', { channelCount: 1, channelCountMode: 'explicit' })
    node.onprocessorerror = () => error('lost')
    node.port.onmessage = ({ data }) => receive?.(data)
    source.connect(node).connect(context.destination)
  }
  return { open, listen, mute, close }
}
