// Deliver complete 40 ms frames outside the audio render thread.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(Math.round(sampleRate * 0.04))
    this.offset = 0
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input) return true
    for (const value of input) {
      this.buffer[this.offset++] = value
      if (this.offset === this.buffer.length) {
        this.port.postMessage(this.buffer)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('capture', Capture)
