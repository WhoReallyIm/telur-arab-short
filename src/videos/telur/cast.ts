import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
  type Scene,
  type ShaderMaterial,
} from "three";
import { makeProp } from "./build";
import { makeCardGeometry, makeCardMaterial, makeCardTexture, makeShadowMaterial, makeShadowTexture, CARD_M_H, CARD_M_W } from "./cardshade";
import { LAYER_DECAL, NOINK } from "./ink";
import { HEIGHTS, P, S, STAGE, type V3 } from "./layout";
import { SHARED, makeToon } from "./shade";
import { SHOTS, subjectAt, type Shot, type Subject } from "./story";
import { CARD_H, CARD_W, INK, drawCharacter, type Pose } from "./toon";

/**
 * cast.ts: semua kartu karakter (billboard di layer NOINK), kerumunan, koreografi 19 adegan, bayangan kontak
 * dan telur 3D (di layer dunia, jadi ikut bergaris tinta). Posisi aktor diambil dari SHOTS[i].subjects (story.ts).
 */

type Look = Pick<Pose, "robe" | "trim" | "hat" | "hatColor" | "beard">;
const LOOKS: Record<string, Look> = {
  husband: { robe: "#efe0b4", trim: "#2fa5a2", hat: "keffiyeh", hatColor: "#f3eee2", beard: true },
  wife: { robe: "#b4492f", trim: "#3d6fd1", hat: "kerudung", hatColor: "#3d6fd1" },
  nbA: { robe: "#e6bb2e", trim: "#8c5b1f", hat: "sorban", hatColor: "#f1e7cf", beard: true },
  nbB: { robe: "#3b67c4", trim: "#27407f", hat: "keffiyeh", hatColor: "#ece6d8" },
  nbC: { robe: "#7f4cb3", trim: "#512e78", hat: "sorban", hatColor: "#e9d3e6", beard: true },
  sultan: { robe: "#ead29a", trim: "#d99a22", hat: "sultan", hatColor: "#f3ecd8", beard: true },
  guard: { robe: "#3d4f6b", trim: "#8a2a2a", hat: "helm", hatColor: "#b8bcc6" },
  citizen: { robe: "#2f8f93", trim: "#c78b2b", hat: "keffiyeh", hatColor: "#efe8d6", beard: true },
};
LOOKS.nbA1 = LOOKS.nbA;
LOOKS.nbA2 = LOOKS.nbC;
LOOKS.nbB1 = LOOKS.nbB;
LOOKS.nbB2 = LOOKS.nbA;
LOOKS.guard1 = LOOKS.guard;
LOOKS.guard2 = { ...LOOKS.guard, robe: "#4a5d46" };

const CROWD_LOOKS: Look[] = [
  { robe: "#d9a441", trim: "#7a4a1c", hat: "sorban", hatColor: "#efe6cf", beard: true },
  { robe: "#4f7cc4", trim: "#2a3f7a", hat: "keffiyeh", hatColor: "#e9e4d6" },
  { robe: "#a64a52", trim: "#d1a24a", hat: "kerudung", hatColor: "#2f7f86", beard: false },
  { robe: "#7aa05a", trim: "#46602f", hat: "sorban", hatColor: "#f0e4c4", beard: true },
  { robe: "#c9784a", trim: "#7b3a22", hat: "keffiyeh", hatColor: "#f2ece0", beard: true },
  { robe: "#8a6ab8", trim: "#4f3677", hat: "kerudung", hatColor: "#d1a24a" },
  { robe: "#e2c9a0", trim: "#2f8f93", hat: "sorban", hatColor: "#c0392b", beard: true },
  { robe: "#5b8f8a", trim: "#c78b2b", hat: "keffiyeh", hatColor: "#ece6d8" },
];

export type Act = Partial<Pose> & { flip?: 0 | 1; dy?: number; rot?: number; hide?: boolean };
type Ctx = { t: number; f: number; F: number; sub: Subject; shot: Shot; moving: boolean };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = clamp01(x) - 1;
  return 1 + c3 * t * t * t + c1 * t * t;
};
const alt = (f: number, period: number) => Math.floor(f / period) % 2 === 1;

/** Jadwal kedip tiap aktor: jeda 0,5-2,3 s (15-69 frame), durasi 4 frame. */
const blinkCache = new Map<string, number[]>();
function blinkAt(key: string, F: number): boolean {
  let list = blinkCache.get(key);
  if (!list) {
    let seed = 0;
    for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    list = [];
    let f = Math.floor(rnd() * 40);
    while (f < 2600) {
      list.push(f);
      f += 4 + 15 + Math.floor(rnd() * 55);
    }
    blinkCache.set(key, list);
  }
  for (const s of list) {
    if (F >= s && F < s + 4) return true;
    if (s > F) break;
  }
  return false;
}

/* ------------------------------------------------------------------ *
 *  Koreografi aktor utama per adegan                                  *
 * ------------------------------------------------------------------ */
function act(shot: Shot, who: string, c: Ctx): Act {
  const { t, f } = c;
  const g = Math.sin(f * 0.11);
  const idle = c.moving; // saat berjalan, lengan dibiarkan turun
  switch (shot.id) {
    case 1:
      if (who === "wife") return { face: "curiga", armR: "bibir", look: g };
      if (who === "nbA") return { face: "curiga", look: Math.sin(f * 0.09 + 1) };
      if (who === "nbB") return { face: "curiga", look: Math.sin(f * 0.09 + 2.4), flip: 1 };
      break;
    case 2:
      if (who === "husband") return { face: "curiga", armR: "dagu", look: 0.9 };
      if (who === "wife") return { face: "netral", armR: alt(f, 9) ? "perut" : "turun", dy: 0.015 * Math.sin(f * 0.35) };
      break;
    case 3:
      if (who === "husband") {
        const face = t < 0.4 ? "curiga" : "seringai";
        if (t >= 0.58) return { face, look: 1, armR: "pegang", egg: "R" };
        return { face, look: 1, armR: t >= 0.42 ? "pegang" : "turun" };
      }
      break;
    case 4:
      if (who === "husband") {
        if (t < 0.3) return { face: "curiga", look: g };
        if (t < 0.5) return { face: "senyum", armR: "lambai" };
        if (t < 0.75) return { face: "netral", armR: t > 0.55 && t < 0.72 ? "pegang" : "turun" };
        return { face: "senyum" };
      }
      if (who === "wife") return t < 0.7 ? { face: "bingung" } : { face: "netral", armR: "sumpah" };
      break;
    case 5:
      if (who === "wife") {
        const nod = t > 0.1 && t < 0.55 ? -0.035 * Math.max(0, Math.sin(f * 0.3)) : 0;
        return { face: t < 0.55 ? "netral" : "bingung", dy: nod, flip: 0 };
      }
      if (who === "husband") {
        if (t < 0.3) return { face: "senyum", flip: 1 };
        if (t < 0.6) return { face: "seringai", armR: "rogoh", flip: 1 };
        if (t < 0.75) return { face: "seringai", armR: "perut", egg: "R", flip: 1 };
        return { face: "senyum", armR: "pegang", egg: "R", flip: 1 };
      }
      break;
    case 6:
      if (who === "husband") {
        if (t < 0.35) return { face: "senyum", armR: "pegang", egg: "R" };
        if (t < 0.7) return { face: "seringai", legs: "jongkok", armL: alt(f, 6) ? "lambai" : "turun", armR: alt(f, 6) ? "turun" : "lambai" };
        return { face: "senyum", armR: "tunjukDiri" };
      }
      if (who === "wife") return { face: t < 0.12 ? "netral" : "kaget", flip: 0 };
      break;
    case 7:
      if (who === "husband") {
        return { face: t > 0.25 && t < 0.85 ? "kedip" : "seringai", look: 0 };
      }
      if (who === "wife") return { face: t < 0.4 ? "gelisah" : "tahan", armR: alt(f, 12) ? "perut" : "turun" };
      break;
    case 8:
      if (who === "husband") {
        if (t < 0.78) return { face: "netral", armR: "tunjuk", look: 1, dy: 0 };
        return { face: "seringai", armR: "dagu", dy: 0.03 * Math.max(0, Math.sin(f * 0.4)) };
      }
      break;
    case 9: {
      const hx = subjectAt(shot.subjects[0], t)[0];
      const toward = (x: number): 0 | 1 => (hx < x ? 1 : 0);
      if (who === "husband") return { face: t > 0.85 ? "bingung" : "senyum", look: 0.5 };
      if (who === "nbA1") return { face: "curiga", armR: "dagu", flip: toward(c.sub.p[0]) };
      if (who === "nbA2") return { face: "curiga", armR: "bibir", flip: toward(c.sub.p[0]) };
      if (who === "nbB1") return { face: "curiga", armR: "bibir", flip: toward(c.sub.p[0]) };
      if (who === "nbB2") return { face: "curiga", armR: "dagu", flip: toward(c.sub.p[0]) };
      break;
    }
    case 10:
      if (who === "wife") {
        if (t < 0.5) return { face: "senyum", armR: "pegang", egg: "R" };
        return { face: "curiga", armR: "bibir", look: g };
      }
      if (who === "nbA") return { face: t < 0.5 ? "bingung" : "senyum", flip: 1 };
      break;
    case 11:
      if (who === "nbA") return { face: idle ? "seringai" : "senyum", ...(idle ? {} : { armR: "bibir" }) };
      if (who === "nbB") return { face: idle ? "seringai" : t < 0.45 ? "kaget" : "senyum", ...(idle ? {} : { armR: t < 0.45 ? "turun" : "bibir" }) };
      if (who === "nbC") return { face: "kaget", armR: t > 0.9 ? "bibir" : "turun" };
      break;
    case 13:
      if (who === "sultan") return { face: t < 0.55 ? "curiga" : "bingung", armR: "dagu", flip: t < 0.5 ? 1 : 0, look: 0.6 };
      if (who === "guard1") return { face: "netral", armR: "bibir", look: 1 };
      break;
    case 14:
      if (who === "husband") return { face: "senyum" };
      return { face: "netral" };
    case 15:
      if (who === "sultan") return { face: "netral", armR: "dagu" };
      if (who === "husband") return { face: "senyum" };
      break;
    case 16:
      if (who === "husband") {
        if (t < 0.3) return { face: "bingung", rot: 0.06 * Math.sin(f * 0.7) };
        if (t < 0.6) return { face: "senyum", armR: "perut", dy: alt(f, 5) ? 0.012 : 0 };
        return { face: "senyum", armR: "sumpah", egg: "R" };
      }
      break;
    case 17:
      if (who === "husband") return { face: t < 0.55 ? "bingung" : "senyum", armR: "pegang", egg: "R" };
      if (who === "sultan") {
        if (t < 0.3) return { face: "netral", armR: "dagu" };
        if (t < 0.55) return { face: "bingung", armR: "dagu", look: t < 0.43 ? -1 : 1 };
        return { face: "tawa", dy: 0.03 * Math.abs(Math.sin(f * 0.55)), armR: "perut" };
      }
      if (who === "guard") return t < 0.35 ? { face: "netral", armR: "pegang" } : { face: "kaget" };
      break;
    case 18:
      if (who === "husband") {
        if (t < 0.25) return { face: "senyum", armR: "pegang", egg: "R" };
        if (t < 0.45) return { face: "kaget", armR: "pegang" };
        if (t < 0.75) return { face: "kaget", legs: "jongkok", armR: "pegang" };
        return { face: "bingung", armR: "turun" };
      }
      if (who === "citizen") return t < 0.8 ? { face: "senyum", flip: 1 } : { face: "seringai", flip: 1, armL: "pegang", egg: "L" };
      break;
    case 19:
      if (who === "wife") return t < 0.55 ? { face: "senyum", look: 0.3 } : { face: "curiga", armR: "bibir", look: 0 };
      break;
  }
  return {};
}

/** Kerumunan: pose per anggota. */
function crowdAct(shot: Shot, idx: number, c: Ctx, cx: number, px: number): Act {
  const { t, f } = c;
  const flip: 0 | 1 = cx < px ? 1 : 0;
  const phase = f / 8 + idx * 1.7;
  switch (shot.id) {
    case 12: {
      const F = c.F;
      const n = F < 1580 ? 1 : F < 1630 ? 10 : F < 1690 ? 50 : 100;
      return { face: n < 10 ? "kaget" : idx % 2 ? "tawa" : "kaget", armR: Math.floor(phase) % 2 ? "tunjuk" : "lambai", armL: idx % 3 === 0 ? "tunjuk" : "turun", flip, dy: 0.02 * Math.abs(Math.sin(phase)) };
    }
    case 15:
      return { face: "curiga", armR: idx % 3 === 0 ? "bibir" : idx % 3 === 1 ? "dagu" : "turun", flip, dy: 0.01 * Math.sin(phase * 0.6) };
    case 17:
      return { face: t > 0.55 ? "tawa" : "kaget", armR: t > 0.55 ? "perut" : "turun", flip, dy: t > 0.55 ? 0.03 * Math.abs(Math.sin(f * 0.5 + idx)) : 0 };
    case 18:
      return { face: t > 0.35 ? "tawa" : "senyum", flip, dy: t > 0.35 ? 0.02 * Math.abs(Math.sin(f * 0.5 + idx)) : 0 };
    case 19: {
      const k = Math.floor(t * 10) % 10;
      const hold = idx === k || idx === (k + 1) % 10;
      return { face: "senyum", armR: hold ? "pegang" : "turun", egg: hold ? "R" : undefined, flip };
    }
  }
  return { flip };
}

/** Posisi figuran per adegan: p = tempat berdiri, c = titik pusat yang dihadap. */
function crowdSpots(shot: Shot): { p: V3; c: V3 }[] {
  const out: { p: V3; c: V3 }[] = [];
  const n = shot.crowd;
  const jit = (i: number) => (((i * 7919) % 13) / 13 - 0.5) * 0.18;
  switch (shot.id) {
    case 12: {
      const rows: [number, number[]][] = [[-1.1, [-0.8, 0.1, 0.9]], [0, [-1.2, -0.4, 0.4, 1.2]], [1.0, [-0.5, 0.3, 0.9]]];
      let i = 0;
      for (const [dz, xs] of rows) for (const dx of xs) out.push({ p: S(2.0 + dx + jit(i), 0, -0.5 + dz), c: S(2.0, 0, -0.5) }), i++;
      break;
    }
    case 15:
      for (let i = 0; i < n; i++) {
        const th = (Math.PI * (0.06 + (0.88 * i) / Math.max(1, n - 1)));
        out.push({ p: P(2.0 * Math.cos(th), 0, -8.5 - 2.0 * Math.sin(th)), c: P(0, 0, -8.5) });
      }
      break;
    case 17:
      for (let i = 0; i < n; i++) {
        const left = i % 2 === 0;
        const k = Math.floor(i / 2);
        out.push({ p: P((left ? -1 : 1) * (1.5 + k * 0.62) + (left ? -0.4 : 0.9), 0, -9.9 - (k % 2) * 0.8), c: P(0, 0, -9) });
      }
      break;
    case 18:
      for (let i = 0; i < n; i++) out.push({ p: P(-2.0 + i * 0.85, 0, -9.6 - (i % 2) * 0.75), c: P(0.5, 0, -8.5) });
      break;
    case 19:
      for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2 + 0.3;
        out.push({ p: P(1.9 * Math.cos(th), 0, -8.5 + 1.9 * Math.sin(th)), c: P(0, 0, -8.5) });
      }
      break;
  }
  return out.slice(0, n);
}

/* ------------------------------------------------------------------ *
 *  Kartu                                                              *
 * ------------------------------------------------------------------ */
const CARD_GEO = makeCardGeometry();
const BLOB_GEO = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const TAIL_GEO = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);

class Card {
  readonly canvas = document.createElement("canvas");
  readonly tex: CanvasTexture;
  readonly mat: ShaderMaterial;
  readonly mesh: Mesh;
  readonly blob: Mesh;
  readonly tail: Mesh;
  private key = "";

  constructor(parent: Group, blobMat: MeshBasicMaterial, tailMat: MeshBasicMaterial) {
    this.canvas.width = CARD_W;
    this.canvas.height = CARD_H;
    this.tex = makeCardTexture(this.canvas);
    this.mat = makeCardMaterial(this.tex);
    this.mesh = new Mesh(CARD_GEO, this.mat);
    this.mesh.layers.set(NOINK);
    this.mesh.frustumCulled = false;
    this.blob = new Mesh(BLOB_GEO, blobMat);
    this.tail = new Mesh(TAIL_GEO, tailMat);
    [this.blob, this.tail].forEach((m) => {
      m.layers.set(LAYER_DECAL);
      m.frustumCulled = false;
      m.renderOrder = 2;
    });
    parent.add(this.mesh, this.blob, this.tail);
    this.hide();
  }

  hide(): void {
    this.mesh.visible = this.blob.visible = this.tail.visible = false;
  }

  draw(pose: Pose): void {
    const key = JSON.stringify(pose);
    if (key === this.key) return;
    this.key = key;
    drawCharacter(this.canvas.getContext("2d") as CanvasRenderingContext2D, pose);
    this.tex.needsUpdate = true;
  }
}

/** Sisipan kecil adegan 16 (istri bersumpah): kartu bulat berbingkai tinta, melayang di latar. */
class Inset {
  readonly canvas = document.createElement("canvas");
  private scratch = document.createElement("canvas");
  readonly tex: CanvasTexture;
  readonly mesh: Mesh;
  private drawn = false;

  constructor(parent: Group) {
    this.canvas.width = this.scratch.width = CARD_W;
    this.canvas.height = this.scratch.height = CARD_H;
    this.tex = makeCardTexture(this.canvas);
    this.mesh = new Mesh(new PlaneGeometry(CARD_M_W, CARD_M_H), makeCardMaterial(this.tex));
    this.mesh.layers.set(NOINK);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  private render(): void {
    const c = this.canvas.getContext("2d") as CanvasRenderingContext2D;
    c.clearRect(0, 0, CARD_W, CARD_H);
    c.beginPath();
    c.arc(300, 500, 282, 0, Math.PI * 2);
    c.fillStyle = "#f6e7c1";
    c.fill();
    c.save();
    c.clip();
    const s = this.scratch.getContext("2d") as CanvasRenderingContext2D;
    drawCharacter(s, { ...LOOKS.wife, face: "netral", armL: "turun", armR: "sumpah", legs: "berdiri" });
    c.drawImage(this.scratch, 300 - 235, 500 - 330, 470, 783);
    c.restore();
    c.beginPath();
    c.arc(300, 500, 282, 0, Math.PI * 2);
    c.lineWidth = 18;
    c.strokeStyle = INK;
    c.stroke();
    this.tex.needsUpdate = true;
    this.drawn = true;
  }

  update(pos: V3, cam: Vector3, appear: number): void {
    if (appear <= 0) {
      this.mesh.visible = false;
      return;
    }
    if (!this.drawn) this.render();
    this.mesh.visible = true;
    this.mesh.position.set(pos[0], pos[1], pos[2]);
    this.mesh.scale.setScalar(0.55 * easeOutBack(appear));
    this.mesh.rotation.y = Math.atan2(cam.x - pos[0], cam.z - pos[2]);
  }
}

/* ------------------------------------------------------------------ *
 *  Telur 3D                                                           *
 * ------------------------------------------------------------------ */
const EGG_R: V3 = [0.0836, 0.11, 0.0836]; // 0,22 m tinggi, sama dengan drawEgg
const GRID_CELLS = (() => {
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) cells.push({ x: (c - 4.5) * 0.3, y: (r - 4.5) * 0.3 });
  return cells.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
})();
/** Frame kemunculan telur ke-k: 1 (f1530), 10 (f1580), 50 (f1630), 100 (f1690). */
const revealFrame = (k: number) => (k === 0 ? 1530 : k < 10 ? 1580 + (k - 1) * 0.9 : k < 50 ? 1630 + (k - 10) * 0.375 : 1665 + (k - 50) * 0.5);

function heapPos(k: number): V3 {
  const r = 0.12 * Math.sqrt(k + 0.4);
  const a = k * 2.399;
  return [Math.cos(a) * r, 0.11 + Math.max(0, 0.3 - 0.5 * r), Math.sin(a) * r];
}

/** Telur tumpah dari keranjang (adegan 17): parabola lalu meluncur dan berhenti di panggung. */
function spillPos(i: number, tau: number, origin: V3): { p: V3; rest: boolean } {
  const rnd = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  const vx = -0.7 + rnd(1) * 1.9;
  const vz = 0.15 + rnd(2) * 0.8;
  const vy = 0.8 + rnd(3) * 1.0;
  const g = 9.8;
  const floor = HEIGHTS.podium + EGG_R[1];
  const y0 = origin[1];
  const land = (vy + Math.sqrt(vy * vy + 2 * g * (y0 - floor))) / g;
  if (tau < land) return { p: [origin[0] + vx * tau, y0 + vy * tau - 0.5 * g * tau * tau, origin[2] + vz * tau], rest: false };
  const s = tau - land;
  const k = 4;
  const slide = (1 - Math.exp(-k * s)) / k;
  const bounce = 0.05 * Math.exp(-7 * s) * Math.abs(Math.sin(15 * s));
  return { p: [origin[0] + vx * land + vx * 0.5 * slide, floor + bounce, origin[2] + vz * land + vz * 0.5 * slide], rest: true };
}

/* ------------------------------------------------------------------ *
 *  Cast                                                               *
 * ------------------------------------------------------------------ */
const NOT_ACTORS = new Set(["egg", "eggGrid", "heap", "crowd"]);

export class Cast {
  private group = new Group();
  private cards = new Map<string, Card>();
  private blobMat: MeshBasicMaterial;
  private tailMat: MeshBasicMaterial;
  private eggs: Mesh[] = [];
  private eggMat = makeToon({ color: "#fff0cf" });
  private inset: Inset;
  private basket: Mesh;

  constructor(scene: Scene) {
    scene.add(this.group);
    const shadowTex = makeShadowTexture();
    this.blobMat = makeShadowMaterial(shadowTex, 0.5);
    this.tailMat = makeShadowMaterial(shadowTex, 0.26);
    const geo = new SphereGeometry(1, 16, 12);
    for (let i = 0; i < 100; i++) {
      const m = new Mesh(geo, this.eggMat);
      m.scale.set(...EGG_R);
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
      this.eggs.push(m);
    }
    this.inset = new Inset(this.group);
    this.basket = makeProp("basket");
    this.basket.scale.setScalar(1.5);
    this.basket.visible = false;
    this.group.add(this.basket);
  }

  private card(key: string): Card {
    let c = this.cards.get(key);
    if (!c) {
      c = new Card(this.group, this.blobMat, this.tailMat);
      this.cards.set(key, c);
    }
    return c;
  }

  private place(key: string, look: Look, shot: Shot, sub: Subject | null, pos: V3, F: number, cam: Vector3, ctx: Ctx, extra: Act, shadows: boolean): void {
    const card = this.card(key);
    const base: Pose = { ...look, face: "netral", armL: "turun", armR: "turun", legs: sub?.seated ? "duduk" : "berdiri" };
    let flip: 0 | 1 = 0;
    let dy = 0;
    let rot = 0;
    let lean = 0;
    if (sub?.path) {
      const eps = 0.01;
      const t0 = clamp01(ctx.t - eps);
      const t1 = clamp01(ctx.t + eps);
      const a = subjectAt(sub, t0);
      const b = subjectAt(sub, t1);
      const frames = Math.max(1e-6, (t1 - t0) * (shot.b - shot.a));
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const speed = Math.hypot(dx, dz) / frames; // m per frame
      if (speed > 0.004) {
        // jarak tempuh -> fase langkah (siklus penuh 1,6 m: telapak tertanam, tidak tergelincir)
        let dist = 0;
        let prev = subjectAt(sub, 0);
        const steps = 48;
        for (let i = 1; i <= Math.round(steps * ctx.t); i++) {
          const q = subjectAt(sub, i / steps);
          dist += Math.hypot(q[0] - prev[0], q[2] - prev[2]);
          prev = q;
        }
        const phase = (dist / 1.6) % 1;
        base.legs = "jalan";
        base.phase = phase;
        dy = 0.04 * Math.abs(Math.sin(phase * Math.PI * 2));
        const mps = speed * 30;
        lean = Math.min(7, 1 + mps * 2.5) * (Math.PI / 180) * (dx < 0 ? 1 : -1);
        if (Math.abs(dx) >= Math.abs(dz) * 0.5) flip = dx < 0 ? 1 : 0;
      }
    }
    const { flip: f2, dy: dy2, rot: rot2, hide, ...pose } = extra;
    if (hide) return;
    if (f2 !== undefined) flip = f2;
    dy += dy2 ?? 0;
    rot = rot2 ?? 0;
    const final: Pose = { ...base, ...pose };
    if (final.legs === "jalan" && base.legs !== "jalan") final.phase = 0;
    final.blink = blinkAt(key, F) && final.face !== "tawa";
    card.draw(final);

    card.mat.uniforms.uFlip.value = flip;
    card.mesh.visible = true;
    card.mesh.position.set(pos[0], pos[1] + dy, pos[2]);
    card.mesh.rotation.set(0, Math.atan2(cam.x - pos[0], cam.z - pos[2]), lean + rot, "YXZ");

    card.blob.visible = card.tail.visible = shadows;
    if (shadows) {
      card.blob.position.set(pos[0], pos[1] + 0.012, pos[2]);
      card.blob.scale.set(final.legs === "duduk" || final.legs === "jongkok" ? 1.15 : 0.95, 1, 0.5);
      const sd = SHARED.uSunDir.value;
      const h = Math.hypot(sd.x, sd.z) || 1;
      const el = Math.asin(Math.max(0.05, sd.y));
      const len = Math.min(4, Math.max(0.5, (1.7 / Math.tan(el)) * 0.9));
      card.tail.position.set(pos[0], pos[1] + 0.011, pos[2]);
      card.tail.rotation.y = Math.atan2(-sd.x / h, -sd.z / h);
      card.tail.scale.set(0.5, 1, len);
    }
  }

  private hideAll(): void {
    this.cards.forEach((c) => c.hide());
    this.eggs.forEach((e) => (e.visible = false));
    this.basket.visible = false;
  }

  private egg(i: number, p: V3, scale = 1, rz = 0): void {
    const e = this.eggs[i];
    e.visible = true;
    e.position.set(p[0], p[1], p[2]);
    e.scale.set(EGG_R[0] * scale, EGG_R[1] * scale, EGG_R[2] * scale);
    e.rotation.set(0, 0, rz);
  }

  update(shotIdx: number, F: number, cam: Vector3): void {
    const shot = SHOTS[shotIdx];
    const t = clamp01((F - shot.a) / (shot.b - shot.a));
    const f = Math.max(0, F - shot.a);
    this.hideAll();

    // ---- aktor utama
    for (const sub of shot.subjects) {
      if (NOT_ACTORS.has(sub.who)) continue;
      const pos = subjectAt(sub, t);
      const p: V3 = shot.place === "house" && sub.who.startsWith("nb") ? [pos[0], 0, pos[2]] : pos; // pengintip berdiri di lantai, di balik dinding
      const ctx: Ctx = { t, f, F, sub, shot, moving: false };
      if (sub.path) {
        const a = subjectAt(sub, clamp01(t - 0.01));
        const b = subjectAt(sub, clamp01(t + 0.01));
        ctx.moving = Math.hypot(b[0] - a[0], b[2] - a[2]) / Math.max(1e-6, 0.02 * (shot.b - shot.a)) > 0.004;
      }
      const look = LOOKS[sub.who] ?? LOOKS.citizen;
      const hidden = shot.place === "house" && sub.who.startsWith("nb");
      this.place(sub.who, look, shot, sub, p, F, cam, ctx, act(shot, sub.who, ctx), !hidden);
    }

    // ---- figuran
    const spots = shot.crowd ? crowdSpots(shot) : [];
    spots.forEach((s, i) => {
      const sub: Subject = { who: `crowd${i}`, p: s.p, h: 1.95, w: 0.46 };
      const ctx: Ctx = { t, f, F, sub, shot, moving: false };
      const dist = Math.hypot(s.p[0] - s.c[0], s.p[2] - s.c[2]);
      if (shot.id === 19 && dist < 0.01) return;
      this.place(sub.who, CROWD_LOOKS[i % CROWD_LOOKS.length], shot, sub, s.p, F, cam, ctx, crowdAct(shot, i, ctx, s.p[0], s.c[0]), true);
    });

    // ---- telur dan properti bergerak
    switch (shot.id) {
      case 2:
        this.egg(0, [STAGE.egg[0], HEIGHTS.table + EGG_R[1], STAGE.egg[2]]);
        break;
      case 3:
        if (t < 0.58) this.egg(0, [STAGE.egg[0], HEIGHTS.table + EGG_R[1], STAGE.egg[2]]);
        break;
      case 12: {
        const cx = S(2.0, 0, 0)[0];
        for (let k = 0; k < 100; k++) {
          const s = easeOutBack((F - revealFrame(k)) / 6);
          if (s <= 0) continue;
          const c = GRID_CELLS[k];
          this.egg(k, [cx + c.x, 4.4 + c.y + 0.025 * Math.sin(F * 0.15 + k), -0.5], s, Math.sin(k * 1.7) * 0.18);
        }
        break;
      }
      case 16:
        this.inset.update(P(-1.1, 3.0, -10.2), cam, clamp01((t - 0.55) / 0.12));
        break;
      case 17: {
        const g = shot.subjects.find((s) => s.who === "guard") as Subject;
        const spill = clamp01((t - 0.35) / 0.1);
        const hand: V3 = [g.p[0] + 0.38, g.p[1] + 0.95, g.p[2] + 0.1];
        this.basket.visible = true;
        this.basket.position.set(hand[0], hand[1], hand[2]);
        this.basket.rotation.z = -1.1 * spill;
        const tau0 = 0.35 * (shot.b - shot.a);
        for (let i = 0; i < 18; i++) {
          const delay = i * 1.2;
          const tau = (f - tau0 - delay) / 30;
          if (tau < 0) {
            const a = i * 0.7;
            this.egg(i, [hand[0] + Math.cos(a) * 0.22, hand[1] + 0.62 + (i % 3) * 0.08, hand[2] + Math.sin(a) * 0.22]);
          } else {
            const q = spillPos(i, tau, [hand[0] + 0.25, hand[1] + 0.55, hand[2]]);
            this.egg(i, q.p, 1, q.rest ? i * 0.9 : tau * 6);
          }
        }
        break;
      }
      case 18: {
        const h = shot.subjects[0];
        const c = shot.subjects[1];
        const x0 = h.p[0] + 0.378;
        const tFall = 0.25 * (shot.b - shot.a);
        const fall = 15;
        const fl = f - tFall;
        const floorY = EGG_R[1];
        const xEnd = c.p[0] - 0.36;
        if (t >= 0.8) break; // sudah dipungut warga (ada di tangannya)
        if (fl >= 0) {
          const k = clamp01(fl / fall);
          if (fl < fall) {
            this.egg(0, [x0 + 0.05 * k, 1.31 - (1.31 - floorY) * k * k, h.p[2]], 1, k * 2);
          } else {
            const rollT = clamp01((fl - fall) / (0.78 * (shot.b - shot.a) - tFall - fall));
            const e = 1 - (1 - rollT) * (1 - rollT);
            const x = x0 + 0.05 + (xEnd - x0 - 0.05) * e;
            this.egg(0, [x, floorY, h.p[2]], 1, -(x - x0) * 9);
          }
        }
        break;
      }
      case 19: {
        const n = Math.min(30, 1 + Math.floor(t * 30));
        const c = STAGE.hallCenter;
        for (let k = 0; k < n; k++) {
          const q = heapPos(k);
          this.egg(k, [c[0] + q[0], q[1], c[2] + q[2]], easeOutBack((t * 30 - k) / 1.2) > 0 ? 1 : 0, k * 0.8);
        }
        break;
      }
    }
    if (shot.id !== 16) this.inset.update([0, 0, 0], cam, 0);
  }

  dispose(): void {
    this.cards.forEach((c) => {
      c.tex.dispose();
      c.mat.dispose();
    });
  }
}
