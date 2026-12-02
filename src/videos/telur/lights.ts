import { Vector3 } from "three";

/**
 * Preset cahaya. Matahari dihitung RELATIF kamera dan dibekukan per adegan (lihat applyLight di shade.ts):
 *   az = 0   -> matahari lurus di depan kamera (kontra-cahaya)
 *   az = 90  -> matahari dari samping
 * Semua pengali (lit/shade/lift) bernilai linear.
 */
export type LightId = "day" | "golden";
export type V3 = [number, number, number];

export type LightPreset = {
  az: number; // derajat relatif arah pandang kamera
  el: number; // derajat di atas horizon
  lit: V3; // pengali albedo di sisi terang
  shade: V3; // pengali albedo di sisi bayangan
  lift: V3; // tambahan dingin HANYA di bayangan
  skyTop: string;
  skyHorizon: string; // = warna kabut
  fogNear: number;
  fogFar: number;
  hazeColor: string; // kabut biru jauh (hanya siang)
  hazeStart: number;
  hazeAmount: number;
  uSat: number;
  sunDisc: string | null; // cakram matahari terlihat (HDR, memicu bloom)
  sunDiscPower: number;
  cardLit: number; // 0..1: seberapa terang kartu karakter
  cardRim: number; // kekuatan rim cahaya sisi dalam
  rimColor: V3;
};

export const LIGHTS: Record<LightId, LightPreset> = {
  day: {
    az: 75,
    el: 48,
    lit: [1.58, 1.5, 1.33],
    shade: [0.3, 0.29, 0.36],
    lift: [0.05, 0.06, 0.11],
    skyTop: "#3e7fd2",
    skyHorizon: "#b8d0ec",
    fogNear: 25,
    fogFar: 300,
    hazeColor: "#a9c4ea",
    hazeStart: 60,
    hazeAmount: 0.15,
    uSat: 1.08,
    sunDisc: null,
    sunDiscPower: 1,
    cardLit: 0.92,
    cardRim: 0,
    rimColor: [1, 0.9, 0.7],
  },
  golden: {
    az: 6,
    el: 7,
    lit: [1.5, 1.05, 0.63], // #FFB36B x 1.5
    shade: [0.075, 0.08, 0.38], // fasad krem -> sekitar #444380 (ungu kebiruan, bukan cokelat)
    lift: [0.02, 0.015, 0.05],
    skyTop: "#8a6f8a",
    skyHorizon: "#ffc47c",
    fogNear: 50,
    fogFar: 360,
    hazeColor: "#ffc47c",
    hazeStart: 50,
    hazeAmount: 0,
    uSat: 1.1,
    sunDisc: "#ffcf9e",
    sunDiscPower: 3.2,
    cardLit: 0.3,
    cardRim: 1,
    rimColor: [1, 0.78, 0.5],
  },
};

/** Palet langit/awan/benda langit per cahaya. */
export const LOOK: Record<LightId, { top: string; horizon: string; cloud: string; sun: string; moon: string }> = {
  day: { top: LIGHTS.day.skyTop, horizon: LIGHTS.day.skyHorizon, cloud: "#ffffff", sun: "#fff3c8", moon: "#f4f1e6" },
  golden: { top: LIGHTS.golden.skyTop, horizon: LIGHTS.golden.skyHorizon, cloud: "#ffd9b0", sun: "#ffcf9e", moon: "#f4e6d2" },
};

/**
 * Arah ke matahari (vektor satuan, dari permukaan menuju matahari), relatif arah pandang kamera.
 * Yaw 0 = kamera menghadap +z; sudut bertambah dari +z menuju +x.
 */
export function sunDirection(id: LightId, camPos: Vector3, camLook: Vector3, out = new Vector3()): Vector3 {
  const P = LIGHTS[id];
  const yaw = Math.atan2(camLook.x - camPos.x, camLook.z - camPos.z);
  const A = yaw + (P.az * Math.PI) / 180;
  const e = (P.el * Math.PI) / 180;
  return out.set(Math.cos(e) * Math.sin(A), Math.sin(e), Math.cos(e) * Math.cos(A)).normalize();
}
