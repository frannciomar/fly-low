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

  let shuffle = false, repeat = 'all', order = []; // repeat: off, all, one; order: the sequence the songs play in
  try { const s = JSON.parse(localStorage.getItem(KEY)); shuffle = !!s?.shuffle; if (['off', 'all', 'one'].includes(s?.repeat)) repeat = s.repeat; } catch { /* private mode */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...vol, shuffle, repeat })); } catch { /* private mode */ } };
  function reorder() { // shuffled: every song once, starting from the one playing
    order = list.map((_, i) => i);
    if (!shuffle) return;
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const at = order.indexOf(index); if (at > 0) [order[0], order[at]] = [order[at], order[0]];
  }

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
    el.addEventListener('ended', () => go(1, true));
    apply();
  }

  function play() {
    if (!el || index < 0) return;
    wanted = true;
    el.play()?.catch?.(() => { wanted = false; });
  }
  function select(i, start = true) {
    index = i;
    el.src = list[index].url;
    if (start) { play(); ctx.events.emit('track', list[index].name); }
  }
  function go(step, ended = false) {
    if (!el || !list.length) return;
    if (ended && repeat === 'one') return select(index);
    const n = order.indexOf(index) + step;
    if (ended && repeat === 'off' && n >= order.length) { wanted = false; return select(order[0], false); } // the list is over: wait at its start
    select(order[(n + order.length) % order.length]);
  }

  input.addEventListener('change', () => {
    const first = list.length;
    for (const f of input.files) {
      if (f.type.startsWith('audio') || AUDIO.test(f.name)) list.push({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) });
    }
    input.value = '';
    if (list.length === first) return;
    reorder();
    if (!wanted && el) select(first);
  });

  // the file window must not open with the bike moving; stopped with the engine on counts too
  const still = () => ctx.state.phase === 'idle' || (ctx.state.phase === 'riding' && ctx.state.speed < 0.5);
  ctx.events.on('music', (key) => {
    const [kind, a, b] = key.split(':');
    if (kind === 'vol') {
      vol[a] = Math.max(0, Math.min(10, b === '+' ? vol[a] + 1 : b === '-' ? vol[a] - 1 : +b.slice(1)));
      save();
      apply();
    } else if (a === 'shuffle') { shuffle = !shuffle; reorder(); save(); }
    else if (a === 'repeat') { repeat = repeat === 'all' ? 'one' : repeat === 'one' ? 'off' : 'all'; save(); }
    else if (a === 'pick') { if (el && list[+b]) select(+b); }
    else if (a === 'add') {
      if (still()) input.click();
    } else if (a === 'play') {
      if (!list.length) { if (still()) input.click(); } else if (wanted) { wanted = false; el.pause(); } else play();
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
    get shuffle() { return shuffle; },
    get repeat() { return repeat; },
    nameAt: (i) => list[i]?.name ?? '',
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
