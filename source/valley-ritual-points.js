import { seat } from "./terrain.js";

export const skyLanternPoint = { x: seat.x + 4.6, z: seat.z - .6, radius: 4.2 };

export const mushroomPoints = [
  { id: "m1", x: -24, z: 24.7 },
  { id: "m2", x: -9, z: 21 },
  { id: "m3", x: -43.5, z: 10 },
  { id: "m4", x: -40, z: -12 },
  { id: "m5", x: -28.4, z: -29.1 },
];
export const mushroomIds = mushroomPoints.map(point => point.id);
