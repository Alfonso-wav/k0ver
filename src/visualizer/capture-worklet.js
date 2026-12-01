// Hilo de audio: agrupa las muestras en bloques mono de 512 y los entrega en orden.
// Así el análisis no pierde golpes aunque el dibujo vaya a 30 FPS.
// No escribe en su salida: solo emite silencio.
const BLOCK = 512;

class K0verCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(BLOCK);
    this.filled = 0;
  }

  process([channels], [output]) {
    const length = output[0].length;
    for (let i = 0; i < length; i++) {
      let sample = 0;
      for (const channel of channels) sample += channel[i];
      // Sin canales no hay señal: cuenta como silencio.
      this.block[this.filled++] = channels.length ? sample / channels.length : 0;
      if (this.filled === BLOCK) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(BLOCK);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('k0ver-capture', K0verCapture);
