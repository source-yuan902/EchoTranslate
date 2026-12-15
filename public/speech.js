// 16 kHz 单声道，每帧 20 ms。只保留短暂前导音和当前这句话。
const SIZE = 320;
export function segmentSpeech(emit, level = () => {}) {
  let pending = new Float32Array(SIZE),
    used = 0,
    clock = 0;
  let frames = [],
    voiced = 0,
    silence = 0,
    floor = 0.001;
  function finish() {
    const audio = frames;
    const start = clock - audio.length * 20;
    const valid = voiced >= 8;
    const end = clock - Math.max(0, silence - 6) * 20;
    frames = [];
    voiced = 0;
    silence = 0;
    if (!valid) return;
    const samples = new Float32Array(Math.max(6400, audio.length * SIZE));
    audio.forEach((frame, i) => samples.set(frame, i * SIZE));
    emit({ start, end, samples });
  }
  function frame(chunk) {
    clock += 20;
    let power = 0;
    for (const value of chunk) power += value * value;
    const rms = Math.sqrt(power / SIZE);
    level(Math.min(1, rms * 10));
    frames.push(chunk);
    if (rms >= Math.max(0.006, Math.min(0.035, 3 * floor))) {
      voiced++;
      silence = 0;
    } else if (!voiced) {
      floor = 0.96 * floor + 0.04 * rms;
      if (frames.length > 10) frames.shift();
    } else silence++;
    if (silence >= 23 || frames.length >= 225 || (frames.length >= 155 && silence >= 6)) finish();
  }
  return {
    push(samples) {
      for (let i = 0; i < samples.length; ) {
        const count = Math.min(SIZE - used, samples.length - i);
        pending.set(samples.subarray(i, i + count), used);
        used += count;
        i += count;
        if (used === SIZE) {
          const full = pending;
          pending = new Float32Array(SIZE);
          used = 0;
          frame(full);
        }
      }
    },
    flush() {
      if (used) {
        frame(pending);
        used = 0;
        pending = new Float32Array(SIZE);
      }
      finish();
    },
  };
}

export function timestamp(ms, full = false) {
  const pad = (v, n = 2) => String(v).padStart(n, '0');
  const h = Math.floor(ms / 3600000);
  return (
    (full || h ? pad(h) + ':' : '') +
    pad(Math.floor(ms / 60000) % 60) +
    ':' +
    pad(Math.floor(ms / 1000) % 60) +
    (full ? ',' + pad(ms % 1000, 3) : '')
  );
}

export function subtitles(rows, format) {
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  return (
    rows
      .map(({ start, end, source, target }, i) => {
        const line =
          format === 'srt'
            ? i + 1 + '\n' + timestamp(start, true) + ' --> ' + timestamp(end, true)
            : '[' + timestamp(start) + ']';
        return [line, clean(source), clean(target)].filter(Boolean).join('\n');
      })
      .join('\n\n') + '\n'
  );
}
