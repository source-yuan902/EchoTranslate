// 浏览器提供 16 kHz 音频。分批传给页面，输出端始终静音，避免扬声器回授。
class VoiceInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.data = new Float32Array(640);
    this.used = 0;
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples) {
      for (const sample of samples) {
        this.data[this.used++] = sample;
        if (this.used === this.data.length) {
          this.port.postMessage(this.data);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
