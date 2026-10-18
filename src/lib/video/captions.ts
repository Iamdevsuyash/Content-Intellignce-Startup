/**
 * WebVTT subtitles from the voiceover's timing: each spoken line becomes one or more cues of at most
 * two lines of `MAX_LINE` characters, with time shared out by length. Delivered beside the video
 * (YouTube, Facebook and LinkedIn take caption files); the picture already shows the key lines.
 */
const MAX_LINE = 42;

export interface CaptionLine {
  text: string;
  startSec: number;
  durationSec: number;
}

export function buildWebVtt(lines: CaptionLine[]): string {
  const cues: string[] = [];
  for (const line of lines) {
    const chunks = chunk(line.text);
    const chars = chunks.reduce((s, c) => s + c.length, 0) || 1;
    let at = line.startSec;
    for (const c of chunks) {
      const len = (line.durationSec * c.length) / chars;
      cues.push(`${cues.length + 1}\n${stamp(at)} --> ${stamp(at + len)}\n${wrap(c)}`);
      at += len;
    }
  }
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/** Split into cue-sized pieces (≤ 2 lines) on word boundaries. */
function chunk(text: string): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && cur.length + 1 + w.length > MAX_LINE * 2) {
      out.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
}

/** Break a cue into two balanced lines when it is longer than one. */
function wrap(text: string): string {
  if (text.length <= MAX_LINE) return text;
  const mid = text.length / 2;
  let best = -1;
  for (let i = 0; i < text.length; i++) if (text[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? text : `${text.slice(0, best)}\n${text.slice(best + 1)}`;
}

function stamp(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}
