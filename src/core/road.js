// Analytic endless road. s = metres travelled along the route, lat = metres right of centre line.
// The rider is ALWAYS at world z = 0: a point at distance s sits at z = -(s - riderS).
import { STAGES, TOTAL_M } from '../config.js';

const starts = [];
STAGES.reduce((a, st, i) => ((starts[i] = a), a + st.km * 1000), 0);
const BLEND = 1500;

export const route = {
  starts,
  total: TOTAL_M,
  // { index, stage, next, t (0..1 inside stage), blend (0..1 towards next, last 1.5 km) }
  at(s) {
    const w = ((s % TOTAL_M) + TOTAL_M) % TOTAL_M;
    let i = STAGES.length - 1;
    while (i > 0 && w < starts[i]) i--;
    const stage = STAGES[i], len = stage.km * 1000, d = w - starts[i];
    const k = Math.max(0, (d - (len - BLEND)) / BLEND);
    return { index: i, stage, next: STAGES[(i + 1) % STAGES.length], t: d / len, blend: k * k * (3 - 2 * k) };
  },
  // game clock in hours; the first stage is eased so sunrise happens early in the ride
  clock(s) {
    const { index, stage, t } = this.at(s);
    const k = index === 0 ? Math.pow(t, 0.45) : t;
    return stage.clock[0] + (stage.clock[1] - stage.clock[0]) * k;
  },
};

// The journey opens on a wide straight road, to feel the speed; it also closes on it, so the lap joins up.
export const OPEN = { len: 15000, blend: 2500, half: 10 };
const AVENUE = 9.5; // the whole route is a wide avenue: no narrow stretches
const OPEN_SCALE = { curve: 0, hill: 0.15 };
const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

function param(s, key) {
  const r = route.at(s);
  const v = r.stage.road[key] + (r.next.road[key] - r.stage.road[key]) * r.blend;
  const w = ((s % TOTAL_M) + TOTAL_M) % TOTAL_M;
  const k = Math.min(smooth((w - OPEN.len) / OPEN.blend), smooth((TOTAL_M - w) / OPEN.blend)); // 0 = open straight
  if (key === 'half') return OPEN.half + (Math.max(v, AVENUE) - OPEN.half) * k;
  return v * (OPEN_SCALE[key] + (1 - OPEN_SCALE[key]) * k);
}

const TAU = Math.PI * 2;
export const road = {
  // Long sweeping curves (radius 800 m or more), so even flat out they can be ridden. Phase starts at the end
  // of the opening straight: the first thing after it is one long bend.
  x(s) {
    const c = param(s, 'curve'), u = s - OPEN.len;
    return c * (3.2 * Math.sin((TAU * u) / 3600) + 0.8 * Math.sin((TAU * u) / 1900));
  },
  y(s) {
    const h = param(s, 'hill');
    return h * (Math.sin((TAU * s) / 1900 + 2.2) + 0.25 * Math.sin((TAU * s) / 530));
  },
  halfWidth(s) { return param(s, 'half'); },
  dx(s) { return (this.x(s + 1) - this.x(s - 1)) / 2; },
  dy(s) { return (this.y(s + 1) - this.y(s - 1)) / 2; },
  curvature(s) { return (this.x(s + 4) - 2 * this.x(s) + this.x(s - 4)) / 16; },
  toWorld(s, lat, h, riderS, out) {
    return out.set(this.x(s) + lat, this.y(s) + h, -(s - riderS));
  },
};
