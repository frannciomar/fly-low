// Classic analogue instruments: big speedometer, satellite tachometer, real needles behind domed glass.
// Dials are static textures (repainted only when the theme changes); motion is a mesh rotation.
import * as THREE from 'three';
import { GAME_NAME } from '../config.js';
import { lerp, smooth, lathe, plate, roundRectPts, Batch } from './geo.js';
import { SLOT, themeOf } from './themes.js';
import { D } from './designs.js';

const DEG = Math.PI / 180;
const VMAX_DIAL = 450, REV_MAX = 15;
const A0 = 210, SWEEP = 240; // degrees, anticlockwise from +X
const SPEEDO = { r: 0.142, out: 0.160, at: [0, 0.034, 0] }, TACH = { r: 0.074, out: 0.085, at: [-0.232, -0.052, -0.016] }, BOOST = { r: 0.050, out: 0.060, at: [0.212, -0.066, -0.016] };
// LCD module: a strip below the dial, clear of it, while riding; it slides up to its full height for the menu
export const LCD_W = 0.28, LCD_H = 0.175, LCD_STRIP = 427 / 640;
const LCD_Z = 0.019, LCD_RIDE_Y = -0.193, LCD_MENU_Y = 0.062;

const SPEED = { max: VMAX_DIAL, minor: 5, mid: 10, major: 50, red: 400, warn: 350, big: [0, 100, 200, 300, 400], small: [50, 150, 250, 350, 450], sizes: [0.255, 0.140], radii: [0.655, 0.745] };
const REVS = { max: REV_MAX, minor: 0.5, mid: 1, major: 3, red: 13, warn: 12, big: [0, 3, 6, 9, 12, 15], small: [], sizes: [0.34, 0], radii: [0.60, 0], tach: true };

const BAR = { max: 2.5, minor: 0.25, mid: 0.5, major: 1, red: 2.2, warn: 2, big: [0, 1, 2], small: [], sizes: [0.46, 0], radii: [0.58, 0], tach: true, lines: ['boost', 'bar'] }; // supercharger pressure
// electric machine: power and charge take the place of revs and boost
const WATT = { max: 300, minor: 10, mid: 50, major: 100, red: 250, warn: 200, big: [0, 100, 200, 300], small: [], sizes: [0.30, 0], radii: [0.60, 0], tach: true, lines: ['kW', ''] };
const CHARGE = { max: 100, minor: 10, mid: 25, major: 50, red: 1e3, warn: 1e3, big: [0, 50, 100], small: [], sizes: [0.40, 0], radii: [0.56, 0], tach: true, lines: ['%', 'bat'] };

function paintDial(c, d, D) {
  const g = c.getContext('2d'), R = c.width / 2, at = (v) => (A0 - SWEEP * v / d.max) * DEG;
  g.setTransform(1, 0, 0, 1, R, R); g.globalAlpha = 1; g.shadowBlur = 0; g.shadowColor = 'transparent';
  D.paint(g, R); g.globalAlpha = 1;
  const arc = (a, b, r, w, col) => { g.strokeStyle = col; g.lineWidth = w * R; g.lineCap = 'butt'; g.beginPath(); g.arc(0, 0, r * R, -at(a), -at(b)); g.stroke(); };
  if (D.tick === 'glow') { g.shadowBlur = R * 0.05; g.shadowColor = D.ring; }
  if (d.warn < d.max) { arc(d.warn, d.red, 0.955, 0.035, D.warn); arc(d.red, d.max, 0.94, 0.07, D.red); } arc(0, d.max, 0.984, 0.010, D.ring || D.ink);
  g.shadowBlur = 0;
  for (let v = 0; v <= d.max + 1e-6; v += d.minor) {
    const is = (n) => Math.abs(v / n - Math.round(v / n)) < 1e-6, k = is(d.major) ? 2 : is(d.mid) ? 1 : 0, col = v >= d.red ? '#ffffff' : k === 2 ? D.big : D.ink;
    g.save(); g.rotate(-at(v) + Math.PI / 2); // tick local frame: outwards is -y
    const r0 = [0.925, 0.885, 0.835][k] * R, r1 = 0.978 * R, w = [0.009, 0.016, 0.030][k] * R; g.fillStyle = col;
    if (D.tick === 'wedge') { g.beginPath(); g.moveTo(-w * 0.75, -r1); g.lineTo(w * 0.75, -r1); g.lineTo(w * 0.12, -r0); g.lineTo(-w * 0.12, -r0); g.fill(); }
    else if (D.tick === 'baton' && k === 2) { g.fillRect(-w * 0.8, -r1, w * 0.45, r1 - r0); g.fillRect(w * 0.35, -r1, w * 0.45, r1 - r0); }
    else if (D.tick === 'petal' && k === 2) { g.beginPath(); g.moveTo(0, -r0); g.quadraticCurveTo(-w * 1.5, -(r0 + r1) / 2 - w, 0, -r1); g.quadraticCurveTo(w * 1.5, -(r0 + r1) / 2 - w, 0, -r0); g.fill(); }
    else if (D.tick === 'glow' && k < 2) { g.globalAlpha = k ? 0.9 : 0.45; g.beginPath(); g.arc(0, -0.945 * R, w * (k ? 0.65 : 0.7), 0, 7); g.fill(); }
    else { const f = D.tick === 'line' ? 0.62 : D.tick === 'block' ? 1.15 : 0.8; g.fillRect(-w * f / 2, -r1, w * f, r1 - r0); }
    g.restore();
  }
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const font = (s, w = D.weight, it = D.italic) => { g.font = `${it ? 'italic ' : ''}${w} ${s * R}px ${D.font}`; };
  const num = (v, r, s) => { const a = at(v); g.save(); g.translate(Math.cos(a) * r * R, -Math.sin(a) * r * R); g.scale(0.9, 1); font(s); g.fillStyle = v >= d.red ? D.red : s > 0.2 ? D.big : D.ink; g.fillText(String(v), 0, s * R * 0.36); g.restore(); };
  d.big.forEach((v) => num(v, d.radii[0], d.sizes[0])); d.small.forEach((v) => num(v, d.radii[1], d.sizes[1]));
  g.fillStyle = D.logo;
  if (d.tach) { font(0.17, 600); g.fillText(d.lines?.[0] ?? 'x1000', 0, R * 0.52); font(0.14, 500); g.fillText(d.lines?.[1] ?? 'r/min', 0, R * 0.70); }
  else { font(0.125, 700); g.fillText(GAME_NAME, 0, R * 0.66); font(0.12, 600); g.fillText('km/h', 0, R * 0.40); }
}

function reflectionTexture() { // soft sky crescent caught by the domed glass
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  const l = g.createLinearGradient(40, 10, 150, 170); l.addColorStop(0, '#ffffff'); l.addColorStop(0.75, '#1b1b1b'); l.addColorStop(1, '#000000');
  g.fillStyle = l; g.beginPath(); g.arc(128, 128, 119, 0, 7); g.fill();
  g.shadowBlur = 8; g.shadowColor = '#000'; g.fillStyle = '#000'; g.beginPath(); g.ellipse(158, 178, 152, 128, -0.55, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const bezel = (r, out) => [[r - 0.004, 0.001], [r, 0.010], [r + (out - r) * 0.18, 0.0155], [r + (out - r) * 0.42, 0.0185], [r + (out - r) * 0.68, 0.0170], [r + (out - r) * 0.90, 0.0115], [out, 0.004], [out, -0.006]];

const places = () => [SPEEDO, { ...TACH, at: [...D.dials.tach, -0.016] }, { ...BOOST, at: [...D.dials.boost, -0.016] }];
/** One shell round the three dials and the display. sides = corners per dial: few give a faceted case. */
function shell() {
  const n = D.dials.sides, pts = [[-0.158, -0.272], [0.158, -0.272], [-0.170, -0.255], [0.170, -0.255]];
  for (const { out, at } of places()) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2, r = (out + 0.010) / Math.cos(Math.PI / n); pts.push([at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const run = (list) => { const h = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-7) h.pop(); h.push(p); } h.pop(); return h; };
  return [...run(pts), ...run(pts.reverse())];
}

/** Static metal and plastic, in pod space (origin = speedometer hub, facing +Z). */
function buildBody(b) {
  const housing = { slot: SLOT.housing };
  for (const { r, out, at } of places()) {
    const p = { p: at };
    b.add('chrome', lathe(bezel(r, out), 72, 1.2), p, { slot: SLOT.bezel });
    b.add('satin', lathe([[out + 0.003, 0.002], [out + 0.004, -0.004], [out + 0.001, -0.020], [out * 0.80, -0.050], [out * 0.45, -0.062], [0, -0.062]], 56), p, housing);
  }
  // one shell holds the three dials and the display
  const half = [[0.138, -0.276], [0.168, -0.256], [0.177, -0.166], [0.238, -0.150], [0.284, -0.112], [0.288, -0.052], [0.260, -0.004], [0.196, 0.024], [0.145, 0.135]];
  b.add('satin', plate(D.dials.sides ? shell() : D.id === 'japao' ? [...half, ...half.slice().reverse().map(([x, y]) => [-x - (y > -0.155 && y < 0.02 ? 0.030 : 0), y])] : [...half.map(([x, y]) => [x + (y > -0.155 && y < 0.03 ? 0.034 : 0), y + (y > -0.02 && y < 0.03 ? 0.028 : 0)]), ...half.slice().reverse().map(([x, y]) => [-x, y])], 0.040, { spline: false, bevel: 0.009, tess: 0.05 }), { p: [0, 0, -0.082] }, housing);
}

function needleGeometry(len, w, tail) {
  const s = new THREE.Shape(); s.moveTo(-w * 0.62, -tail); s.lineTo(w * 0.62, -tail); s.lineTo(w * 0.5, 0); s.lineTo(w * 0.17, len); s.lineTo(-w * 0.17, len); s.lineTo(-w * 0.5, 0); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: w * 0.10, bevelEnabled: true, bevelThickness: w * 0.10, bevelSize: w * 0.09, bevelOffset: -w * 0.09, bevelSegments: 1 });
}

export function createGauges(ctx, mats, lcdMat) {
  const size = ctx.quality.mobile ? 768 : 1024;
  const tex = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const maps = [tex(size), tex(size / 2), tex(size / 4)];
  const face = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.75, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3, envMapIntensity: 0.35 });
  const faces = maps.map(face);
  const needleMat = new THREE.MeshStandardMaterial({ roughness: 0.38, emissiveIntensity: 0.5 });
  const capMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.6 });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.05, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.5, emissive: 0xcfe0f2, emissiveMap: reflectionTexture(), emissiveIntensity: 0.1 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x3a0604, roughness: 0.25, emissive: 0xff1a08, emissiveIntensity: 0 });

  const pod = new THREE.Group(), dials = {}; pod.name = 'classico';
  const mesh = (g, m, parent, z = 0, order = 0) => { const o = new THREE.Mesh(g, m); o.position.z = z; o.renderOrder = order; parent.add(o); return o; };
  [['speed', SPEEDO], ['tach', TACH], ['boost', BOOST]].forEach(([key, { r, at = [0, 0, 0] }], i) => {
    const d = new THREE.Group(); d.position.set(...at); pod.add(d);
    mesh(new THREE.CircleGeometry(r, 72), faces[i], d, 0.001);
    const g = needleGeometry(r * (i ? 0.86 : 0.90), i ? 0.0085 : 0.0120, r * 0.20);
    const shadow = new THREE.Group(); shadow.position.set(r * 0.022, -r * 0.035, 0.0018); shadow.scale.z = 0.01; d.add(shadow); mesh(g, shadowMat, shadow, 0, 1);
    const needle = new THREE.Group(); needle.position.z = 0.0068; d.add(needle); mesh(g, needleMat, needle);
    mesh(lathe([[r * 0.115, -0.005], [r * 0.115, 0.002], [r * 0.100, 0.0045], [r * 0.055, 0.0055], [0, 0.0057]], 36), capMat, d, 0.0068);
    const glass = lathe([[r + 0.001, 0.0085], [r * 0.85, 0.0125], [r * 0.6, 0.0150], [r * 0.3, 0.0163], [0, 0.0167]], 48), p = glass.attributes.position, uv = glass.attributes.uv;
    for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / r / 2 + 0.5, p.getY(k) / r / 2 + 0.5);
    mesh(glass, glassMat, d, 0, 4);
    dials[key] = { node: d, needle, shadow, a: 0, v: 0 };
  });
  const lamp = mesh(lathe([[0.0062, -0.034], [0.0062, 0.002], [0.0046, 0.0042], [0, 0.0050]], 20), lampMat, pod); // shift lamp

  const lcd = new THREE.Group(), fb = new Batch(); lcd.name = 'lcd'; pod.add(lcd);
  fb.add('satin', plate(roundRectPts(LCD_W + 0.022, LCD_H + 0.022, 0.012, 6), 0.007, { spline: false, bevel: 0.0025 }), { p: [0, 0, -0.0078] }, 0x0b0c0e);
  fb.build(lcd, mats);
  const tft = mesh(new THREE.PlaneGeometry(LCD_W, LCD_H), lcdMat, lcd, 0.0022); tft.name = 'tft';

  let sweep = 9, t = 0, gear = 1, open = -1, theme = null;
  ctx.events.on('engineStart', () => { sweep = 0; });
  // under-damped spring: inertia and a small overshoot, with rest pins at both ends
  function drive(d, target, dt, w, z) {
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
    for (let i = 0; i < n; i++) { d.v += ((target - d.a) * w * w - 2 * z * w * d.v) * h; d.a += d.v * h; if (d.a < -0.004) { d.a = -0.004; d.v *= -0.3; } if (d.a > 1.012) { d.a = 1.012; d.v *= -0.3; } }
  }
  const show = (d, jitter) => { const r = (A0 - 90 - SWEEP * (d.a + jitter)) * DEG; d.needle.rotation.z = r; d.shadow.rotation.z = r; };

  return {
    pod, tft, dials, materials: [...faces, needleMat, capMat, glassMat], menuZ: LCD_Z, face: maps[0].image,
    get lcdY() { return lcd.position.y; }, get visible() { return lerp(LCD_STRIP, 1, Math.max(0, open)); },
    buildBody(meshMats) { ['speed', 'tach', 'boost'].forEach((k, i) => dials[k].node.position.set(...places()[i].at)); lamp.position.set(...D.dials.lamp, -0.010); lamp.visible = !D.electric;
      const b = new Batch(); buildBody(b); const g = new THREE.Group(), out = b.build(g, meshMats); pod.children.filter((c) => c.userData.body).forEach((c) => pod.remove(c)); g.userData.body = true; pod.add(g); return out; },
    setOpen(o) { // 0 strip, 1 full screen
      if (o === open) return; open = o;
      lcd.position.set(0, lerp(LCD_RIDE_Y, LCD_MENU_Y, o), LCD_Z); lcd.scale.y = lerp(LCD_STRIP, 1, o);
    },
    setTheme() {
      theme = themeOf(ctx.state);
      paintDial(maps[0].image, SPEED, theme.dial); paintDial(maps[1].image, D.electric ? WATT : REVS, theme.dial); paintDial(maps[2].image, D.electric ? CHARGE : BAR, theme.dial); maps.forEach((m) => { m.needsUpdate = true; });
      needleMat.color.set(theme.needle); needleMat.emissive.set(theme.needle); capMat.color.set(theme.cap);
    },
    update(dt, simDt) {
      const st = ctx.state, on = st.phase === 'starting' || st.phase === 'riding', k = st.speed / 117, n = ctx.night;
      sweep += dt; t += simDt;
      if (st.phase === 'crash') { // needles are thrown against the stop, then fall
        for (const d of [dials.speed, dials.tach, dials.boost]) { drive(d, st.phaseT < 0.35 ? 1 : 0, dt, st.phaseT < 0.35 ? 20 : 3.2, 0.14); show(d, 0); }
        return;
      }
      const wide = sweep < 1.15 && on ? smooth(0, 0.42, sweep) * (1 - smooth(0.52, 1.0, sweep)) : 0, h = sweep < 1.15 || !on ? dt : simDt;
      const sp = on ? st.speed * 3.6 / VMAX_DIAL : 0, rv = !on ? 0 : D.electric ? Math.max(0, ctx.kw || 0) / WATT.max : st.rpm * 14.4 / REV_MAX;
      if (st.gear !== gear) { if (st.phase === 'riding' && !D.electric) dials.tach.v += st.gear > gear ? 3.2 : 4.5; gear = st.gear; } // the revs flick as the gear goes in
      drive(dials.speed, Math.max(wide, sp), h, wide > 0 ? 34 : 13, 0.52);
      drive(dials.tach, Math.max(wide, rv), h, wide > 0 ? 38 : 24, 0.42);
      drive(dials.boost, Math.max(wide, D.electric ? (on ? (ctx.battery || 90) / 100 : 0) : Math.max(0, ctx.boost || 0) / BAR.max), h, wide > 0 ? 30 : 16, 0.5);
      if (!pod.visible) return;
      const buzz = Math.sin(t * 167) * 0.6 + Math.sin(t * 109 + 1.3) * 0.4, wander = Math.sin(t * 17.3) * Math.sin(t * 6.1), top = smooth(0.62, 1, k);
      show(dials.speed, on ? top * (0.0036 * buzz + 0.0040 * wander) + 0.0004 * buzz : 0);
      show(dials.tach, on && sweep > 1 ? (0.0022 + 0.004 * st.rpm * st.rpm) * buzz : 0);
      show(dials.boost, 0);
      const L = theme.light, pale = theme.lcd.bg > '#8';
      faces.forEach((m) => { m.emissive.setRGB(lerp(1, L[0], n), lerp(0.97, L[1], n), lerp(0.92, L[2], n)); m.emissiveIntensity = pale ? lerp(0.30, 0.42, n) : lerp(0.5, 0.95, n); });
      needleMat.emissiveIntensity = lerp(0.5, pale ? 0.5 : 0.95, n);
      glassMat.emissiveIntensity = lerp(0.12, 0.010, n);
      lampMat.emissiveIntensity = on && st.rpm > 0.9 && (t * 11 % 1) < 0.6 ? 3 : 0;
    },
  };
}
