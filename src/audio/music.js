// The player on the panel: songs picked from the rider's own device (they never leave it) and the three volumes.
// Levels go from 0 to 10; engine and ambience at 8 are the game's own mix.
const KEY = 'flylow.volume.v1';
const AUDIO = /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus|weba)$/i;

export function createMusic(ctx) {
  const vol = { motor: 8, amb: 8, musica: 5 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    for (const k in vol) if (Number.isFinite(saved?.[k])) vol[k] = Math.max(0, Math.min(10, Math.round(saved[k])));
  } catch { /* private mode */ }

  let ac = null, mix = null, el = null, out = null, meter = null, wave = null, index = -1, wanted = false, ducked = false;
  const list = [];

  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'audio/*'; input.multiple = true; input.hidden = true;
  document.body.appendChild(input);

  const glide = (param, v) => param.setTargetAtTime(v, ac.currentTime, 0.06);
  function apply() {
    if (!ac) return;
    glide(mix.engineVol.gain, vol.motor / 8);
    glide(mix.ambVol.gain, vol.amb / 8);
    glide(out.gain, (vol.musica / 10) * 0.9 * (ducked ? 0.3 : 1));
  }

  /** Called once, when the audio context is born. */
  function attach(context, mixer) {
    ac = context; mix = mixer;
    out = ac.createGain(); out.connect(ac.destination); // past the slow-motion filter and the limiter: the song stays clean
    meter = ac.createAnalyser(); meter.fftSize = 256; wave = new Uint8Array(meter.fftSize);
    el = new Audio(); el.preload = 'auto';
    ac.createMediaElementSource(el).connect(meter); meter.connect(out);
    el.addEventListener('ended', () => go(1));
    apply();
  }

  function play() {
    if (!el || index < 0) return;
    wanted = true;
    el.play()?.catch?.(() => { wanted = false; });
  }
  function go(step) {
    if (!el || !list.length) return;
    index = (index + step + list.length) % list.length;
    el.src = list[index].url;
    play();
    ctx.events.emit('track', list[index].name);
  }

  input.addEventListener('change', () => {
    const first = list.length;
    for (const f of input.files) {
      if (f.type.startsWith('audio') || AUDIO.test(f.name)) list.push({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) });
    }
    input.value = '';
    if (list.length > first && !wanted) { index = first - 1; go(1); }
  });

  ctx.events.on('music', (key) => {
    const [kind, a, b] = key.split(':');
    if (kind === 'vol') {
      vol[a] = Math.max(0, Math.min(10, b === '+' ? vol[a] + 1 : b === '-' ? vol[a] - 1 : +b.slice(1)));
      try { localStorage.setItem(KEY, JSON.stringify(vol)); } catch { /* private mode */ }
      apply();
    } else if (a === 'add') {
      if (ctx.state.phase === 'idle') input.click(); // the file window must not open with the bike moving
    } else if (a === 'play') {
      if (!list.length) { if (ctx.state.phase === 'idle') input.click(); } else if (wanted) { wanted = false; el.pause(); } else play();
    } else go(a === 'prev' ? -1 : 1);
  });

  document.addEventListener('visibilitychange', () => {
    if (!el || !wanted) return;
    if (document.hidden) el.pause(); else play();
  });

  ctx.music = {
    vol,
    get name() { return list[index]?.name ?? ''; },
    get count() { return list.length; },
    get index() { return index; },
    get playing() { return wanted; },
    level() { // 0..1, for the bars on the panel
      if (!meter || !wanted) return 0;
      meter.getByteTimeDomainData(wave);
      let sum = 0; for (const x of wave) sum += (x - 128) * (x - 128);
      return Math.min(1, Math.sqrt(sum / wave.length) / 42);
    },
  };

  return {
    attach,
    update() { const d = ctx.state.phase === 'crash'; if (d !== ducked) { ducked = d; apply(); } },
  };
}
