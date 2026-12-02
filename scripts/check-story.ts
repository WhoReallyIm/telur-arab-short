// Uji aturan kamera SCRIPT.md pada story.ts: npx tsx scripts/check-story.ts
import { SHOTS, TOTAL, camForShot, subjectAt, foregroundFor, DIST, MAX_PUSH, FOV } from "../src/videos/telur/story";
import type { V3 } from "../src/videos/telur/layout";

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const tanH = Math.tan((FOV / 2) * Math.PI / 180), asp = 9 / 16;

function project(c: ReturnType<typeof camForShot>, q: V3) {
  const f = norm(sub(c.look, c.pos));
  const r0 = norm(cross(f, [0, 1, 0]));
  const u0 = cross(r0, f);
  const cs = Math.cos(c.roll), sn = Math.sin(c.roll);
  const r: V3 = [r0[0] * cs + u0[0] * sn, r0[1] * cs + u0[1] * sn, r0[2] * cs + u0[2] * sn];
  const u: V3 = [-r0[0] * sn + u0[0] * cs, -r0[1] * sn + u0[1] * cs, -r0[2] * sn + u0[2] * cs];
  const v = sub(q, c.pos), z = dot(v, f);
  return { x: dot(v, r) / (z * tanH * asp), y: dot(v, u) / (z * tanH), z };
}

let bad = 0;
const fail = (m: string) => { bad++; console.log("  GAGAL " + m); };
let prevB = 0;
SHOTS.forEach((s, i) => {
  console.log(`#${s.id} ${s.cls} f${s.a}-${s.b} ${s.place}/${s.light}`);
  if (s.a !== prevB) fail(`frame tidak menyambung: ${s.a} != ${prevB}`);
  prevB = s.b;
  if (s.push > MAX_PUSH + 1e-9) fail(`push ${s.push} > 8%`);
  const d0 = camForShot(i, s.a, false), d1 = camForShot(i, s.b, false);
  const dist = (c: typeof d0) => Math.hypot(...sub(c.look, c.pos));
  if (dist(d1) < DIST[s.cls] - 1e-6) fail(`jarak akhir ${dist(d1).toFixed(2)} < ${DIST[s.cls]}`);
  const pushReal = 1 - dist(d1) / dist(d0);
  if (pushReal > MAX_PUSH + 1e-6) fail(`push nyata ${(pushReal * 100).toFixed(1)}%`);
  if (Math.abs(d1.roll) > 0.06) fail("roll > 3.4 derajat");
  let minDist = 1e9;
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const c = camForShot(i, s.a + t * (s.b - s.a), false);
    for (const sj of s.subjects) {
      if (sj.win && (t < sj.win[0] || t > sj.win[1])) continue;
      const p = subjectAt(sj, t);
      const dd = Math.hypot(...sub(p, c.pos));
      if (!["egg", "eggGrid", "heap", "crowd"].includes(sj.who) || sj.who === "crowd") minDist = Math.min(minDist, dd);
      const foot = project(c, [p[0], p[1], p[2]]);
      const top = project(c, [p[0], p[1] + sj.h, p[2]]);
      const xl = project(c, [p[0] - sj.w, p[1] + sj.h * 0.5, p[2]]).x;
      const xr = project(c, [p[0] + sj.w, p[1] + sj.h * 0.5, p[2]]).x;
      const tag = `${sj.who}@t${t}`;
      if (Math.min(xl, xr) < -0.8 || Math.max(xl, xr) > 0.8) fail(`${tag} keluar lebar aman x=[${xl.toFixed(2)},${xr.toFixed(2)}]`);
      if (top.y > 0.8) fail(`${tag} kepala < 10% dari tepi atas (y=${top.y.toFixed(2)})`);
      if (foot.y < -0.7) fail(`${tag} kaki < 15% dari tepi bawah (y=${foot.y.toFixed(2)})`);
    }
  }
  if (minDist < 6 - 1e-6) fail(`subjek terdekat ${minDist.toFixed(2)} m < 6 m`);
  // kecepatan kamera di layar @720p
  let maxPx = 0;
  for (let f = s.a; f < s.b; f++) {
    const a = camForShot(i, f, false), b = camForShot(i, f + 1, false);
    const w = 2 * tanH * asp * Math.hypot(...sub(a.look, a.pos));
    maxPx = Math.max(maxPx, (Math.hypot(...sub(b.look, a.look)) / w) * 720);
  }
  if (maxPx > 25) fail(`kamera ${maxPx.toFixed(1)} px/f > 25`);
  const fg = foregroundFor(i);
  if (fg) {
    const c = camForShot(i, s.a + (s.b - s.a) / 2, false);
    const dd = Math.hypot(...sub(fg.pos, c.pos));
    if (dd < 2) fail(`properti latar ${dd.toFixed(1)} m < 2 m`);
  }
  console.log(`  ok? minDist=${minDist.toFixed(2)} push=${(pushReal * 100).toFixed(1)}% maxpx/f=${maxPx.toFixed(1)}${fg ? " fg=" + fg.prop : ""}`);
});
if (prevB !== TOTAL) fail(`total ${prevB} != ${TOTAL}`);
console.log(bad ? `\n${bad} PELANGGARAN` : "\nSEMUA LOLOS");
process.exit(bad ? 1 : 0);
