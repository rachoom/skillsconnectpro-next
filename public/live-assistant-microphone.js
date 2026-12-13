class LiveAssistantMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
    this.offset = 0;
    this.chunk = new ArrayBuffer(1600);
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;

    let pcm = new DataView(this.chunk);
    for (const sample of input) {
      this.sum += sample;
      this.count += 1;
      this.phase += 16000;
      if (this.phase < sampleRate) continue;

      this.phase -= sampleRate;
      const average = Math.max(-1, Math.min(1, this.sum / this.count));
      pcm.setInt16(this.offset, average * (average < 0 ? 32768 : 32767), true);
      this.offset += 2;
      this.sum = 0;
      this.count = 0;
      if (this.offset === this.chunk.byteLength) {
        this.port.postMessage(this.chunk, [this.chunk]);
        this.chunk = new ArrayBuffer(1600);
        this.offset = 0;
        pcm = new DataView(this.chunk);
      }
    }
    return true;
  }
}

registerProcessor('live-assistant-microphone', LiveAssistantMicrophone);
