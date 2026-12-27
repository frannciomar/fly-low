// Every vehicle, each buildable at three levels of detail; the paint list must be read after building.
import { car, SEDAN, HATCH, SUV, PICKUP, COUPE, ESTATE, taxi, police, van, paints } from './cars.js';
import { tractor, trailer, container, tanker, boxtruck, bus } from './heavy.js';
import { moto, policeMoto, fallenBike, officer } from './moto.js';
import { heliPolice, heliNews } from './heli.js';
import { commonPaints } from './common.js';
export const builders = { sedan: (l) => car(SEDAN, l), hatch: (l) => car(HATCH, l), suv: (l) => car(SUV, l), pickup: (l) => car(PICKUP, l), coupe: (l) => car(COUPE, l), estate: (l) => car(ESTATE, l), van, tractor, trailer, container, tanker, boxtruck, bus, taxi, police, moto, policeMoto, heliPolice, heliNews };
// single-level extras drawn only after a police motorcycle has crashed
export const extras = { bike: fallenBike, officer };
export const allPaints = () => [...paints, ...commonPaints];
