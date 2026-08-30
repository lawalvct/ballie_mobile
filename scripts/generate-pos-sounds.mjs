import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sampleRate = 22_050;
const outputDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../assets/sounds',
);

function envelope(time, start, duration) {
  const local = time - start;
  if (local < 0 || local > duration) return 0;
  const attack = Math.min(1, local / 0.008);
  const release = Math.max(0, 1 - local / duration);
  return attack * release * release;
}

function createWave(tones) {
  const duration = Math.max(...tones.map((tone) => tone.start + tone.duration)) + 0.025;
  const samples = Math.ceil(duration * sampleRate);
  const dataSize = samples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let index = 0; index < samples; index += 1) {
    const time = index / sampleRate;
    const mixed = tones.reduce((value, tone) => {
      const local = time - tone.start;
      if (local < 0 || local > tone.duration) return value;
      const phase = 2 * Math.PI * tone.frequency * local;
      const oscillator =
        tone.shape === 'triangle' ? (2 / Math.PI) * Math.asin(Math.sin(phase)) : Math.sin(phase);
      return value + oscillator * tone.gain * envelope(time, tone.start, tone.duration);
    }, 0);
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixed)) * 32_767), 44 + index * 2);
  }

  return buffer;
}

fs.mkdirSync(outputDirectory, { recursive: true });
const profiles = {
  'pos-add.wav': [{ frequency: 1046, shape: 'sine', duration: 0.12, gain: 0.32, start: 0 }],
  'pos-minus.wav': [{ frequency: 392, shape: 'sine', duration: 0.12, gain: 0.3, start: 0 }],
  'pos-charge.wav': [
    { frequency: 659, shape: 'sine', duration: 0.12, gain: 0.28, start: 0 },
    { frequency: 880, shape: 'sine', duration: 0.17, gain: 0.34, start: 0.1 },
  ],
};

for (const [filename, tones] of Object.entries(profiles)) {
  fs.writeFileSync(path.join(outputDirectory, filename), createWave(tones));
}
