/**
 * story.ts: 19 adegan "Sebutir Jadi Seratus" (SCRIPT.md), 2520 frame @30 fps, 1080x1920.
 * File ini MURNI angka dan matematika (tanpa three.js) agar bisa diuji: `npx tsx scripts/check-story.ts`.
 *
 * Kontrak:
 *  - SHOTS[i].subjects = posisi aktor/benda per adegan (cast.ts menempatkan kartu di sini; `path` = [t, x, z]).
 *  - camAt(frame) / camForShot(i, frame) = pose kamera (pos, look, roll, fokus, DOF); world.ts memakainya.
 *  - XFADE: crossfade ke adegan 8, 10, 13. Adegan lama tetap dirender (camForShot dengan frame > b) selama `len` frame.
 *  - Semua kamera: FOV vertikal 40 derajat, jarak ke subjek terdekat >= 6 m, push-in <= 8% per adegan.
 */
import { H, HEIGHTS, LAY, P, S, type Place, type V3 } from "./layout";

export const W = 1080;
export const HEIGHT_PX = 1920;
export const FPS = 30;
export const TOTAL = 2520;
export const FOV = 40;

export type Cls = "M" | "F" | "W" | "I";
export type LightId = "day" | "golden";

/** Jarak kamera (m) di akhir adegan = paling dekat. Dari tabel kalibrasi SCRIPT.md. */
export const DIST: Record<Cls, number> = { M: 6, F: 7.5, W: 11, I: 16 };
export const MAX_PUSH = 0.08;
/** cInf (px @1080) per jenis shot: wide/isometrik tetap tajam. */
export const COC: Record<Cls, number> = { M: 11, F: 6, W: 0, I: 0 };

export type Subject = {
  who: string;
  p: V3; // posisi telapak kaki (atau titik bawah benda) di awal
  path?: [number, number, number][]; // [t 0..1, x, z] berurutan (y tetap)
  h: number; // tinggi terlihat (m)
  w: number; // setengah lebar (m)
  win?: [number, number]; // hanya wajib masuk bingkai pada t di jendela ini
  seated?: boolean;
};

export type Shot = {
  id: number;
  a: number;
  b: number;
  place: Place;
  light: LightId;
  cls: Cls;
  look: V3; // titik bidik awal (z = z subjek terdekat)
  lookTo?: V3; // titik bidik akhir (truck/pan mulus)
  push: number; // 0..0.08 dari jarak awal
  az: number; // derajat, 0 = kamera di +z, positif menuju +x
  el: number; // derajat di atas horizon
  roll: [number, number]; // derajat awal -> akhir
  subjects: Subject[];
  crowd: number; // jumlah figuran tambahan
  fg?: { prop: "jar" | "basket" | "crate" | "sack"; side: -1 | 1 };
  note: string;
};

/** Path relatif lokasi -> absolut (tambah origin x). */
const rel = (place: Place, path: [number, number, number][]): [number, number, number][] => path.map(([t, x, z]) => [t, x + LAY[place][0], z]);

const man = (who: string, p: V3, extra: Partial<Subject> = {}): Subject => ({ who, p, h: 1.95, w: 0.46, ...extra });

export const SHOTS: Shot[] = [
  {
    id: 1, a: 0, b: 120, place: "house", light: "day", cls: "F", look: H(0.45, 1.25, -0.9), push: 0.05, az: 0, el: 4, roll: [0, 1.5],
    subjects: [
      man("wife", H(0, 0, -0.9)),
      { who: "nbA", p: H(1.0, 1.0, -3.95), h: 0.9, w: 0.26 },
      { who: "nbB", p: H(1.55, 1.0, -3.95), h: 0.9, w: 0.26 },
    ],
    crowd: 0, fg: { prop: "jar", side: -1 }, note: "Istri telunjuk di bibir, mata melirik; tetangga mengintip dari jendela.",
  },
  {
    id: 2, a: 120, b: 210, place: "house", light: "day", cls: "F", look: H(-0.85, 1.1, -0.3), push: 0.05, az: 0, el: 4, roll: [1.5, 0.5],
    subjects: [man("husband", H(-1.5, 0, -0.3), { h: 1.65, seated: true }), man("wife", H(-0.2, 0, -1.7), { w: 0.55 })],
    crowd: 0, note: "Suami duduk di bangku mengusap dagu; istri menyapu di belakang.",
  },
  {
    id: 3, a: 210, b: 300, place: "house", light: "day", cls: "M", look: H(0.2, 1.25, -1.55), push: 0.06, az: 0, el: 3, roll: [0, -1.5],
    subjects: [
      man("husband", H(-0.3, 0, -1.55), { path: [[0, -0.3, -1.55], [1, 0.15, -1.7]] }),
      { who: "egg", p: H(0.6, HEIGHTS.table, -2.2), h: 0.22, w: 0.12 },
    ],
    crowd: 0, note: "Suami melihat telur di meja, menyeringai, mengambilnya.",
  },
  {
    id: 4, a: 300, b: 480, place: "house", light: "day", cls: "F", look: H(0.62, 1.2, -1.4), push: 0.06, az: 0, el: 4, roll: [-1.5, 0],
    subjects: [man("wife", H(-0.1, 0, -1.4), { path: [[0, -0.1, -1.4], [1, 0.15, -1.4]], w: 0.55 }), man("husband", H(1.3, 0, -2.55), { w: 0.55 })],
    crowd: 0, fg: { prop: "basket", side: 1 }, note: "Pagi. Suami menengok, melambai, menutup jendela. Istri bersumpah.",
  },
  {
    id: 5, a: 480, b: 630, place: "house", light: "day", cls: "M", look: H(0, 1.3, -1.3), push: 0.06, az: 0, el: 3, roll: [0, 1.5],
    subjects: [man("wife", H(-0.5, 0, -1.3)), man("husband", H(0.5, 0, -1.3))],
    crowd: 0, note: "Istri mengangguk. Suami merogoh baju, telur muncul perlahan.",
  },
  {
    id: 6, a: 630, b: 780, place: "house", light: "day", cls: "F", look: H(-0.1, 1.2, -1.3), push: 0.06, az: 0, el: 4, roll: [1.5, 0],
    subjects: [man("wife", H(-0.7, 0, -1.3)), man("husband", H(0.5, 0, -1.3), { w: 0.55 })],
    crowd: 0, note: "Suami menunjuk telur, jongkok menirukan ayam, menunjuk dirinya. Istri melongo.",
  },
  {
    id: 7, a: 780, b: 900, place: "house", light: "day", cls: "F", look: H(-1.1, 1.2, -1.4), push: 0.05, az: 0, el: 4, roll: [0, -1.5],
    subjects: [man("wife", H(-0.5, 0, -1.4)), man("husband", H(-1.1, 0, -2.0), { path: [[0, -1.1, -2.0], [1, -1.8, -2.6]] })],
    crowd: 0, fg: { prop: "sack", side: -1 }, note: "Suami ke pintu sambil mengedip ke penonton; istri gelisah, pipi menggembung.",
  },
  {
    id: 8, a: 900, b: 1050, place: "street", light: "day", cls: "W", look: S(0, 2.6, 0.4), push: 0.06, az: 0, el: 0, roll: [0, 0],
    subjects: [man("husband", S(0, 0, 0.4), { w: 0.55 })],
    crowd: 0, note: "Suami menunjuk langit; matahari terbenam, bulan lewat, matahari terbit (lihat skyState).",
  },
  {
    id: 9, a: 1050, b: 1260, place: "street", light: "day", cls: "I", look: S(4.4, 0.5, 0.2), lookTo: S(-0.6, 0.5, 0.2), push: 0.05, az: 0, el: 35, roll: [0, 0],
    subjects: [
      man("husband", S(6.0, 0, 0.4), { path: rel("street", [[0, 6.0, 0.4], [0.85, -0.8, 0.4], [1, -0.8, 0.4]]) }),
      man("nbA1", S(3.6, 0, -2.0), { win: [0, 0.4] }),
      man("nbA2", S(4.7, 0, -2.0), { win: [0, 0.4] }),
      man("nbB1", S(-0.1, 0, 1.9), { win: [0.6, 1] }),
      man("nbB2", S(-1.2, 0, 1.9), { win: [0.6, 1] }),
    ],
    crowd: 0, note: "Siang. Suami pulang; tetangga berpasangan berbisik, kepala mengikuti; ia berhenti bingung.",
  },
  {
    id: 10, a: 1260, b: 1440, place: "street", light: "golden", cls: "F", look: S(-7.9, 1.2, -2.7), push: 0.06, az: 0, el: 4, roll: [-1.5, 0],
    subjects: [man("wife", S(-8.4, 0, -4.6), { w: 0.55 }), man("nbA", S(-7.4, 0, -2.7), { w: 0.55 })],
    crowd: 0, fg: { prop: "crate", side: 1 }, note: "Kilas balik hangat: istri berbisik ke tetangga A di pagar, telunjuk di bibir.",
  },
  {
    id: 11, a: 1440, b: 1530, place: "street", light: "day", cls: "I", look: S(-6.0, 0.5, -2.0), lookTo: S(3.0, 0.5, -2.0), push: 0.05, az: 0, el: 35, roll: [0, 0],
    subjects: [
      man("nbA", S(-7.4, 0, -2.7), { path: rel("street", [[0, -7.4, -2.7], [0.15, -7.4, -2.7], [0.5, -1.6, -1.6]]), win: [0, 0.5] }),
      man("nbB", S(-1.6, 0, -1.6), { path: rel("street", [[0, -1.6, -1.6], [0.55, -1.6, -1.6], [0.9, 4.2, -1.8]]), win: [0.45, 1] }),
      man("nbC", S(4.2, 0, -1.8), { win: [0.8, 1] }),
    ],
    crowd: 0, note: "Berantai A ke B ke C: telunjuk di bibir, lalu berlari ke orang berikutnya.",
  },
  {
    id: 12, a: 1530, b: 1740, place: "street", light: "day", cls: "W", look: S(2.0, 2.78, -0.5), push: 0.06, az: 0, el: 0, roll: [0, 0],
    subjects: [
      { who: "crowd", p: S(2.0, 0, -0.5), h: 1.95, w: 1.35 },
      { who: "eggGrid", p: S(2.0, 2.9, -0.5), h: 3.0, w: 1.5 },
    ],
    crowd: 10, note: "Telur melayang di atas kerumunan: 1 (f1530), 10 (f1580), 50 (f1630), 100 (f1690, 10 x 10, lebar 3 m).",
  },
  {
    id: 13, a: 1740, b: 1830, place: "palace", light: "day", cls: "F", look: P(-0.4, 1.4, -14.4), push: 0.05, az: 0, el: 3, roll: [0, 1.5],
    subjects: [
      { who: "sultan", p: P(0, HEIGHTS.podium, -14.95), h: 1.75, w: 0.6, seated: true },
      { who: "guard1", p: P(-0.95, HEIGHTS.podium, -14.4), h: 1.95, w: 0.46 },
    ],
    crowd: 0, note: "Esok pagi. Pengawal berbisik ke telinga Sultan; alis Sultan terangkat.",
  },
  {
    id: 14, a: 1830, b: 1950, place: "palace", light: "day", cls: "W", look: P(0, 2.3, 6.3), push: 0.05, az: 0, el: 3, roll: [-1.5, 0],
    subjects: [
      man("husband", P(0, 0, 7.2), { path: rel("palace", [[0, 0, 7.2], [1, 0, 3.2]]), w: 0.5 }),
      man("guard1", P(-1.05, 0, 7.2), { path: rel("palace", [[0, -1.05, 7.2], [1, -1.05, 3.2]]) }),
      man("guard2", P(1.05, 0, 7.2), { path: rel("palace", [[0, 1.05, 7.2], [1, 1.05, 3.2]]) }),
    ],
    crowd: 0, note: "Dua pengawal mengiringi suami melewati gerbang istana.",
  },
  {
    id: 15, a: 1950, b: 2100, place: "palace", light: "day", cls: "I", look: P(0, 0.6, -11.7), push: 0.05, az: 0, el: 35, roll: [0, 0],
    subjects: [
      { who: "sultan", p: P(0, HEIGHTS.podium, -14.95), h: 1.75, w: 0.6, seated: true },
      man("husband", P(0, 0, -8.5)),
      { who: "crowd", p: P(0, 0, -9.7), h: 1.95, w: 2.0 },
    ],
    crowd: 10, note: "Halaman istana: Sultan di panggung, suami di tengah, warga setengah lingkaran.",
  },
  {
    id: 16, a: 2100, b: 2220, place: "palace", light: "day", cls: "F", look: P(0, 1.25, -8.5), push: 0.06, az: 0, el: 4, roll: [1.5, 0],
    subjects: [man("husband", P(-0.1, 0, -8.5), { w: 0.55 })],
    crowd: 0, fg: { prop: "basket", side: -1 }, note: "Suami menggeleng, menepuk perut, mengangkat satu telur. Sisipan latar: istri bersumpah.",
  },
  {
    id: 17, a: 2220, b: 2340, place: "palace", light: "day", cls: "W", look: P(0.4, 1.4, -9.0), push: 0.05, az: 0, el: 5, roll: [0, -1.5],
    subjects: [
      man("husband", P(-0.6, 0, -9.0)),
      { who: "sultan", p: P(0, HEIGHTS.podium, -14.95), h: 1.75, w: 0.6, seated: true },
      man("guard", P(1.7, HEIGHTS.podium, -13.4)),
    ],
    crowd: 8, note: "Satu telur di tangan suami; pengawal menumpahkan keranjang telur; Sultan melihat keduanya lalu tertawa.",
  },
  {
    id: 18, a: 2340, b: 2430, place: "palace", light: "golden", cls: "F", look: P(0.5, 1.25, -8.5), push: 0.06, az: 0, el: 4, roll: [0, 1.5],
    subjects: [man("husband", P(-0.1, 0, -8.5)), man("citizen", P(1.1, 0, -8.2), { w: 0.5 })],
    crowd: 6, fg: { prop: "jar", side: 1 }, note: "Telur lepas dan menggelinding; sudah dipungut orang lain.",
  },
  {
    id: 19, a: 2430, b: 2520, place: "palace", light: "golden", cls: "I", look: P(0, 0.6, -9.0), push: 0.05, az: 0, el: 35, roll: [0, 0],
    subjects: [
      { who: "heap", p: P(0, 0, -8.5), h: 0.8, w: 0.6 },
      { who: "crowd", p: P(0, 0, -8.5), h: 1.95, w: 2.0 },
      man("wife", P(1.6, 0, -7.2)),
    ],
    crowd: 10, note: "Telur berpindah tangan, tumpukan membesar. Istri melirik penonton, telunjuk di bibir (kembali ke adegan 1).",
  },
];

/** Crossfade: adegan baru mulai di `at`, adegan lama tetap dirender `len` frame setelahnya. */
export const XFADE = [
  { at: 900, len: 12 },
  { at: 1260, len: 12 },
  { at: 1740, len: 12 },
];

/** Hentakan kecil (flip-shake, meluruh 7 frame): amp dalam meter pada bidang layar. */
export const KICKS = [
  { f: 1690, amp: 0.05 }, // seratus telur muncul
  { f: 2300, amp: 0.06 }, // Sultan tertawa
  { f: 2352, amp: 0.05 }, // telur jatuh
];

/* ----------------------------- matematika ----------------------------- */
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smoother = (t: number) => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const len3 = (a: V3) => Math.hypot(...a);

export function shotIndex(frame: number): number {
  const f = Math.max(0, Math.min(TOTAL - 1, Math.floor(frame)));
  return SHOTS.findIndex((s) => f >= s.a && f < s.b);
}

export type CamPose = {
  pos: V3;
  look: V3;
  roll: number; // radian
  fov: number;
  focus: number; // jarak fokus (m) = ke titik bidik
  cInf: number; // lens blur @1080 (0 = mati)
  range: number;
};

/** Posisi subjek pada t (0..1). */
export function subjectAt(s: Subject, t: number): V3 {
  if (!s.path) return s.p;
  const k = s.path;
  if (t <= k[0][0]) return [k[0][1], s.p[1], k[0][2]];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const u = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
      return [lerp(k[i - 1][1], k[i][1], u), s.p[1], lerp(k[i - 1][2], k[i][2], u)];
    }
  }
  const e = k[k.length - 1];
  return [e[1], s.p[1], e[2]];
}

/** Pose kamera untuk adegan i pada frame f. f boleh di luar [a, b) (crossfade): push terus linear, truck tertahan. */
export function camForShot(i: number, f: number, shake = true): CamPose {
  const s = SHOTS[i];
  const t = (f - s.a) / (s.b - s.a);
  const te = smoother(t);
  const look = s.lookTo ? lerp3(s.look, s.lookTo, te) : s.look;
  const dEnd = DIST[s.cls];
  const dist = (dEnd / (1 - s.push)) * (1 - s.push * Math.max(0, t)); // linear: setiap tahanan tetap merayap
  const az = (s.az * Math.PI) / 180;
  const el = (s.el * Math.PI) / 180;
  const dir: V3 = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  let pos: V3 = [look[0] + dir[0] * dist, look[1] + dir[1] * dist, look[2] + dir[2] * dist];
  let lk: V3 = look;

  if (shake) {
    for (const k of KICKS) {
      const n = Math.floor(f) - k.f;
      if (n >= 0 && n < 7) {
        const a = k.amp * (1 - n / 7) * (n % 2 ? -1 : 1);
        pos = [pos[0], pos[1] + a, pos[2]];
        lk = [lk[0], lk[1] + a, lk[2]];
      }
    }
  }
  const roll = (lerp(s.roll[0], s.roll[1], clamp01(t)) * Math.PI) / 180;
  return { pos, look: lk, roll, fov: FOV, focus: len3(sub(look, pos)), cInf: COC[s.cls], range: 0.8 };
}

export const camAt = (frame: number): CamPose => camForShot(shotIndex(frame), frame);

/** Crossfade aktif pada frame ini? mix = bobot adegan LAMA (1 -> 0). */
export function xfadeAt(frame: number): { prev: number; mix: number } | null {
  for (const x of XFADE) {
    if (frame >= x.at && frame < x.at + x.len) {
      const cur = shotIndex(frame);
      return { prev: cur - 1, mix: 1 - (frame - x.at) / x.len };
    }
  }
  return null;
}

/** Titik yang harus terlihat (untuk penyingkir penghalang di build.ts): kaki+dada+kepala tiap subjek aktif. */
export function targetsAt(frame: number): V3[] {
  const i = shotIndex(frame);
  const s = SHOTS[i];
  const t = clamp01((frame - s.a) / (s.b - s.a));
  const out: V3[] = [];
  for (const sub of s.subjects) {
    if (sub.win && (t < sub.win[0] || t > sub.win[1])) continue;
    const p = subjectAt(sub, t);
    out.push([p[0], p[1] + 0.2, p[2]], [p[0], p[1] + sub.h * 0.9, p[2]]);
  }
  return out;
}

/** DOF per frame: fokus terkunci pada karakter utama (titik bidik), lebar zona 0,8 m. */
export function dofAt(frame: number): { cInf: number; focus: number; range: number } {
  const c = camAt(frame);
  return { cInf: c.cInf, focus: c.focus, range: c.range };
}

export const lightAt = (frame: number): LightId => SHOTS[shotIndex(frame)].light;
export const placeAt = (frame: number): Place => SHOTS[shotIndex(frame)].place;

/**
 * Posisi properti latar depan (FOREGROUND): 4 m di depan kamera pada t = 0,5, di sudut bawah layar,
 * berdiri di lantai (y = 0). Selalu >= 2 m dari lensa dan dikenali (guci, keranjang, peti, karung).
 */
export function foregroundFor(i: number): { prop: string; pos: V3; ry: number } | null {
  const s = SHOTS[i];
  if (!s.fg) return null;
  const mid = camForShot(i, s.a + (s.b - s.a) / 2, false);
  const f = norm(sub(mid.look, mid.pos));
  const fh = norm([f[0], 0, f[2]]);
  const right = norm(cross(fh, [0, 1, 0]));
  const d = 4.0;
  const halfW = d * Math.tan((FOV / 2) * (Math.PI / 180)) * (9 / 16);
  const off = s.fg.side * halfW * 0.62;
  return {
    prop: s.fg.prop,
    pos: [mid.pos[0] + fh[0] * d + right[0] * off, 0, mid.pos[2] + fh[2] * d + right[2] * off],
    ry: s.fg.side * 0.6,
  };
}

/**
 * Langit adegan 8: matahari terbenam (f900-945), bulan lewat (f940-1005), matahari terbit (f995-1050).
 * az/el dalam derajat relatif arah pandang kamera (FOV vertikal 40, horizontal ~23); night 0..1 menggeser palet langit
 * (world.ts juga harus mencampur warna kabut = horizon).
 */
export function skyState(frame: number): {
  sun: { on: boolean; az: number; el: number };
  moon: { on: boolean; az: number; el: number };
  night: number;
} {
  const f = frame;
  const u = (a: number, b: number) => clamp01((f - a) / (b - a));
  const sunSet = u(900, 945);
  const sunRise = u(995, 1050);
  const moon = u(940, 1005);
  const sunEl = f < 970 ? lerp(15, -9, smoother(sunSet)) : lerp(-9, 15, smoother(sunRise));
  const night = f < 970 ? smoother(sunSet) * 0.9 : (1 - smoother(sunRise)) * 0.9;
  return {
    sun: { on: f >= 900 && f < 1050 && sunEl > -8, az: f < 970 ? -4 : 4, el: sunEl },
    moon: { on: f >= 940 && f < 1005, az: lerp(-8, 8, moon), el: 4 + Math.sin(moon * Math.PI) * 10 },
    night,
  };
}

export const CROWD_AT = (frame: number): number => SHOTS[shotIndex(frame)].crowd;
