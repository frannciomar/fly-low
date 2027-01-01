// Bikes, paints, guardian angels ('mascot' in code and in the save) and the goals that unlock them. Progress survives game over.
// The dash draws all of this from ctx.state.garage; nothing is shown outside the bike's panel.
const KEY = 'flylow.garage.v1';

export const SKINS = ['seria', 'colorida', 'feminina'];
export const BIKES = {
  japao: { name: 'Kaze', country: 'Japão', mascot: 'Grou', power: 'corte', powerName: 'Lâmina', goal: null },
  brasil: { name: 'Arara', country: 'Brasil', mascot: 'Arara', power: 'grito', powerName: 'Grito supersônico', goal: { stat: 'km', need: 25, text: 'Rode 25 km no total' } },
  italia: { name: 'Fulmine', country: 'Itália', mascot: 'Falcão', power: 'raio', powerName: 'Raio', goal: { stat: 'fastS', need: 40, text: 'Some 40 s acima de 400 km/h' } },
  eua: { name: 'Liberty', country: 'EUA', mascot: 'Águia', power: 'garra', powerName: 'Garra magnética', goal: { stat: 'police', need: 3, text: 'Derrube 3 policiais' } },
  noruega: { name: 'Fjord', country: 'Noruega', mascot: 'Tubarão', power: 'agua', powerName: 'Jato de água', goal: { stat: 'journey', need: 80, text: 'Rode 80 km em uma só jornada' } },
  russia: { name: 'Buran', country: 'Rússia', mascot: 'Coruja', power: 'missil', powerName: 'Mísseis', goal: { stat: 'destroyed', need: 100, text: 'Destrua 100 veículos' } },
};
export const BIKE_IDS = Object.keys(BIKES);
const MASCOT_GOAL = { stat: 'km', need: 10, text: 'Rode 10 km com esta moto' };
const SKIN_GOAL = {
  colorida: { stat: 'destroyed', need: 30, text: 'Destrua 30 veículos com esta moto' },
  feminina: { stat: 'km', need: 40, text: 'Rode 40 km com esta moto' },
};

export function createGarage(state, events, unlockAll = false) {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* none */ }
  d ||= {};
  d.total ||= { km: 0, destroyed: 0, police: 0, fastS: 0, journey: 0 };
  d.bike ||= {};
  d.got ||= {}; // 'bike:id', 'mascot:id', 'skin:id:paint'
  for (const id of BIKE_IDS) d.bike[id] ||= { km: 0, destroyed: 0 };
  // Goals are an ARCADE thing: NORMAL is a free ride (even on an empty road) and nothing done there counts.
  const counting = () => state.options.modo === 'arcade';
  d.run ||= { km: (state.odometer || 0) / 1000, at: state.odometer || 0 }; // ARCADE kilometres of this journey

  const has = (k) => unlockAll || !!d.got[k];
  const bikeOpen = (id) => !BIKES[id].goal || has('bike:' + id);
  const mascotOpen = (id) => has('mascot:' + id);
  const skinOpen = (id, skin) => bikeOpen(id) && (skin === 'seria' || has(`skin:${id}:${skin}`));

  function save() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ } }

  function progress(goal, stats) { return { text: goal.text, need: goal.need, have: Math.min(goal.need, Math.floor(stats[goal.stat])) }; }

  function publish() {
    state.garage = {
      total: d.total,
      bikes: BIKE_IDS.map((id) => {
        const b = BIKES[id], s = d.bike[id];
        return {
          id, ...b, unlocked: bikeOpen(id), goal: b.goal && progress(b.goal, d.total),
          km: s.km,
          mascotOpen: mascotOpen(id), mascotGoal: progress(MASCOT_GOAL, s),
          skins: SKINS.map((skin) => ({ id: skin, unlocked: skinOpen(id, skin), goal: SKIN_GOAL[skin] ? progress(SKIN_GOAL[skin], s) : null })),
        };
      }),
    };
  }

  function grant(key, info) {
    if (d.got[key]) return;
    d.got[key] = 1; save();
    events.emit('unlock', info);
  }

  function check() {
    for (const id of BIKE_IDS) {
      const g = BIKES[id].goal, s = d.bike[id];
      if (g && d.total[g.stat] >= g.need) grant('bike:' + id, { type: 'bike', bike: id });
      if (s[MASCOT_GOAL.stat] >= MASCOT_GOAL.need) grant('mascot:' + id, { type: 'mascot', bike: id });
      for (const [skin, sg] of Object.entries(SKIN_GOAL)) if (s[sg.stat] >= sg.need) grant(`skin:${id}:${skin}`, { type: 'skin', bike: id, skin });
    }
    publish();
  }

  events.on('destroyed', () => { if (!counting()) return; d.total.destroyed++; d.bike[state.options.tema].destroyed++; if (state.options.tema) check(); });
  events.on('policeDown', () => { if (!counting()) return; d.total.police++; check(); });

  let t = 0;
  function ride(metres, seconds, fast) {
    if (state.odometer < d.run.at) d.run.km = 0; // a new journey started
    d.run.at = state.odometer;
    if (!counting()) return;
    d.run.km += metres / 1000;
    d.total.km += metres / 1000; d.bike[state.options.tema].km += metres / 1000;
    d.total.journey = Math.max(d.total.journey, d.run.km);
    if (fast) d.total.fastS += seconds;
    t += seconds;
    if (t > 1) { t = 0; check(); save(); }
  }

  check();
  return { ride, save, bikeOpen, mascotOpen, skinOpen };
}
