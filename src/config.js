// Single source of truth for the game's name, route and tuning.
export const GAME_NAME = 'FLYLOW'; // subtitle: MAKE YOUR PEACE (drawn in core/logo.js)
export const AUTHOR = 'Franciomar Silva';
export const CHECKPOINT_ENABLED = false; // paid feature, not reachable in the demo
export const MAX_LIVES = 3;

// clock: hours counted from 00:00 of day 1 (30 = 06:00 of day 2).
// curve/tight/hill: metres of amplitude. half: half road width (lanes at +/-half/2).
const S = (id, name, country, km, biome, clock, o) => ({
  id, name, country, km, biome, clock,
  road: { curve: o.curve, tight: o.tight, hill: o.hill, half: o.half },
  weather: { cloud: 0.3, rain: 0, snow: 0, fog: 0, aurora: 0, storm: 0, ...o.weather },
  traffic: o.traffic, police: o.police,
});

export const STAGES = [
  S('serra', 'Serra do Rio do Rastro', 'Brasil', 150, 'serra', [5.35, 8], { curve: 45, tight: 13, hill: 38, half: 6, traffic: 0.35, police: 0.1, weather: { cloud: 0.35, fog: 0.35 } }),
  S('rio', 'Rio de Janeiro', 'Brasil', 150, 'coast_rio', [8, 11], { curve: 60, tight: 5, hill: 8, half: 8, traffic: 0.7, police: 0.4, weather: { cloud: 0.25 } }),
  S('atacama', 'Deserto do Atacama', 'Chile', 190, 'desert_atacama', [11, 14.5], { curve: 55, tight: 0, hill: 20, half: 6, traffic: 0.25, police: 0.2, weather: { cloud: 0.05 } }),
  S('california', 'Pacific Coast Highway', 'EUA', 180, 'coast_california', [14.5, 19], { curve: 55, tight: 9, hill: 26, half: 6.5, traffic: 0.5, police: 0.6, weather: { cloud: 0.4, fog: 0.15 } }),
  S('newyork', 'New York', 'EUA', 150, 'metro_ny', [19, 23], { curve: 25, tight: 0, hill: 3, half: 9, traffic: 1, police: 1, weather: { cloud: 1, rain: 1, fog: 0.45, storm: 1 } }),
  S('norway', 'Fiordes', 'Noruega', 180, 'fjord_norway', [23, 29], { curve: 50, tight: 11, hill: 22, half: 6, traffic: 0.2, police: 0.1, weather: { cloud: 0.15, aurora: 1 } }),
  S('alps', 'Alpes', 'Suíça', 180, 'alps_snow', [29, 33], { curve: 40, tight: 14, hill: 42, half: 6, traffic: 0.25, police: 0.2, weather: { cloud: 0.5, snow: 0.6, fog: 0.2 } }),
  S('paris', 'Paris', 'França', 140, 'paris', [33, 36], { curve: 30, tight: 3, hill: 4, half: 8.5, traffic: 0.85, police: 0.8, weather: { cloud: 0.8, rain: 0.5, fog: 0.3 } }),
  S('egypt', 'Gizé', 'Egito', 170, 'egypt', [36, 39], { curve: 65, tight: 0, hill: 14, half: 6, traffic: 0.35, police: 0.2, weather: { cloud: 0.05, fog: 0.1 } }),
  S('himalaya', 'Himalaia', 'Nepal', 170, 'himalaya', [39, 42], { curve: 40, tight: 16, hill: 45, half: 5.5, traffic: 0.3, police: 0.1, weather: { cloud: 0.55, fog: 0.3 } }),
  S('japan', 'Monte Fuji e Tóquio', 'Japão', 190, 'japan', [42, 45], { curve: 45, tight: 7, hill: 18, half: 7, traffic: 0.7, police: 0.7, weather: { cloud: 0.3 } }),
  S('brasil', 'Volta para casa', 'Brasil', 150, 'brasil', [45, 47.5], { curve: 50, tight: 8, hill: 20, half: 6.5, traffic: 0.5, police: 0.9, weather: { cloud: 0.95, rain: 0.9, fog: 0.35, storm: 0.9 } }),
];
export const TOTAL_M = STAGES.reduce((a, s) => a + s.km, 0) * 1000;
