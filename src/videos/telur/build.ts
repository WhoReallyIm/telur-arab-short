import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Ray,
  Shape,
  Path,
  SphereGeometry,
  Vector2,
  Vector3,
  Euler,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeToon, makeUnlit, untone } from "./shade";

import { HEIGHTS, LAY, type Place } from "./layout";
export { HEIGHTS, LAY, STAGE } from "./layout";
export type { Place } from "./layout";

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const H0 = { x: LAY.house[0] };
const S0 = { x: LAY.street[0] };
const P0 = { x: LAY.palace[0] };

/* ------------------------------------------------------------------ *
 *  Alat bantu geometri                                                *
 * ------------------------------------------------------------------ */
const PAL = {
  sand: "#dcc08f",
  dune: "#e6cb99",
  stone: "#dbbd8e",
  stoneDk: "#c29b69",
  plaster: "#e4cfa4",
  cream: "#efe2c0",
  terracotta: "#b9603f",
  turq: "#2f8f93",
  blue: "#2b4a8a",
  gold: "#e2b23a",
  wood: "#6b4528",
  woodLt: "#8f6038",
  maroon: "#7c2236",
  dark: "#2a2030",
  palm: "#4f7a3a",
  palmDk: "#3d6130",
  trunk: "#7a5a3c",
  trunkDk: "#65492f",
  rug: "#a8352f",
  road: "#cdb083",
  tileA: "#e2c89b",
  tileB: "#d6b988",
  wicker: "#b88a4a",
  date: "#8a4a22",
};

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const Y_AXIS = new Vector3(0, 1, 0);

function T(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0): Matrix4 {
  const q = new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ"));
  return new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(sx, sy, sz));
}

/** Penampung geometri satu mesh: semua bagian digabung, warna lewat atribut `color` (albedo linear). */
class Acc {
  private parts: BufferGeometry[] = [];

  add(g: BufferGeometry, color: string, m?: Matrix4): this {
    const geo = g.index ? g.toNonIndexed() : g.clone();
    if (m) geo.applyMatrix4(m);
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const n = geo.getAttribute("position").count;
    const c = untone(color);
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new Float32BufferAttribute(arr, 3));
    this.parts.push(geo);
    return this;
  }

  /** Kotak: pusat x,z, dasar y0. */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, color: string, ry = 0): this {
    return this.add(new BoxGeometry(w, h, d).translate(0, h / 2, 0), color, T(cx, y0, cz, ry));
  }

  cyl(cx: number, y0: number, cz: number, rBot: number, rTop: number, h: number, color: string, seg = 14): this {
    return this.add(new CylinderGeometry(rTop, rBot, h, seg).translate(0, h / 2, 0), color, T(cx, y0, cz));
  }

  ball(cx: number, cy: number, cz: number, r: number, color: string, sy = 1, seg = 14): this {
    return this.add(new SphereGeometry(r, seg, Math.max(6, seg - 4)), color, T(cx, cy, cz, 0, 1, sy, 1));
  }

  cone(cx: number, y0: number, cz: number, r: number, h: number, color: string, seg = 12): this {
    return this.add(new CylinderGeometry(0, r, h, seg).translate(0, h / 2, 0), color, T(cx, y0, cz));
  }

  /** Setengah bola (kubah). */
  dome(cx: number, y0: number, cz: number, r: number, color: string, sy = 1, seg = 20): this {
    return this.add(new SphereGeometry(r, seg, 10, 0, Math.PI * 2, 0, Math.PI / 2), color, T(cx, y0, cz, 0, 1, sy, 1));
  }

  /** Kubah bawang (profil lathe). */
  onion(cx: number, y0: number, cz: number, r: number, h: number, color: string): this {
    const prof: [number, number][] = [[0.001, 0], [0.7, 0], [1.0, 0.16], [0.97, 0.34], [0.62, 0.58], [0.26, 0.8], [0.07, 0.95], [0.001, 1]];
    const pts = prof.map(([x, y]) => new Vector2(x * r, y * h));
    return this.add(new LatheGeometry(pts, 16), color, T(cx, y0, cz));
  }

  /** Silinder dari titik a ke b (batang pohon, rantai, tiang miring). */
  seg(a: Vector3, b: Vector3, r0: number, r1: number, color: string, radial = 8): this {
    const dir = new Vector3().subVectors(b, a);
    const len = dir.length();
    const q = new Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());
    const m = new Matrix4().compose(a, q, new Vector3(1, 1, 1));
    return this.add(new CylinderGeometry(r1, r0, len, radial).translate(0, len / 2, 0), color, m);
  }

  /** Dinding dari Shape (bidang XY) yang diekstrusi; muka depan (+z) di zFront. */
  wall(shape: Shape, depth: number, cx: number, y0: number, zFront: number, color: string, ry = 0): this {
    const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -depth);
    return this.add(g, color, T(cx, y0, zFront, ry));
  }

  /** Panel datar dari Shape (jendela gelap, relung) sedikit di depan permukaan. */
  panel(shape: Shape, cx: number, y0: number, cz: number, color: string, ry = 0, thick = 0.04): this {
    const g = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 });
    return this.add(g, color, T(cx, y0, cz, ry));
  }

  mesh(): Mesh {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error("Acc kosong");
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return new Mesh(merged, getToon());
  }
}

let toonMat: ReturnType<typeof makeToon> | null = null;
function getToon() {
  toonMat ??= makeToon({ vertexColors: true });
  return toonMat;
}

/** Sisipkan jalur lengkung (setengah lingkaran) dari kiri ke kanan lewat atas. */
function archTop(p: Path | Shape, cx: number, springY: number, r: number): void {
  p.absarc(cx, springY, r, Math.PI, 0, true);
}

/** Bentuk dinding w x h; pintu melengkung dipotong dari bawah; jendela melengkung berupa lubang. */
function wallShape(w: number, h: number, door?: { x: number; w: number; h: number }, windows: { x: number; y: number; w: number; h: number }[] = []): Shape {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  if (door) {
    const sy = door.h - door.w / 2;
    s.lineTo(door.x - door.w / 2, 0);
    s.lineTo(door.x - door.w / 2, sy);
    archTop(s, door.x, sy, door.w / 2);
    s.lineTo(door.x + door.w / 2, 0);
  }
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.lineTo(-w / 2, 0);
  windows.forEach((o) => {
    const hole = new Path();
    const sy = o.y + o.h - o.w / 2;
    hole.moveTo(o.x - o.w / 2, o.y);
    hole.lineTo(o.x + o.w / 2, o.y);
    hole.lineTo(o.x + o.w / 2, sy);
    hole.absarc(o.x, sy, o.w / 2, 0, Math.PI, false);
    hole.lineTo(o.x - o.w / 2, o.y);
    s.holes.push(hole);
  });
  return s;
}

/** Bentuk datar panel melengkung (daun pintu, relung, jendela gelap). */
function archPanelShape(w: number, h: number): Shape {
  const s = new Shape();
  const sy = h - w / 2;
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, sy);
  s.absarc(0, sy, w / 2, 0, Math.PI, false);
  s.lineTo(-w / 2, 0);
  return s;
}

function merlons(acc: Acc, x0: number, x1: number, y: number, z: number, color: string, step = 0.9): void {
  for (let x = x0; x <= x1; x += step) acc.box(x, y, z, 0.45, 0.5, 0.45, color);
}

/* ------------------------------------------------------------------ *
 *  Pohon kurma, tanaman, perabot                                      *
 * ------------------------------------------------------------------ */
function frondGeo(len: number, width: number, droop: number): BufferGeometry {
  const n = 6;
  const rings: [Vector3, Vector3, Vector3][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = t * len;
    const y = (0.45 * t - droop * t * t) * len;
    const w = width * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)) * (1 - 0.45 * t);
    rings.push([new Vector3(x, y - w * 0.28, -w), new Vector3(x, y + w * 0.12, 0), new Vector3(x, y - w * 0.28, w)]);
  }
  const pos: number[] = [];
  const tri = (a: Vector3, b: Vector3, c: Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < n; i++) {
    const [l0, c0, r0] = rings[i];
    const [l1, c1, r1] = rings[i + 1];
    tri(l0, c0, l1);
    tri(c0, c1, l1);
    tri(c0, r0, c1);
    tri(r0, r1, c1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function palm(acc: Acc, x: number, z: number, h: number, seed: number): void {
  const r = rng(seed);
  const ang = r() * Math.PI * 2;
  const lean = 0.1 + r() * 0.08;
  const segs = 7;
  let p = new Vector3(x, 0, z);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const step = (h / segs) * lean * (1 + t0);
    const q = new Vector3(p.x + Math.cos(ang) * step, p.y + h / segs, p.z + Math.sin(ang) * step);
    acc.seg(p, q, 0.27 - 0.11 * t0, 0.27 - 0.11 * t1, i % 2 ? PAL.trunk : PAL.trunkDk, 8);
    p = q;
  }
  // tandan kurma
  for (let k = 0; k < 4; k++) acc.ball(p.x + Math.cos(k * 1.6) * 0.3, p.y - 0.3 - (k % 2) * 0.1, p.z + Math.sin(k * 1.6) * 0.3, 0.13, PAL.date, 1.3, 8);
  const fronds = 9;
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * Math.PI * 2 + r() * 0.3;
    const len = 2.2 + r() * 0.7;
    const droop = 0.55 + r() * 0.3 + (k % 2) * 0.2;
    const g = frondGeo(len, 0.55, droop);
    acc.add(g, k % 3 === 0 ? PAL.palmDk : PAL.palm, T(p.x, p.y, p.z, a, 1, 1, 1, 0, 0.12 + (k % 3) * 0.1));
  }
  acc.ball(p.x, p.y + 0.12, p.z, 0.22, PAL.palmDk, 0.9, 8);
}

function palmMesh(x: number, z: number, h: number, seed: number): Mesh {
  const a = new Acc();
  palm(a, x, z, h, seed);
  return a.mesh();
}

function jar(acc: Acc, x: number, y0: number, z: number, s: number, color = PAL.terracotta, band = PAL.turq): void {
  const prof: [number, number][] = [[0.001, 0], [0.22, 0], [0.34, 0.12], [0.42, 0.38], [0.4, 0.62], [0.27, 0.8], [0.2, 0.9], [0.25, 0.98], [0.2, 1.0], [0.001, 0.95]];
  const pts = prof.map(([px, py]) => new Vector2(px * s, py * s));
  acc.add(new LatheGeometry(pts, 14), color, T(x, y0, z));
  acc.cyl(x, y0 + 0.62 * s, z, 0.405 * s, 0.395 * s, 0.07 * s, band, 14);
}

function bench(acc: Acc, cx: number, cz: number, len: number, depth: number): void {
  acc.box(cx, HEIGHTS.seat - 0.07, cz, len, 0.07, depth, PAL.woodLt);
  acc.box(cx - len / 2 + 0.12, 0, cz, 0.1, HEIGHTS.seat - 0.07, depth * 0.85, PAL.wood);
  acc.box(cx + len / 2 - 0.12, 0, cz, 0.1, HEIGHTS.seat - 0.07, depth * 0.85, PAL.wood);
  acc.box(cx, HEIGHTS.seat - 0.2, cz, len - 0.3, 0.06, 0.06, PAL.wood);
}

function table(acc: Acc, cx: number, cz: number, w: number, d: number): void {
  const top = HEIGHTS.table;
  acc.box(cx, top - 0.06, cz, w, 0.06, d, PAL.woodLt);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => acc.box(cx + sx * (w / 2 - 0.1), 0, cz + sz * (d / 2 - 0.1), 0.09, top - 0.06, 0.09, PAL.wood));
  acc.box(cx, top - 0.055, cz, 0.35, 0.012, d + 0.02, PAL.turq); // taplak jalur
}

/* ------------------------------------------------------------------ *
 *  Lokasi 1: rumah (dinding depan terbuka)                            *
 * ------------------------------------------------------------------ */
function buildHouse(g: Group, lamps: Mesh[]): { L: Group; R: Group } {
  const ox = H0.x;
  const a = new Acc();
  // apron + lantai
  a.box(ox, -0.3, 1, 26, 0.3, 24, PAL.road); // permukaan atas y = 0
  a.box(ox, -0.296, -0.4, 6.8, 0.3, 5.2, "#c8a878"); // lantai ruang, y = +0.004
  // dinding belakang: pintu melengkung kiri, jendela melengkung kanan
  const back = wallShape(7.6, 4.4, { x: -1.9, w: 1.1, h: 2.3 }, [{ x: 1.25, y: 1.0, w: 1.0, h: 1.2 }]);
  a.wall(back, 0.4, ox, 0, -3.0, PAL.stone);
  // dinding samping
  a.box(ox - 3.6, 0, -0.5, 0.4, 4.4, 5.6, PAL.stone);
  a.box(ox + 3.6, 0, -0.5, 0.4, 4.4, 5.6, PAL.stone);
  // dado ubin toska + pita emas + kornis
  a.box(ox, 0, -2.96, 6.8, 0.9, 0.05, PAL.turq);
  a.box(ox, 0.9, -2.955, 6.8, 0.07, 0.06, PAL.gold);
  a.box(ox, 3.55, -2.955, 6.8, 0.22, 0.06, PAL.terracotta);
  a.box(ox, 3.77, -2.955, 6.8, 0.06, 0.07, PAL.gold);
  a.box(ox - 3.4, 0, -0.5, 0.05, 0.9, 5.4, PAL.turq);
  a.box(ox + 3.4, 0, -0.5, 0.05, 0.9, 5.4, PAL.turq);
  a.box(ox, 4.4, -3.2, 8.0, 0.18, 0.7, PAL.cream); // topi dinding belakang
  a.box(ox - 3.6, 4.4, -0.5, 0.7, 0.18, 5.8, PAL.cream);
  a.box(ox + 3.6, 4.4, -0.5, 0.7, 0.18, 5.8, PAL.cream);
  // relung melengkung (dekoratif) antara pintu dan jendela
  a.panel(archPanelShape(1.1, 2.1), ox - 0.2, 0.15, -2.99, PAL.dark, 0, 0.03);
  a.panel(archPanelShape(1.3, 2.3), ox - 0.2, 0.05, -2.985, PAL.gold, 0, 0.012);
  a.box(ox - 0.2, 0.15, -2.9, 0.7, 0.05, 0.22, PAL.woodLt); // rak relung
  jar(a, ox - 0.35, 0.2, -2.9, 0.42, PAL.turq, PAL.gold);
  jar(a, ox - 0.02, 0.2, -2.9, 0.34, PAL.terracotta, PAL.cream);
  // balok langit-langit terbuka
  [-2.2, -0.2, 1.8].forEach((z) => a.box(ox, 3.85, z, 7.2, 0.26, 0.3, PAL.wood));
  // karpet
  a.box(ox - 0.2, 0.004, -1.0, 4.6, 0.014, 3.2, PAL.rug);
  a.box(ox - 0.2, 0.018, -1.0, 4.3, 0.006, 2.9, PAL.gold);
  a.box(ox - 0.2, 0.021, -1.0, 4.15, 0.006, 2.75, PAL.rug);
  a.box(ox - 0.2, 0.027, -1.0, 2.0, 0.006, 1.4, PAL.turq);
  a.box(ox - 0.2, 0.033, -1.0, 1.3, 0.006, 0.8, PAL.rug);
  // perabot
  bench(a, ox - 1.5, -0.3, 1.5, 0.5);
  table(a, ox + 0.9, -2.2, 1.3, 0.7);
  jar(a, ox + 2.8, 0, -2.5, 0.95);
  jar(a, ox - 3.0, 0, -2.6, 0.8, PAL.terracotta, PAL.gold);
  a.box(ox + 2.6, 0, -0.9, 0.7, 0.28, 0.7, PAL.maroon); // bantal duduk lantai
  a.box(ox + 2.6, 0.28, -0.9, 0.7, 0.05, 0.7, PAL.gold);
  // lampu gantung: rantai + badan
  a.seg(v(ox - 0.2, 3.75, -1.5), v(ox - 0.2, 3.0, -1.5), 0.012, 0.012, PAL.dark, 4);
  a.cyl(ox - 0.2, 2.62, -1.5, 0.12, 0.2, 0.3, PAL.gold, 8);
  const house = a.mesh();
  g.add(house);
  const flame = new Mesh(new SphereGeometry(0.1, 10, 8), makeUnlit("#ffb347", 3.2, false));
  flame.position.set(ox - 0.2, 2.78, -1.5);
  g.add(flame);
  lamps.push(flame);

  // daun jendela (mashrabiya sederhana) berengsel di tiang jendela; dibuka/ditutup world.ts via rotation.y
  const leaf = (dir: 1 | -1): Group => {
    const la = new Acc();
    la.box(dir * 0.25, 0, 0, 0.5, 1.2, 0.05, PAL.woodLt);
    [0.2, 0.4, 0.6, 0.8, 1.0].forEach((y) => la.box(dir * 0.25, y, 0.03, 0.46, 0.035, 0.03, PAL.wood));
    la.box(dir * 0.25, 0, 0.03, 0.035, 1.2, 0.03, PAL.wood);
    const m = la.mesh();
    const grp = new Group();
    grp.add(m);
    return grp;
  };
  const L = leaf(1);
  const R = leaf(-1);
  L.position.set(ox + 0.75, 1.0, -2.98);
  R.position.set(ox + 1.75, 1.0, -2.98);
  L.name = "shutterL";
  R.name = "shutterR";
  g.add(L, R);
  g.add(dunes(H0.x, -0.2, 1));
  [-9, 9].forEach((px, i) => g.add(palmMesh(ox + px, 1.5 - i * 2, 6.2 + i * 0.6, 11 + i)));
  return { L, R };
}

/* ------------------------------------------------------------------ *
 *  Bukit pasir                                                        *
 * ------------------------------------------------------------------ */
function dunes(cx: number, cz: number, seed: number): Mesh {
  const a = new Acc();
  const r = rng(seed * 977);
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + r() * 0.3;
    const dist = 85 + r() * 90;
    const rad = 16 + r() * 22;
    const hgt = 0.14 + r() * 0.12;
    a.add(new SphereGeometry(rad, 14, 8), r() > 0.5 ? PAL.dune : PAL.sand, T(cx + Math.cos(ang) * dist, -0.03, cz + Math.sin(ang) * dist, 0, 1, hgt * 3.2, 1));
  }
  return a.mesh();
}

/* ------------------------------------------------------------------ *
 *  Lokasi 2: jalan kampung                                            *
 * ------------------------------------------------------------------ */
type HouseOpt = { doorX: number; balcony?: boolean; windcatcher?: boolean; shutter: string };

function streetHouse(cx: number, zFront: number, w: number, h: number, color: string, o: HouseOpt): Mesh {
  const a = new Acc();
  const depth = 5.0;
  const doorW = 1.3;
  const doorH = 2.5;
  const wins: { x: number; y: number; w: number; h: number }[] = [
    { x: -w * 0.3, y: 3.3, w: 0.95, h: 1.4 },
    { x: w * 0.3, y: 3.3, w: 0.95, h: 1.4 },
  ];
  if (Math.abs(o.doorX + w * 0.34) > 1.5) wins.push({ x: -w * 0.34, y: 1.1, w: 0.6, h: 0.95 });
  if (Math.abs(o.doorX - w * 0.34) > 1.5) wins.push({ x: w * 0.34, y: 1.1, w: 0.6, h: 0.95 });
  const fac = wallShape(w, h, { x: o.doorX, w: doorW, h: doorH }, wins);
  a.wall(fac, 0.45, cx, 0, zFront, color);
  a.box(cx, 0, zFront - 0.45 - (depth - 0.45) / 2 + 0.05, w - 0.02, h, depth - 0.45, color); // badan di belakang fasad
  // jendela: kaca gelap menjorok + daun jendela berwarna
  wins.forEach((win) => {
    a.box(cx + win.x, win.y, zFront - 0.3, win.w - 0.04, win.h - win.w / 2, 0.06, PAL.dark);
    a.cyl(cx + win.x, win.y + win.h - win.w / 2, zFront - 0.3, win.w / 2 - 0.02, win.w / 2 - 0.02, 0.06, PAL.dark, 12);
    a.box(cx + win.x - win.w / 2 - 0.16, win.y, zFront + 0.03, 0.26, win.h - 0.15, 0.05, o.shutter);
    a.box(cx + win.x + win.w / 2 + 0.16, win.y, zFront + 0.03, 0.26, win.h - 0.15, 0.05, o.shutter);
    a.box(cx + win.x, win.y - 0.06, zFront + 0.08, win.w + 0.5, 0.07, 0.2, PAL.cream); // ambang
  });
  // pintu: daun kayu + paku emas
  a.panel(archPanelShape(doorW - 0.12, doorH - 0.06), cx + o.doorX, 0, zFront - 0.24, PAL.wood, 0, 0.1);
  [0.5, 1.0, 1.5].forEach((y) => a.ball(cx + o.doorX, y, zFront - 0.13, 0.05, PAL.gold, 1, 6));
  a.box(cx + o.doorX, 0, zFront + 0.2, doorW + 0.5, 0.12, 0.6, PAL.stoneDk); // anak tangga
  // plint, kornis, parapet
  a.box(cx, 0, zFront + 0.04, w + 0.1, 0.5, 0.1, PAL.stoneDk);
  a.box(cx, h - 0.4, zFront + 0.1, w + 0.3, 0.4, 0.35, PAL.cream);
  a.box(cx, h, zFront - 0.3, w + 0.1, 0.55, 0.3, color);
  a.box(cx, h + 0.55, zFront - 0.35, w + 0.2, 0.12, 0.45, PAL.cream);
  if (o.balcony) {
    const by = 3.1;
    a.box(cx, by, zFront + 0.5, 2.5, 0.12, 1.0, PAL.wood);
    a.box(cx, by + 1.5, zFront + 0.5, 2.7, 0.14, 1.1, PAL.wood);
    for (let i = 0; i <= 8; i++) a.box(cx - 1.15 + i * 0.2875, by + 0.12, zFront + 0.95, 0.04, 1.38, 0.04, PAL.woodLt);
    [0.45, 0.85, 1.2].forEach((y) => a.box(cx, by + y, zFront + 0.95, 2.4, 0.04, 0.04, PAL.woodLt));
    a.box(cx - 1.2, by + 0.12, zFront + 0.5, 0.05, 1.38, 0.95, PAL.woodLt);
    a.box(cx + 1.2, by + 0.12, zFront + 0.5, 0.05, 1.38, 0.95, PAL.woodLt);
  }
  if (o.windcatcher) {
    a.box(cx + w * 0.2, h + 0.1, zFront - 2.4, 1.3, 2.4, 1.3, color);
    a.box(cx + w * 0.2, h + 1.1, zFront - 1.74, 0.9, 1.0, 0.04, PAL.dark);
    a.box(cx + w * 0.2, h + 2.5, zFront - 2.4, 1.5, 0.16, 1.5, PAL.cream);
  }
  return a.mesh();
}

function fence(a: Acc, x0: number, x1: number, z: number): void {
  a.box((x0 + x1) / 2, 0, z, x1 - x0, 0.72, 0.28, PAL.stone);
  a.box((x0 + x1) / 2, 0.72, z, x1 - x0 + 0.1, 0.12, 0.38, PAL.cream);
  for (let x = x0; x <= x1 + 0.01; x += 1.5) a.box(x, 0, z, 0.36, HEIGHTS.fence, 0.36, PAL.stoneDk);
}

function awning(a: Acc, cx: number, cz: number): void {
  [[-1.5, -1], [1.5, -1], [-1.5, 1], [1.5, 1]].forEach(([sx, sz], i) => a.box(cx + sx, 0, cz + sz * 0.9, 0.12, i < 2 ? 2.7 : 2.2, 0.12, PAL.wood));
  for (let i = 0; i < 6; i++) {
    const x = cx - 1.5 + i * 0.5 + 0.25;
    a.add(new BoxGeometry(0.5, 0.05, 2.2).translate(0, 0, 0), i % 2 ? PAL.cream : PAL.terracotta, T(x, 2.45, cz, 0, 1, 1, 1, 0.2, 0));
  }
  a.box(cx, 0, cz - 0.1, 2.6, 0.85, 0.8, PAL.woodLt);
  for (let i = 0; i < 5; i++) a.ball(cx - 1 + i * 0.5, 0.95, cz - 0.1, 0.17, i % 2 ? PAL.terracotta : PAL.gold, 0.9, 8);
}

function well(a: Acc, cx: number, cz: number): void {
  a.cyl(cx, 0, cz, 0.85, 0.85, 0.85, PAL.stone, 12);
  a.cyl(cx, 0.85, cz, 0.9, 0.9, 0.1, PAL.cream, 12);
  a.box(cx - 0.85, 0, cz, 0.12, 2.1, 0.12, PAL.wood);
  a.box(cx + 0.85, 0, cz, 0.12, 2.1, 0.12, PAL.wood);
  a.box(cx, 2.05, cz, 2.0, 0.12, 0.14, PAL.wood);
  a.box(cx, 1.4, cz, 0.04, 0.65, 0.04, PAL.dark);
  a.cyl(cx, 1.15, cz, 0.15, 0.17, 0.25, PAL.woodLt, 8);
}

function buildStreet(g: Group, cullables: { mesh: Mesh; box: Box3 }[]): void {
  const ox = S0.x;
  const add = (m: Mesh, cull = false) => {
    g.add(m);
    if (cull) {
      m.geometry.computeBoundingBox();
      cullables.push({ mesh: m, box: (m.geometry.boundingBox as Box3).clone() });
    }
  };
  const base = new Acc();
  base.box(ox, -0.3, -3, 90, 0.28, 24, PAL.stone); // halaman/trotoar, y = -0.02
  base.box(ox, -0.3, 0, 90, 0.3, 6.2, PAL.road); // jalan, y = 0
  base.box(ox, 0, -3.2, 90, 0.08, 0.3, PAL.stoneDk); // tepi jalan sisi rumah
  fence(base, ox - 11, ox - 5, -3.6); // pagar halaman rumah suami
  const dress = new Acc();
  jar(dress, ox - 12.4, 0, -5.0, 0.9);
  jar(dress, ox + 6.6, 0, -4.9, 0.8, PAL.terracotta, PAL.gold);
  jar(dress, ox + 15, 0, -4.9, 1.0);
  dress.box(ox - 3.2, 0, -5.0, 0.7, 0.55, 0.5, PAL.wicker);
  dress.box(ox + 5.5, 0, -4.9, 0.8, 0.45, 0.6, PAL.woodLt);
  [-14.8, -2.9, 11.3].forEach((x, i) => dress.ball(ox + x, 0.3, -4.7, 0.3, i % 2 ? PAL.wicker : PAL.cream, 0.9, 8)); // karung
  well(dress, ox + 3.5, -4.4);
  add(base.mesh());
  add(dress.mesh());
  add(dunes(ox, 0, 2));

  // rumah sisi jauh (muka menghadap +z), tinggi 5,2-7,0 m
  const defs: [number, number, number, string, HouseOpt][] = [
    [-17, 6.2, 5.2, "#dcc298", { doorX: 0.4, shutter: PAL.blue }],
    [-8, 6.4, 6.6, "#e3caa0", { doorX: -0.5, balcony: true, shutter: PAL.turq }], // rumah suami
    [0, 6.0, 5.6, "#cfa87a", { doorX: 0.6, windcatcher: true, shutter: PAL.terracotta }],
    [8.5, 6.8, 7.0, "#e0c79c", { doorX: -0.3, balcony: true, shutter: PAL.blue }],
    [17, 6.2, 5.4, "#d5b184", { doorX: 0.5, shutter: PAL.turq }],
  ];
  defs.forEach(([x, w, h, c, o]) => add(streetHouse(ox + x, -5.5, w, h, c, o), true));
  // sisi dekat: kurma, kios pasar
  [[-13, 5.4, 6.4], [-5.6, 5.6, 5.8], [9.5, 5.5, 6.9], [15.5, 5.6, 6.1]].forEach(([x, z, h], i) => add(palmMesh(ox + x, z, h, 31 + i), true));
  const stall = new Acc();
  awning(stall, ox + 12.2, -4.0);
  add(stall.mesh(), true);
}

/* ------------------------------------------------------------------ *
 *  Lokasi 3: istana                                                   *
 * ------------------------------------------------------------------ */
function throne(a: Acc, cx: number, cz: number): void {
  const y0 = HEIGHTS.podium;
  const seatTop = HEIGHTS.throneSeat;
  a.box(cx, y0, cz, 1.4, seatTop - y0 - 0.08, 0.95, PAL.woodLt); // dudukan
  a.box(cx, seatTop - 0.08, cz + 0.02, 1.2, 0.08, 0.85, PAL.maroon); // bantal: permukaan = HEIGHTS.throneSeat
  a.box(cx - 0.72, y0, cz, 0.14, 0.9, 0.95, PAL.woodLt); // lengan
  a.box(cx + 0.72, y0, cz, 0.14, 0.9, 0.95, PAL.woodLt);
  a.box(cx - 0.72, y0 + 0.9, cz, 0.2, 0.06, 1.0, PAL.gold);
  a.box(cx + 0.72, y0 + 0.9, cz, 0.2, 0.06, 1.0, PAL.gold);
  const backShape = new Shape();
  backShape.moveTo(-0.85, 0);
  backShape.lineTo(0.85, 0);
  backShape.lineTo(0.85, 1.9);
  backShape.absarc(0, 1.9, 0.85, 0, Math.PI, false);
  backShape.lineTo(-0.85, 0);
  a.wall(backShape, 0.14, cx, y0 + 0.5, cz - 0.42, PAL.gold); // sandaran berpinggir emas
  const inner = new Shape();
  inner.moveTo(-0.7, 0);
  inner.lineTo(0.7, 0);
  inner.lineTo(0.7, 1.9);
  inner.absarc(0, 1.9, 0.7, 0, Math.PI, false);
  inner.lineTo(-0.7, 0);
  a.wall(inner, 0.04, cx, y0 + 0.55, cz - 0.27, PAL.maroon);
  a.ball(cx, y0 + 0.5 + 1.9 + 0.95, cz - 0.4, 0.12, PAL.gold, 1, 10);
  for (let i = -2; i <= 2; i++) a.ball(cx + i * 0.26, y0 + 1.55 + (i === 0 ? 0.1 : 0), cz - 0.25, 0.05, PAL.cream, 1, 6); // ukiran
}

function buildPalace(g: Group, cullables: { mesh: Mesh; box: Box3 }[], lamps: Mesh[]): void {
  const ox = P0.x;
  const add = (m: Mesh, cull = false) => {
    g.add(m);
    if (cull) {
      m.geometry.computeBoundingBox();
      cullables.push({ mesh: m, box: (m.geometry.boundingBox as Box3).clone() });
    }
  };
  // ---- lantai halaman, ubin papan catur 2 m, karpet menuju panggung
  const floor = new Acc();
  floor.box(ox, -0.3, -10.5, 28.6, 0.3, 27.4, PAL.stone); // y = 0
  for (let ix = 0; ix < 14; ix++) {
    for (let iz = 0; iz < 13; iz++) {
      const x = ox - 13 + ix * 2;
      const z = 2 - iz * 2 - 1;
      floor.box(x, 0.0, z, 1.96, 0.004, 1.96, (ix + iz) % 2 ? PAL.tileA : PAL.tileB);
    }
  }
  floor.box(ox, 0.004, -10.4, 2.8, 0.014, 25, PAL.rug); // karpet dari gerbang ke panggung (z = +2,1 .. -22,9)
  floor.box(ox, 0.018, -10.4, 2.5, 0.006, 24.6, PAL.gold);
  floor.box(ox, 0.021, -10.4, 2.3, 0.006, 24.4, PAL.rug);
  add(floor.mesh());
  // jalan masuk (slab tersendiri, y = 0)
  const approach = new Acc();
  approach.box(ox, -0.3, 22, 12, 0.3, 36, PAL.road);
  add(approach.mesh());

  // ---- dinding samping halaman + relung buta
  const walls = new Acc();
  [-14, 14].forEach((x) => {
    walls.box(ox + x, 0, -10.5, 0.8, 3.2, 27.4, PAL.stone);
    walls.box(ox + x, 3.2, -10.5, 1.0, 0.16, 27.6, PAL.cream);
    for (let z = 1.5; z > -23; z -= 0.9) walls.box(ox + x, 3.36, z, 0.5, 0.5, 0.45, PAL.stone);
    for (let z = -2; z > -23; z -= 4.2) {
      walls.panel(archPanelShape(1.4, 2.2), ox + x - Math.sign(x) * 0.41, 0.3, z, PAL.dark, (Math.sign(x) * -Math.PI) / 2, 0.03);
      walls.panel(archPanelShape(1.7, 2.45), ox + x - Math.sign(x) * 0.405, 0.2, z, PAL.turq, (Math.sign(x) * -Math.PI) / 2, 0.012);
    }
  });
  add(walls.mesh());

  // ---- gerbang: gatehouse + sayap + menara kecil
  const gate = new Acc();
  const gateShape = wallShape(8, 5.5, { x: 0, w: 3.0, h: 3.8 });
  gate.wall(gateShape, 2.0, ox, 0, 4.0, PAL.stone);
  gate.box(ox, 5.5, 3.0, 8.4, 0.2, 2.4, PAL.cream);
  merlons(gate, ox - 3.6, ox + 3.6, 5.7, 4.0, PAL.stone, 0.9);
  gate.box(ox - 5.6, 0, 3.0, 4.4, 3.2, 0.8, PAL.stone);
  gate.box(ox + 5.6, 0, 3.0, 4.4, 3.2, 0.8, PAL.stone);
  gate.box(ox - 9.9, 0, 3.0, 8.2, 3.2, 0.8, PAL.stone);
  gate.box(ox + 9.9, 0, 3.0, 8.2, 3.2, 0.8, PAL.stone);
  gate.box(ox, 3.8, 4.02, 3.3, 0.18, 0.2, PAL.gold); // pita di atas lengkung
  gate.panel(archPanelShape(3.5, 4.2), ox, 0, 4.03, PAL.turq, 0, 0.01);
  [-1, 1].forEach((s) => {
    gate.cyl(ox + s * 4.4, 0, 3.0, 1.0, 0.95, 6.6, PAL.stone, 14);
    gate.cyl(ox + s * 4.4, 6.6, 3.0, 1.2, 1.2, 0.25, PAL.cream, 14);
    gate.onion(ox + s * 4.4, 6.85, 3.0, 1.05, 1.9, PAL.turq);
    gate.ball(ox + s * 4.4, 8.9, 3.0, 0.1, PAL.gold, 1, 6);
  });
  add(gate.mesh(), true);
  [-1, 1].forEach((s) => {
    const l = new Mesh(new SphereGeometry(0.17, 10, 8), makeUnlit("#ffb347", 3.2, false));
    l.position.set(ox + s * 2.2, 3.1, 4.2);
    g.add(l);
    lamps.push(l);
  });

  // ---- bangunan istana di belakang halaman (z = -24 .. -36)
  const pal = new Acc();
  const front = wallShape(16, 8, { x: 0, w: 4.6, h: 6.4 }, [
    { x: -6, y: 1.8, w: 1.1, h: 1.9 },
    { x: -3.6, y: 1.8, w: 1.1, h: 1.9 },
    { x: 3.6, y: 1.8, w: 1.1, h: 1.9 },
    { x: 6, y: 1.8, w: 1.1, h: 1.9 },
    { x: -6, y: 4.9, w: 1.1, h: 1.9 },
    { x: -3.6, y: 4.9, w: 1.1, h: 1.9 },
    { x: 3.6, y: 4.9, w: 1.1, h: 1.9 },
    { x: 6, y: 4.9, w: 1.1, h: 1.9 },
  ]);
  pal.wall(front, 1.0, ox, 0, -24.0, PAL.stone);
  pal.box(ox, 0, -30.5, 16, 8, 11, PAL.stone); // badan
  const gl: [number, number][] = [[-6, 1.8], [-3.6, 1.8], [3.6, 1.8], [6, 1.8], [-6, 4.9], [-3.6, 4.9], [3.6, 4.9], [6, 4.9]];
  gl.forEach(([x, y]) => pal.box(ox + x, y, -24.7, 1.06, 1.45, 0.1, PAL.dark)); // kaca gelap di lubang
  pal.panel(archPanelShape(4.2, 6.0), ox, 0, -24.5, PAL.dark, 0, 0.1); // ceruk iwan
  pal.box(ox, 6.4, -23.95, 5.4, 0.22, 0.2, PAL.gold);
  pal.box(ox, 7.55, -23.9, 16.4, 0.45, 0.5, PAL.cream); // kornis
  merlons(pal, ox - 7.6, ox + 7.6, 8.0, -24.2, PAL.stone, 0.9);
  pal.cyl(ox, 8.0, -29, 4.3, 4.3, 2.4, PAL.cream, 24); // tambur kubah
  pal.dome(ox, 10.4, -29, 4.4, PAL.turq, 1.05, 28);
  pal.cyl(ox, 15.0, -29, 0.12, 0.12, 1.5, PAL.gold, 6);
  pal.ball(ox, 15.05, -29, 0.3, PAL.gold, 1, 8);
  [-1, 1].forEach((s) => {
    pal.box(ox + s * 11, 0, -26.5, 6, 5.6, 5, PAL.stone); // sayap
    merlons(pal, ox + s * 11 - 2.6, ox + s * 11 + 2.6, 5.6, -24.2, PAL.stone, 0.9);
    [-1, 1].forEach((k) => pal.box(ox + s * 11 + k * 1.2, 2.1, -23.95, 0.9, 1.4, 0.06, PAL.dark));
    pal.cyl(ox + s * 8.6, 0, -24.8, 1.5, 1.4, 11, PAL.stone, 16); // menara sudut
    pal.cyl(ox + s * 8.6, 9.2, -24.8, 1.75, 1.75, 0.3, PAL.cream, 16);
    pal.onion(ox + s * 8.6, 11, -24.8, 1.5, 2.6, PAL.gold);
  });
  add(pal.mesh(), true);

  // ---- panggung, singgasana, kanopi
  const dais = new Acc();
  dais.box(ox, 0, -14.0, 8.0, HEIGHTS.podium, 4.6, PAL.stoneDk); // atas = HEIGHTS.podium
  dais.box(ox, HEIGHTS.podium, -14.0, 8.1, 0.05, 4.7, PAL.gold);
  dais.box(ox, 0, -11.45, 4.2, 0.17, 0.5, PAL.stoneDk);
  dais.box(ox, 0, -11.75, 4.2, HEIGHTS.podium - 0.01, 0.4, PAL.stone);
  dais.box(ox, HEIGHTS.podium + 0.004, -13.2, 3.4, 0.012, 2.2, PAL.maroon); // karpet panggung
  throne(dais, ox, -15.2);
  [[-3.5, -16.0], [3.5, -16.0], [-3.5, -12.2], [3.5, -12.2]].forEach(([x, z]) => {
    dais.cyl(ox + x, HEIGHTS.podium, z, 0.26, 0.22, 5.4, PAL.cream, 12);
    dais.cyl(ox + x, HEIGHTS.podium, z, 0.34, 0.34, 0.3, PAL.gold, 12);
    dais.cyl(ox + x, HEIGHTS.podium + 5.15, z, 0.3, 0.34, 0.4, PAL.gold, 12);
  });
  dais.box(ox, 5.8, -14.1, 8.6, 0.3, 4.9, PAL.cream); // atap kanopi (tinggi: tidak menutup sultan dari kamera isometrik)
  dais.box(ox, 6.1, -14.1, 8.8, 0.1, 5.1, PAL.gold);
  dais.box(ox, 5.25, -11.6, 8.4, 0.55, 0.06, PAL.maroon); // kain rumbai depan
  for (let i = 0; i < 9; i++) dais.add(new CylinderGeometry(0.4, 0, 0.35, 4), i % 2 ? PAL.gold : PAL.maroon, T(ox - 3.8 + i * 0.95, 4.9, -11.62, 0, 1, 1, 0.12));
  add(dais.mesh());
  [[-3.5, -12.2], [3.5, -12.2]].forEach(([x, z]) => {
    const l = new Mesh(new SphereGeometry(0.13, 10, 8), makeUnlit("#ffb347", 3.2, false));
    l.position.set(ox + x * 0.82, 4.6, z + 0.1);
    g.add(l);
    lamps.push(l);
  });

  // ---- kurma di sisi dalam dinding
  [-11.5, 11.5].forEach((x, i) => [0.5, -5.5, -11.5, -17.5].forEach((z, j) => add(palmMesh(ox + x, z, 6.0 + ((i + j) % 3) * 0.5, 71 + i * 9 + j), true)));
  g.add(dunes(ox, -5, 3));
}

/* ------------------------------------------------------------------ *
 *  Properti latar depan (diletakkan kamera-relatif oleh world.ts)     *
 * ------------------------------------------------------------------ */
export type PropName = "jar" | "basket" | "crate" | "palm" | "pillar" | "sack";
const propCache = new Map<PropName, Mesh>();

/** Properti dikenali (bukan bola hijau terpotong): guci, keranjang kurma, peti, batang kurma, tiang, karung. */
export function makeProp(name: PropName): Mesh {
  let m = propCache.get(name);
  if (!m) {
    const a = new Acc();
    switch (name) {
      case "jar":
        jar(a, 0, 0, 0, 1.15);
        break;
      case "basket":
        a.cyl(0, 0, 0, 0.3, 0.4, 0.4, PAL.wicker, 12);
        a.cyl(0, 0.4, 0, 0.42, 0.42, 0.05, PAL.woodLt, 12);
        for (let i = 0; i < 9; i++) a.ball(Math.cos(i * 0.7) * 0.2, 0.5 + (i % 3) * 0.07, Math.sin(i * 0.7) * 0.2, 0.1, PAL.date, 1.25, 8);
        break;
      case "crate":
        a.box(0, 0, 0, 0.8, 0.6, 0.6, PAL.woodLt);
        [0.1, 0.3, 0.5].forEach((y) => a.box(0, y, 0.31, 0.82, 0.05, 0.03, PAL.wood));
        a.box(0, 0.6, 0, 0.84, 0.05, 0.64, PAL.wood);
        break;
      case "palm":
        palm(a, 0, 0, 3.4, 5);
        break;
      case "pillar":
        a.cyl(0, 0, 0, 0.3, 0.26, 3.2, PAL.cream, 14);
        a.cyl(0, 0, 0, 0.4, 0.4, 0.25, PAL.gold, 14);
        a.cyl(0, 2.85, 0, 0.3, 0.38, 0.35, PAL.gold, 14);
        a.cyl(0, 1.2, 0, 0.31, 0.31, 0.1, PAL.turq, 14);
        break;
      case "sack":
        a.ball(0, 0.35, 0, 0.36, PAL.cream, 1.1, 10);
        a.cyl(0, 0.62, 0, 0.1, 0.06, 0.16, PAL.stoneDk, 8);
        break;
    }
    m = a.mesh();
    propCache.set(name, m);
  }
  return m.clone();
}

/* ------------------------------------------------------------------ *
 *  Dunia utuh                                                         *
 * ------------------------------------------------------------------ */
export type World = {
  root: Group;
  places: Record<Place, Group>;
  cullables: { mesh: Mesh; box: Box3 }[];
  shutters: { L: Group; R: Group };
  lamps: Mesh[];
};

export function buildWorld(): World {
  const root = new Group();
  const places: Record<Place, Group> = { house: new Group(), street: new Group(), palace: new Group() };
  const cullables: { mesh: Mesh; box: Box3 }[] = [];
  const lamps: Mesh[] = [];

  // tanah luas, sedikit di bawah semua permukaan pijakan (y = 0) agar tidak z-fighting
  const ground = new Acc();
  ground.add(new PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), PAL.sand, T(0, -0.03, 0));
  root.add(ground.mesh());

  const shutters = buildHouse(places.house, lamps);
  buildStreet(places.street, cullables);
  buildPalace(places.palace, cullables, lamps);
  root.add(places.house, places.street, places.palace);
  return { root, places, cullables, shutters, lamps };
}

/** Buka/tutup daun jendela rumah: 0 = tertutup rata, 1 = terbuka ke dalam ruangan. */
export function setShutters(w: World, open01: number): void {
  const a = (105 * Math.PI) / 180;
  const k = Math.max(0, Math.min(1, open01));
  w.shutters.L.rotation.y = -a * k;
  w.shutters.R.rotation.y = a * k;
}

/**
 * Penyingkir penghalang garis pandang: sembunyikan struktur yang memotong sinar kamera -> target
 * (atau yang melingkupi kamera). Struktur yang melingkupi target tidak disembunyikan.
 * Panggil tiap frame setelah kamera ditentukan.
 */
export function cullForCamera(w: World, cam: Vector3, targets: Vector3[]): void {
  const ray = new Ray();
  const dir = new Vector3();
  const hit = new Vector3();
  for (const c of w.cullables) {
    let hidden = c.box.containsPoint(cam);
    if (!hidden) {
      for (const t of targets) {
        if (c.box.containsPoint(t)) continue;
        dir.subVectors(t, cam);
        const dist = dir.length();
        ray.set(cam, dir.normalize());
        const p = ray.intersectBox(c.box, hit);
        if (p && cam.distanceTo(p) < dist - 0.4) {
          hidden = true;
          break;
        }
      }
    }
    c.mesh.visible = !hidden;
  }
}
