/**
 * Tata letak dunia: HANYA angka (tanpa three.js), supaya story.ts bisa diuji murni di Node
 * (scripts/check-story.ts) dan dibaca bersama oleh build.ts, story.ts, cast.ts, world.ts.
 * Satuan meter, y ke atas. Kamera berada di sisi +z dan menghadap -z.
 */
import { ADULT_PX, SEAT_Y, SOLE_Y } from "./toon";

export type V3 = [number, number, number];
export type Place = "house" | "street" | "palace";

/** Origin tiap lokasi (dipisah 150 m agar tidak saling terlihat). */
export const LAY: Record<Place, V3> = {
  house: [0, 0, 0],
  street: [150, 0, 0],
  palace: [300, 0, 0],
};

/** Tinggi dudukan yang cocok dengan pose duduk: pinggul di SEAT_Y => dudukan SEAT_H di atas telapak. */
export const SEAT_H = (SOLE_Y - SEAT_Y) / (ADULT_PX / 1.7);

/** Ketinggian permukaan tumpu. Titik tumpu kartu (telapak kaki / pinggul) harus persis di nilai ini. */
export const HEIGHTS = {
  floor: 0,
  seat: SEAT_H, // bangku: pinggul pose "duduk" tepat di sini
  table: 0.78, // permukaan meja: titik bawah telur = tinggi ini
  podium: 0.35,
  throneSeat: 0.35 + SEAT_H, // bantal singgasana
  fence: 0.95,
};

export const at = (p: Place, x: number, y: number, z: number): V3 => [LAY[p][0] + x, y, z];
export const H = (x: number, y: number, z: number): V3 => at("house", x, y, z);
export const S = (x: number, y: number, z: number): V3 => at("street", x, y, z);
export const P = (x: number, y: number, z: number): V3 => at("palace", x, y, z);

/** Titik tetap benda (bangku, meja, telur, singgasana). Posisi aktor ada di SHOTS[i].subjects (story.ts). */
export const STAGE = {
  bench: H(-1.5, 0, -0.3), // pusat bangku; kartu duduk berdiri di sini
  table: H(0.9, HEIGHTS.table, -2.2),
  egg: H(0.6, HEIGHTS.table, -2.2),
  window: H(1.25, 1.0, -3.0),
  door: H(-1.9, 0, -3.0),
  gate: P(0, 0, 3.0),
  throne: P(0, HEIGHTS.podium, -15.2),
  sultanSeat: P(0, HEIGHTS.podium, -14.95), // kartu duduk: pinggul = bantal singgasana
  hallCenter: P(0, 0, -8.5),
  hallRadius: 2.0,
  eggGrid: S(2.0, 2.9, -0.5), // dasar kiri-bawah area 10 x 10 telur (lebar 3 m, jarak 0,3 m)
};
