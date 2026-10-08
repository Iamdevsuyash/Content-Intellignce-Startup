/**
 * Minimal PCM audio helpers for voiceovers: read and write 16-bit WAV, trim silence, resample,
 * level the loudness and lay clips out on one track. Pure functions on `Int16Array` mono samples,
 * so the narration track is built the same way whichever renderer plays it.
 */

export interface PcmAudio {
  /** Mono, signed 16-bit. */
  samples: Int16Array;
  sampleRate: number;
}

export function durationOf(a: PcmAudio): number {
  return a.samples.length / a.sampleRate;
}

/** Parse a PCM WAV (8/16-bit, any channel count; channels are averaged to mono). */
export function parseWav(bytes: Uint8Array): PcmAudio {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");

  let format: { channels: number; sampleRate: number; bits: number; codec: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt ") {
      format = { codec: view.getUint16(body, true), channels: view.getUint16(body + 2, true), sampleRate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    } else if (id === "data") {
      if (!format) throw new Error("WAV data before format");
      if (format.codec !== 1 || (format.bits !== 16 && format.bits !== 8)) throw new Error(`Unsupported WAV encoding (codec ${format.codec}, ${format.bits}-bit)`);
      // Streaming encoders write 0 or 0xFFFFFFFF as the data size; read to the end then.
      const end = size === 0 || size === 0xffffffff ? bytes.length : Math.min(bytes.length, body + size);
      const bytesPerSample = format.bits / 8;
      const frames = Math.floor((end - body) / (bytesPerSample * format.channels));
      const samples = new Int16Array(frames);
      for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let c = 0; c < format.channels; c++) {
          const at = body + (f * format.channels + c) * bytesPerSample;
          sum += format.bits === 16 ? view.getInt16(at, true) : (view.getUint8(at) - 128) << 8;
        }
        samples[f] = Math.round(sum / format.channels);
      }
      return { samples, sampleRate: format.sampleRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}

/** Raw little-endian signed 16-bit mono PCM (e.g. `audio/L16;rate=24000`). */
export function pcmFromBytes(bytes: Uint8Array, sampleRate: number): PcmAudio {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Int16Array(Math.floor(bytes.length / 2));
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true);
  return { samples, sampleRate };
}

export function encodeWav({ samples, sampleRate }: PcmAudio): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(out.buffer);
  const write = (at: number, s: string) => [...s].forEach((ch, i) => (out[at + i] = ch.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return out;
}

/**
 * Cut leading and trailing silence (TTS adds ~0.25 s at each end), keeping `padSec` so words are
 * not clipped. Silence is anything quieter than `threshold` (fraction of full scale) per 10 ms.
 */
export function trimSilence(a: PcmAudio, threshold = 0.01, padSec = 0.05): PcmAudio {
  const win = Math.max(1, Math.round(a.sampleRate * 0.01));
  const limit = threshold * 32768;
  const loud = (start: number) => {
    let peak = 0;
    for (let i = start; i < Math.min(a.samples.length, start + win); i++) peak = Math.max(peak, Math.abs(a.samples[i]));
    return peak > limit;
  };
  let first = 0;
  while (first < a.samples.length && !loud(first)) first += win;
  if (first >= a.samples.length) return { samples: new Int16Array(0), sampleRate: a.sampleRate };
  let last = a.samples.length - win;
  while (last > first && !loud(last)) last -= win;
  const pad = Math.round(a.sampleRate * padSec);
  return { samples: a.samples.slice(Math.max(0, first - pad), Math.min(a.samples.length, last + win + pad)), sampleRate: a.sampleRate };
}

/** Linear-interpolation resample; fine for speech between common rates. */
export function resample(a: PcmAudio, sampleRate: number): PcmAudio {
  if (a.sampleRate === sampleRate) return a;
  const ratio = a.sampleRate / sampleRate;
  const out = new Int16Array(Math.floor(a.samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const j = Math.floor(pos);
    const next = a.samples[Math.min(j + 1, a.samples.length - 1)];
    out[i] = Math.round(a.samples[j] + (next - a.samples[j]) * (pos - j));
  }
  return { samples: out, sampleRate };
}

/** Clips placed at given start times on one silent track of `durationSec` (overlaps are summed). */
export function mixAt(clips: { audio: PcmAudio; startSec: number }[], durationSec: number, sampleRate: number): PcmAudio {
  const track = new Float32Array(Math.ceil(durationSec * sampleRate));
  for (const { audio, startSec } of clips) {
    const s = resample(audio, sampleRate).samples;
    const at = Math.round(startSec * sampleRate);
    for (let i = 0; i < s.length && at + i < track.length; i++) if (at + i >= 0) track[at + i] += s[i];
  }
  const samples = new Int16Array(track.length);
  for (let i = 0; i < track.length; i++) samples[i] = Math.max(-32768, Math.min(32767, Math.round(track[i])));
  return { samples, sampleRate };
}

/**
 * Level speech to a consistent loudness: RMS of the voiced parts brought to `targetDbfs`, with
 * peaks kept below −1 dBFS. −16 dBFS measured −17 LUFS (peaks −2 dBFS) on Gemini TTS speech, close
 * to the −14 to −16 LUFS social platforms play at; they turn loud audio down but not quiet audio up.
 */
export function levelSpeech(a: PcmAudio, targetDbfs = -16): PcmAudio {
  const win = Math.max(1, Math.round(a.sampleRate * 0.02));
  let energy = 0;
  let voiced = 0;
  let peak = 0;
  for (let start = 0; start < a.samples.length; start += win) {
    let e = 0;
    const end = Math.min(a.samples.length, start + win);
    for (let i = start; i < end; i++) {
      e += a.samples[i] * a.samples[i];
      peak = Math.max(peak, Math.abs(a.samples[i]));
    }
    if (Math.sqrt(e / (end - start)) > 0.01 * 32768) {
      energy += e;
      voiced += end - start;
    }
  }
  if (!voiced || !peak) return a;
  const rms = Math.sqrt(energy / voiced);
  const target = 32768 * 10 ** (targetDbfs / 20);
  const gain = Math.min(target / rms, (32768 * 10 ** (-1 / 20)) / peak);
  const samples = new Int16Array(a.samples.length);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.max(-32768, Math.min(32767, Math.round(a.samples[i] * gain)));
  return { samples, sampleRate: a.sampleRate };
}
