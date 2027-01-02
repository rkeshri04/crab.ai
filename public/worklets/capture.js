// Hands the microphone's samples to the page (src/lib/transcription/capture.ts).
class CaptureProcessor extends AudioWorkletProcessor {
  process([input]) {
    if (input[0]) {
      // The browser reuses its buffer, so a copy is sent.
      const samples = input[0].slice();
      this.port.postMessage(samples, [samples.buffer]);
    }
    return true;
  }
}

registerProcessor("crab-capture", CaptureProcessor);
