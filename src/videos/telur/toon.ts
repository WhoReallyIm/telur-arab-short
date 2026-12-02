// Karakter Arab klasik, 2D di Canvas2D: kanvas 600x1000, telapak kaki di y = 975.
export const CARD_W = 600;
export const CARD_H = 1000;
export const SOLE_Y = 975;
export const SEAT_Y = 745; // titik tumpu pinggul untuk pose duduk/jongkok di dudukan
export const ADULT_PX = 800; // 1,7 m = 800 px, jadi tinggi kartu 1000 px = 2,125 m
const HEAD_SCALE = 0.877; // kepala 229 px = 1/3,5 tinggi dewasa
export const INK = "#241726";

export type Face = "netral" | "curiga" | "senyum" | "seringai" | "kaget" | "bingung" | "gelisah" | "tahan" | "tawa" | "kedip";
export type Arm = "turun" | "bibir" | "dagu" | "sumpah" | "tunjuk" | "tunjukDiri" | "perut" | "pegang" | "lambai" | "rogoh";
export type Legs = "berdiri" | "jalan" | "duduk" | "jongkok";
export type Hat = "keffiyeh" | "sorban" | "kerudung" | "sultan" | "helm";

export type Pose = {
  robe: string; // gamis / jubah
  trim: string; // rompi, selendang, sabuk
  beard?: boolean;
  hat: Hat;
  hatColor: string;
  face: Face;
  armL: Arm; // kiri layar
  armR: Arm; // kanan layar
  legs: Legs;
  phase?: number; // 0..1 siklus jalan
  look?: number; // -1..1 lirikan mata
  blink?: boolean;
  egg?: "L" | "R"; // telur di tangan
};

type P = [number, number];
type Ctx = CanvasRenderingContext2D;

const SKIN = "#f0c29a";

function shape(c: Ctx, fill: string, path: () => void, width = 11): void {
  c.beginPath();
  path();
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = width;
  c.strokeStyle = INK;
  c.stroke();
}

function stroke(c: Ctx, pts: P[], width: number, color = INK): void {
  c.beginPath();
  c.moveTo(...pts[0]);
  if (pts.length === 3) c.quadraticCurveTo(...pts[1], ...pts[2]);
  else pts.slice(1).forEach((p) => c.lineTo(...p));
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

function dot(c: Ctx, [x, y]: P, r: number, color = INK): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

export function drawEgg(c: Ctx, x: number, y: number, h = 104): void {
  // h 104 px = 0,22 m pada orang dewasa 1,7 m
  shape(c, "#fff4dc", () => c.ellipse(x, y, h * 0.38, h * 0.5, 0, 0, Math.PI * 2), 8);
}

// [siku, tangan] untuk lengan kanan layar; lengan kiri dicerminkan.
function armPoints(a: Arm, shoulderY: number): [P, P] {
  const s = shoulderY;
  const table: Record<Arm, [P, P]> = {
    turun: [[405, s + 95], [418, s + 185]],
    bibir: [[438, s + 78], [318, s + 8]],
    dagu: [[432, s + 90], [336, s + 16]],
    sumpah: [[445, s + 50], [455, s - 95]],
    tunjuk: [[445, s + 10], [540, s - 45]],
    tunjukDiri: [[440, s + 80], [328, s + 75]],
    perut: [[430, s + 100], [318, s + 135]],
    pegang: [[430, s + 85], [478, s + 15]],
    lambai: [[455, s + 25], [505, s - 70]],
    rogoh: [[425, s + 105], [285, s + 70]],
  };
  return table[a];
}

/** Garis melengkung halus lewat deretan titik (alis, mulut, kerutan). */
function line(c: Ctx, pts: P[], width: number): void {
  c.beginPath();
  c.moveTo(...pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mid: P = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
    c.quadraticCurveTo(...pts[i], ...(i === pts.length - 2 ? pts[i + 1] : mid));
  }
  if (pts.length === 2) c.lineTo(...pts[1]);
  c.lineWidth = width;
  c.strokeStyle = INK;
  c.stroke();
}

// Per ekspresi: lirikan bawaan, bukaan kelopak [kiri, kanan], alis [luarY, dalamY] kiri & kanan (relatif mata).
type FaceDef = { look: number; open: [number, number]; browL: [number, number]; browR: [number, number]; pupil?: number };
const FACES: Record<Face, FaceDef> = {
  netral: { look: 0.5, open: [1, 1], browL: [-46, -46], browR: [-46, -46] },
  senyum: { look: 0.4, open: [1, 1], browL: [-46, -54], browR: [-46, -54] },
  seringai: { look: 1, open: [0.62, 0.62], browL: [-60, -24], browR: [-66, -30] },
  curiga: { look: -1, open: [0.55, 1], browL: [-34, -30], browR: [-68, -60] },
  kaget: { look: 0, open: [1.12, 1.12], browL: [-60, -68], browR: [-60, -68], pupil: 6 },
  bingung: { look: -0.8, open: [0.8, 1.05], browL: [-38, -34], browR: [-52, -72] },
  gelisah: { look: 1, open: [1, 1], browL: [-36, -66], browR: [-40, -60], pupil: 7 },
  tahan: { look: -1, open: [0.9, 0.9], browL: [-34, -64], browR: [-34, -64], pupil: 7 },
  tawa: { look: 0, open: [0, 0], browL: [-48, -58], browR: [-48, -58] },
  kedip: { look: 0.6, open: [1, 0], browL: [-62, -50], browR: [-38, -34] },
};

function drawFace(c: Ctx, p: Pose, cy: number): void {
  const d = FACES[p.face];
  const look = Math.max(-1, Math.min(1, p.look ?? d.look));
  const y = cy + 3;
  const R = 33;
  [-1, 1].forEach((side, i) => {
    const x = 300 + side * 40;
    const open = p.blink ? 0 : d.open[i];
    if (open === 0) {
      line(c, [[x - 30, y + 6], [x, y - 16], [x + 30, y + 6]], 11);
    } else {
      // mata putih besar; kelopak memotong bagian atas saat menyipit
      c.save();
      if (open < 1) {
        c.beginPath();
        c.rect(x - 50, y + R - 2 * R * open, 100, 2 * R * open + 20);
        c.clip();
      }
      shape(c, "#ffffff", () => c.arc(x, y, R * Math.max(1, open), 0, Math.PI * 2), 8);
      dot(c, [x + look * 17, y + (open < 1 ? 10 : 2)], d.pupil ?? 10);
      c.restore();
      if (open < 1) {
        const lid = y + R - 2 * R * open;
        const half = Math.sqrt(Math.max(0, R * R - (lid - y) ** 2));
        line(c, [[x - half - 3, lid], [x + half + 3, lid]], 9);
      }
    }
    const [outer, inner] = side < 0 ? d.browL : d.browR;
    // alis tebal meruncing
    shape(c, INK, () => poly(c, [[x + side * 34, y + outer], [x - side * 28, y + inner - 8], [x - side * 30, y + inner + 8]]), 6);
  });

  const m = y + 68;
  const x = 300;
  const crease = (cx: number, cy2: number, side: number) => line(c, [[cx - side * 3, cy2 - 15], [cx + side * 9, cy2], [cx + side * 2, cy2 + 14]], 6);
  const teeth = (pts: P[]) => shape(c, "#ffffff", () => poly(c, pts), 7);
  switch (p.face) {
    case "seringai":
      line(c, [[x - 40, m + 6], [x - 4, m + 18], [x + 30, m + 8], [x + 54, m - 16]], 8);
      crease(x + 55, m - 17, 1);
      break;
    case "kedip":
      line(c, [[x - 34, m + 2], [x, m + 20], [x + 44, m - 10]], 8);
      crease(x + 45, m - 11, 1);
      break;
    case "senyum":
      line(c, [[x - 40, m - 2], [x, m + 22], [x + 40, m - 2]], 8);
      crease(x - 41, m - 2, -1);
      crease(x + 41, m - 2, 1);
      break;
    case "tawa":
      shape(c, "#5c1a2a", () => {
        c.moveTo(x - 58, m - 16);
        c.lineTo(x + 58, m - 16);
        c.bezierCurveTo(x + 46, m + 52, x - 46, m + 52, x - 58, m - 16);
      }, 8);
      teeth([[x - 48, m - 12], [x + 48, m - 12], [x + 40, m + 4], [x - 40, m + 4]]);
      crease(x - 62, m - 17, -1);
      crease(x + 62, m - 17, 1);
      break;
    case "kaget":
      // mulut menganga bersudut tak rata, bukan lingkaran
      shape(c, "#5c1a2a", () => poly(c, [[x - 28, m - 8], [x + 24, m - 14], [x + 40, m + 34], [x + 6, m + 26], [x - 38, m + 36]]), 8);
      teeth([[x - 24, m - 6], [x + 22, m - 11], [x + 25, m - 1], [x - 26, m + 4]]);
      break;
    case "bingung":
      line(c, [[x - 42, m + 8], [x - 20, m - 6], [x + 2, m + 10], [x + 22, m - 4], [x + 40, m + 2]], 7);
      crease(x + 43, m + 2, 1);
      break;
    case "gelisah":
      line(c, [[x - 46, m + 16], [x - 30, m - 2], [x - 12, m + 14], [x + 6, m - 2], [x + 24, m + 14], [x + 44, m + 2]], 7);
      break;
    case "tahan":
      // bibir terkatup rapat, pipi menggembung
      line(c, [[x - 24, m + 4], [x - 8, m - 2], [x + 8, m + 8], [x + 24, m + 2]], 8);
      [-1, 1].forEach((k) => line(c, [[x + k * 46, m - 26], [x + k * 108, m - 6], [x + k * 52, m + 28]], 7));
      break;
    case "curiga":
      line(c, [[x - 34, m + 12], [x + 2, m + 2], [x + 36, m + 6]], 8);
      crease(x - 36, m + 12, -1);
      break;
    default:
      line(c, [[x - 26, m + 4], [x, m + 8], [x + 28, m + 2]], 7);
  }
}

/** Warna lebih gelap/terang untuk cel-shading dan lipatan. */
function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(Math.max(0, Math.min(255, v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Bentuk kain: warna dasar + bayangan lembut di sisi kanan + garis tinta. */
function cloth(c: Ctx, color: string, path: () => void, x0: number, x1: number, width = 11): void {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, tone(color, 1.08));
  g.addColorStop(0.58, color);
  g.addColorStop(0.68, tone(color, 0.72));
  g.addColorStop(1, tone(color, 0.66));
  c.beginPath();
  path();
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.lineWidth = width;
  c.strokeStyle = INK;
  c.stroke();
}

function poly(c: Ctx, pts: P[]): void {
  c.moveTo(...pts[0]);
  pts.slice(1).forEach((p) => c.lineTo(...p));
}

/** Kaki hanya terlihat sebagai sepatu di bawah ujung gamis. Mengembalikan tinggi pinggul. */
function drawFeet(c: Ctx, p: Pose): number {
  const phase = (p.phase ?? 0) * Math.PI * 2;
  [-1, 1].forEach((side) => {
    const walking = p.legs === "jalan";
    const swing = walking ? Math.sin(phase) * side : 0;
    const lift = walking ? Math.max(0, Math.cos(phase) * side) * 36 : 0;
    const x = 300 + side * (p.legs === "berdiri" || walking ? 48 : 80) + swing * 55;
    const y = SOLE_Y - 18 - lift;
    stroke(c, [[x, y - 60], [x, y]], 26);
    shape(c, "#6b4226", () => c.ellipse(x + side * 16, y, 42, 18, 0, 0, Math.PI * 2), 9);
  });
  return p.legs === "duduk" ? SEAT_Y : p.legs === "jongkok" ? 830 : 655;
}

function drawRobe(c: Ctx, p: Pose, hip: number): void {
  const s = hip - 262;
  const sway = p.legs === "jalan" ? Math.sin((p.phase ?? 0) * Math.PI * 2) * 22 : 0;
  const low = p.legs === "berdiri" || p.legs === "jalan";
  const hem = low ? 915 : SOLE_Y - 55;
  const wide = p.hat === "sultan" ? 150 : low ? 112 : 150;
  cloth(c, p.robe, () => {
    c.moveTo(222, s - 4);
    c.quadraticCurveTo(300, s - 30, 378, s - 4);
    c.lineTo(384, s + 40);
    c.quadraticCurveTo(358, hip - 30, 300 + wide + sway, hem);
    c.quadraticCurveTo(300 + sway, hem + 26, 300 - wide + sway, hem);
    c.quadraticCurveTo(242, hip - 30, 216, s + 40);
  }, 300 - wide, 300 + wide);
  // lipatan kain
  const fold = tone(p.robe, 0.55);
  stroke(c, [[278, hip - 6], [262, (hip + hem) / 2], [250 + sway, hem - 8]], 7, fold);
  stroke(c, [[328, hip + 10], [345, (hip + hem) / 2], [352 + sway, hem - 12]], 7, fold);
  if (p.legs === "duduk" || p.legs === "jongkok") stroke(c, [[190, hip + 12], [300, hip + 52], [410, hip + 12]], 8, fold);

  if (p.hat === "sultan") {
    // jubah luar terbuka dengan pinggiran emas
    [-1, 1].forEach((d) => {
      cloth(c, "#4a1030", () => poly(c, [[300 + d * 40, s - 14], [300 + d * 78, s + 30], [300 + d * 168, hem], [300 + d * 88, hem + 6]]), 130, 470);
      stroke(c, [[300 + d * 40, s - 10], [300 + d * 92, hem]], 16, "#f2c230");
      for (let y = s + 60; y < hem - 20; y += 62) dot(c, [300 + d * (40 + ((y - s) / (hem - s)) * 52), y], 8, "#fff0a8");
    });
  } else if (p.hat !== "kerudung") {
    // rompi
    [-1, 1].forEach((d) =>
      cloth(c, p.trim, () => poly(c, [[300 + d * 26, s - 18], [300 + d * 68, s + 6], [300 + d * 80, hip + 14], [300 + d * 30, hip + 22]]), 220, 380, 9),
    );
  }
  // sabuk kain
  if (p.hat !== "kerudung") {
    const belt = p.hat === "sultan" ? "#d99a22" : p.trim;
    cloth(c, belt, () => poly(c, [[236, hip - 62], [364, hip - 62], [368, hip - 28], [232, hip - 28]]), 232, 368, 9);
    cloth(c, belt, () => poly(c, [[262, hip - 30], [290, hip - 30], [280, hip + 62], [252, hip + 52]]), 250, 292, 8);
  } else {
    stroke(c, [[250, s + 8], [300, s + 44], [350, s + 8]], 9, "#f2c230");
    stroke(c, [[300 - wide + 8 + sway, hem - 14], [300 + sway, hem + 10], [300 + wide - 8 + sway, hem - 14]], 10, "#f2c230");
  }
}

/** Bagian penutup kepala yang berada DI BELAKANG kepala. */
function drawHeadBack(c: Ctx, p: Pose, cy: number): void {
  if (p.hat === "kerudung") {
    cloth(c, p.trim, () => {
      c.moveTo(300, cy - 168);
      c.bezierCurveTo(492, cy - 160, 440, cy + 80, 478, cy + 270);
      c.quadraticCurveTo(300, cy + 322, 122, cy + 270);
      c.bezierCurveTo(160, cy + 80, 108, cy - 160, 300, cy - 168);
    }, 130, 470);
    stroke(c, [[170, cy + 100], [165, cy + 190], [150, cy + 262]], 7, tone(p.trim, 0.55));
    stroke(c, [[430, cy + 100], [435, cy + 190], [450, cy + 262]], 7, tone(p.trim, 0.55));
  } else if (p.hat === "keffiyeh") {
    cloth(c, p.hatColor, () => poly(c, [[190, cy - 110], [410, cy - 110], [468, cy + 160], [390, cy + 190], [210, cy + 190], [132, cy + 160]]), 135, 465);
  }
}

function drawHead(c: Ctx, p: Pose, cy: number): void {
  const rx = 138;
  const ry = 130; // tinggi/lebar 0,94
  shape(c, SKIN, () => {
    c.moveTo(300, cy - ry);
    c.bezierCurveTo(300 + rx * 0.85, cy - ry, 300 + rx * 1.12, cy + ry * 0.15, 300 + rx * 0.7, cy + ry * 0.72);
    c.bezierCurveTo(300 + rx * 0.35, cy + ry * 1.08, 300 - rx * 0.35, cy + ry * 1.08, 300 - rx * 0.7, cy + ry * 0.72);
    c.bezierCurveTo(300 - rx * 1.12, cy + ry * 0.15, 300 - rx * 0.85, cy - ry, 300, cy - ry);
  }, 13);
  if (p.beard) {
    const grey = p.hat === "sultan" ? "#d9d4cc" : "#3a2a24";
    cloth(c, grey, () => {
      c.moveTo(190, cy + 45);
      c.quadraticCurveTo(300, cy + 220, 410, cy + 45); // lengkung di bawah mulut
      c.bezierCurveTo(408, cy + 138, 345, cy + 184, 300, cy + 196);
      c.bezierCurveTo(255, cy + 184, 192, cy + 138, 190, cy + 45);
    }, 190, 410, 10);
  }
  drawFace(c, p, cy - 5);

  if (p.hat === "kerudung") {
    cloth(c, p.trim, () => {
      c.moveTo(166, cy + 20);
      c.bezierCurveTo(150, cy - 195, 450, cy - 195, 434, cy + 20);
      c.bezierCurveTo(404, cy - 150, 196, cy - 150, 166, cy + 20);
    }, 170, 430);
    stroke(c, [[205, cy - 106], [300, cy - 150], [395, cy - 106]], 9, "#f2c230");
  } else if (p.hat === "keffiyeh") {
    cloth(c, p.hatColor, () => {
      c.moveTo(160, cy - 52);
      c.bezierCurveTo(165, cy - 190, 435, cy - 190, 440, cy - 52);
      c.quadraticCurveTo(300, cy - 108, 160, cy - 52);
    }, 160, 440);
    // agal: dua tali melingkar
    [-96, -122].forEach((dy) => stroke(c, [[183, cy + dy + 18], [300, cy + dy - 22], [417, cy + dy + 18]], 17));
  } else if (p.hat === "sorban" || p.hat === "sultan") {
    const big = p.hat === "sultan" ? 1.18 : 1;
    cloth(c, p.hatColor, () => {
      c.moveTo(165, cy - 62);
      c.bezierCurveTo(150 - (big - 1) * 120, cy - 215 * big, 450 + (big - 1) * 120, cy - 215 * big, 435, cy - 62);
      c.quadraticCurveTo(300, cy - 112, 165, cy - 62);
    }, 160, 440);
    const f = tone(p.hatColor, 0.62);
    stroke(c, [[185, cy - 92], [260, cy - 170], [360, cy - 178]], 8, f);
    stroke(c, [[230, cy - 92], [330, cy - 140], [415, cy - 105]], 8, f);
    if (p.hat === "sultan") {
      shape(c, "#f2c230", () => poly(c, [[238, cy - 112], [228, cy - 178], [268, cy - 150], [300, cy - 210], [332, cy - 150], [372, cy - 178], [362, cy - 112]]), 9);
      shape(c, "#d1264a", () => c.arc(300, cy - 138, 17, 0, Math.PI * 2), 7);
      stroke(c, [[300, cy - 205], [330, cy - 258], [372, cy - 262]], 14, "#fff0a8");
    }
  } else {
    // helm runcing pengawal
    cloth(c, p.hatColor, () => {
      c.moveTo(170, cy - 60);
      c.quadraticCurveTo(185, cy - 160, 300, cy - 215);
      c.quadraticCurveTo(415, cy - 160, 430, cy - 60);
      c.quadraticCurveTo(300, cy - 100, 170, cy - 60);
    }, 170, 430);
  }
}

let scratch: HTMLCanvasElement | null = null;
const BORDER = 8;

function drawBody(c: Ctx, p: Pose): void {
  c.lineCap = "round";
  c.lineJoin = "round";
  const hip = drawFeet(c, p);
  const shoulder = hip - 262;
  const headY = shoulder - 104; // dagu menutup kerah, tanpa leher
  const headScale = (fn: () => void) => {
    c.save();
    c.translate(300, headY);
    c.scale(HEAD_SCALE, HEAD_SCALE);
    c.translate(-300, -headY);
    fn();
    c.restore();
  };
  headScale(() => drawHeadBack(c, p, headY));
  drawRobe(c, p, hip);
  const drawArms = (front: boolean) =>
  ([["L", p.armL, -1], ["R", p.armR, 1]] as const)
    .filter(([, arm]) => (arm !== "turun") === front)
    .forEach(([key, arm, side]) => {
    const [elbow, hand] = armPoints(arm, shoulder).map(([x, y]) => [300 + side * (x - 300), y] as P);
    const start: P = [300 + side * 74, shoulder + 40];
    stroke(c, [start, elbow, hand], 50);
    stroke(c, [start, elbow, hand], 32, side > 0 ? tone(p.robe, 0.78) : p.robe);
    // telur dulu, lalu tangan di depannya supaya terlihat digenggam
    if (p.egg === key) drawEgg(c, hand[0], hand[1] - 50);
    const finger = (to: P) => {
      stroke(c, [hand, to], 30);
      stroke(c, [hand, to], 14, SKIN);
    };
    if (arm === "bibir") finger([300 + side * 2, shoulder - 62]);
    if (arm === "dagu") finger([300 + side * 4, shoulder + 2]);
    if (arm === "tunjuk") finger([hand[0] + side * 46, hand[1] - 20]);
    shape(c, SKIN, () => c.arc(hand[0], hand[1], 23, 0, Math.PI * 2), 9);
    if (p.egg === key) [-14, 6].forEach((dx) => stroke(c, [[hand[0] + dx, hand[1] - 20], [hand[0] + dx + 4, hand[1] - 4]], 6));
  });
  // urutan lapisan: lengan santai -> kepala + janggut + sorban -> lengan bergestur
  drawArms(false);
  headScale(() => drawHead(c, p, headY));
  drawArms(true);
}

/** Karakter + garis tepi putih tipis (sticker). Tepi tidak pernah turun melewati SOLE_Y. */
export function drawCharacter(c: Ctx, p: Pose): void {
  scratch ??= document.createElement("canvas");
  scratch.width = CARD_W;
  scratch.height = CARD_H;
  const s = scratch.getContext("2d") as Ctx;
  drawBody(s, p);
  c.clearRect(0, 0, CARD_W, CARD_H);
  c.save();
  c.beginPath();
  c.rect(0, 0, CARD_W, SOLE_Y);
  c.clip();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    c.drawImage(scratch, Math.cos(a) * BORDER, Math.sin(a) * BORDER);
  }
  c.globalCompositeOperation = "source-in";
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, CARD_W, CARD_H);
  c.restore();
  c.drawImage(scratch, 0, 0);
}
