import {
  Color,
  CircleGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  BackSide,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildWorld, cullForCamera, makeProp, setShutters, type PropName, type World } from "./build";
import { Cast } from "./cast";
import { applyCardLight, CARD } from "./cardshade";
import { createPostChain, type PostChain } from "./grade";
import { LAYER_SKY } from "./ink";
import { LIGHTS, LOOK, sunDirection, type LightId } from "./lights";
import type { Place } from "./layout";
import { SHARED, makeUnlit, applyLight } from "./shade";
import { FOV, HEIGHT_PX, SHOTS, TOTAL, W, camForShot, foregroundFor, skyState, subjectAt, xfadeAt } from "./story";

const v3 = (a: [number, number, number]) => new Vector3(a[0], a[1], a[2]);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ------------------------------------------------------------------ *
 *  Warna langit adegan 8: siang -> senja -> malam -> senja -> siang   *
 *  night (0..0.9) dari skyState(frame). Kabut = warna horizon.        *
 * ------------------------------------------------------------------ */
const DUSK = { top: new Color("#5a4a8c"), hor: new Color("#f08a5a") };
const NIGHT = { top: new Color("#0b1636"), hor: new Color("#25305e") };

export function skyColors(id: LightId, night: number): { top: Color; hor: Color; glow: number } {
  const top = new Color(LOOK[id].top);
  const hor = new Color(LOOK[id].horizon);
  const n = clamp01(night / 0.9);
  const glow = Math.sin(Math.PI * n) * 0.9; // puncak senja di tengah transisi
  top.lerp(DUSK.top, glow * 0.7).lerp(NIGHT.top, n);
  hor.lerp(DUSK.hor, glow).lerp(NIGHT.hor, n * n);
  return { top, hor, glow };
}

/* ------------------------------------------------------------------ *
 *  Langit: kubah gradasi, cakram matahari/bulan (HDR -> bloom), awan   *
 * ------------------------------------------------------------------ */
const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const DOME_FRAG = /* glsl */ `
uniform vec3 uTop, uHor, uGlowCol, uSunDir;
uniform float uGlow;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float e = max(d.y, 0.0);
  vec3 c = mix(uHor, uTop, smoothstep(0.0, 0.75, e));
  c += uGlowCol * uGlow * pow(max(dot(d, normalize(uSunDir)), 0.0), 6.0);
  gl_FragColor = vec4(c, 1.0);
}`;

class Sky {
  private dome: Mesh;
  private sun: Mesh;
  private moon: Mesh;
  private clouds = new Group();
  private cloudMat = makeUnlit("#ffffff", 1, false);
  private sunMat = makeUnlit("#fff3c8", 2.6, false);
  private moonMat = makeUnlit("#f4f1e6", 1.3, false);
  private domeMat: ShaderMaterial;

  constructor(scene: Scene) {
    this.domeMat = new ShaderMaterial({
      uniforms: {
        uTop: { value: new Color() },
        uHor: { value: new Color() },
        uGlowCol: { value: new Color("#ffb070") },
        uSunDir: { value: new Vector3(0, 0.3, -1) },
        uGlow: { value: 0 },
      },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new Mesh(new SphereGeometry(900, 32, 16), this.domeMat);
    this.dome.layers.set(LAYER_SKY);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;

    const disc = new CircleGeometry(1, 40);
    this.sun = new Mesh(disc, this.sunMat);
    this.moon = new Mesh(disc, this.moonMat);
    [this.sun, this.moon].forEach((m, i) => {
      m.layers.set(LAYER_SKY);
      m.renderOrder = -4;
      m.frustumCulled = false;
      m.scale.setScalar(i === 0 ? 31 : 24);
    });

    // awan datar: 5 bola gepeng digabung, 9 awan mengelilingi kamera
    const parts = [];
    for (let i = 0; i < 5; i++) {
      const g = new SphereGeometry(1, 12, 8);
      g.scale(10 + (i % 3) * 5, 5 + (i % 2) * 2, 8);
      g.translate((i - 2) * 11, (i % 2) * 2.5, (i % 3) * 3);
      parts.push(g);
    }
    const cloudGeo = mergeGeometries(parts, false) as NonNullable<ReturnType<typeof mergeGeometries>>;
    for (let i = 0; i < 9; i++) {
      const m = new Mesh(cloudGeo, this.cloudMat);
      const a = (i / 9) * Math.PI * 2 + 0.4;
      const r = 420 + (i % 3) * 90;
      m.position.set(Math.cos(a) * r, 95 + (i % 4) * 22, Math.sin(a) * r);
      m.rotation.y = -a;
      m.scale.setScalar(1.2 + (i % 3) * 0.4);
      m.layers.set(LAYER_SKY);
      m.renderOrder = -6;
      m.frustumCulled = false;
      this.clouds.add(m);
    }
    this.clouds.layers.set(LAYER_SKY);
    scene.add(this.dome, this.sun, this.moon, this.clouds);
  }

  /**
   * Perbarui langit untuk adegan ini. Adegan 8: warna dan benda langit mengikuti skyState(frame)
   * dan kabut diganti ke warna horizon campuran (kontrak dengan fog di shade.ts).
   */
  update(id: LightId, pos: Vector3, look: Vector3, F: number, shotId: number, sunDir: Vector3): void {
    let night = 0;
    const sk = shotId === 8 ? skyState(F) : null;
    if (sk) night = sk.night;
    const col = skyColors(id, night);
    const u = this.domeMat.uniforms;
    u.uTop.value.copy(col.top);
    u.uHor.value.copy(col.hor);
    u.uGlow.value = id === "golden" ? 0.55 : col.glow;
    u.uSunDir.value.copy(sunDir);
    this.dome.position.copy(pos);
    this.clouds.position.set(pos.x, 0, pos.z);
    this.cloudMat.uniforms.uColor.value.set(LOOK[id].cloud).multiplyScalar(1 - 0.78 * night);

    const yaw = Math.atan2(look.x - pos.x, look.z - pos.z);
    const place = (m: Mesh, az: number, el: number) => {
      const A = yaw + (az * Math.PI) / 180;
      const e = (el * Math.PI) / 180;
      m.position.set(pos.x + 800 * Math.cos(e) * Math.sin(A), pos.y + 800 * Math.sin(e), pos.z + 800 * Math.cos(e) * Math.cos(A));
      m.lookAt(pos);
    };

    this.sun.visible = this.moon.visible = false;
    if (sk) {
      if (sk.sun.on) {
        this.sun.visible = true;
        place(this.sun, sk.sun.az, sk.sun.el);
        this.sunMat.uniforms.uColor.value.set("#ff8a4a").lerp(new Color("#fff3c8"), clamp01(sk.sun.el / 12));
        this.sunMat.uniforms.uPower.value = lerp(1.8, 2.6, clamp01(sk.sun.el / 12));
      }
      if (sk.moon.on) {
        this.moon.visible = true;
        place(this.moon, sk.moon.az, sk.moon.el);
      }
    } else if (id === "golden" && LIGHTS.golden.sunDisc) {
      // matahari rendah di belakang adegan (kontra-cahaya)
      this.sun.visible = true;
      const A = sunDir;
      this.sun.position.set(pos.x + A.x * 800, pos.y + A.y * 800, pos.z + A.z * 800);
      this.sun.lookAt(pos);
      this.sunMat.uniforms.uColor.value.set(LIGHTS.golden.sunDisc);
      this.sunMat.uniforms.uPower.value = LIGHTS.golden.sunDiscPower;
    }
  }
}

/* ------------------------------------------------------------------ *
 *  Panggung                                                           *
 * ------------------------------------------------------------------ */
export type Stage = { render(frame: number): void; dispose(): void };

/** Daun jendela rumah: terbuka di adegan 1-3, ditutup suami di adegan 4 (t 0,55-0,72), tertutup sesudahnya. */
function shutterOpen(shotId: number, t: number): number {
  if (shotId <= 3) return 1;
  if (shotId === 4) return 1 - clamp01((t - 0.55) / 0.17);
  return 0;
}

export function createStage(canvas: HTMLCanvasElement, dpr: number): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, HEIGHT_PX, false);
  renderer.setClearColor(0x000000, 1);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, W / HEIGHT_PX, 0.1, 2500);
  const world: World = buildWorld();
  scene.add(world.root);
  const sky = new Sky(scene);
  const cast = new Cast(scene);

  const props = new Map<PropName, Mesh>();
  (["jar", "basket", "crate", "sack"] as PropName[]).forEach((n) => {
    const m = makeProp(n);
    m.visible = false;
    scene.add(m);
    props.set(n, m);
  });

  const chain: PostChain = createPostChain(renderer, scene, camera, Math.round(W * dpr), Math.round(HEIGHT_PX * dpr));

  const renderScene = (i: number, F: number): void => {
    const s = SHOTS[i];
    const t = clamp01((F - s.a) / (s.b - s.a));
    const cam = camForShot(i, F, true);
    const c0 = camForShot(i, s.a, false); // matahari dibekukan per adegan, relatif kamera awal
    const pos = v3(cam.pos);
    const look = v3(cam.look);

    // lokasi aktif
    (Object.keys(world.places) as Place[]).forEach((p) => (world.places[p].visible = p === s.place));

    // cahaya: dibekukan per adegan
    applyLight(s.light, v3(c0.pos), v3(c0.look));
    applyCardLight(s.light, v3(c0.pos), v3(c0.look));
    const sunDir = sunDirection(s.light, v3(c0.pos), v3(c0.look));

    // adegan 8: langit, kabut, dan cahaya mengikuti skyState(frame)
    if (s.id === 8) {
      const sk = skyState(F);
      const col = skyColors(s.light, sk.night);
      SHARED.uFogColor.value.copy(col.hor); // fog = warna horizon campuran
      SHARED.uHazeAmt.value *= 1 - sk.night;
      const n = sk.night / 0.9;
      SHARED.uLit.value.multiply(new Vector3(lerp(1, 0.45, n), lerp(1, 0.5, n), lerp(1, 0.78, n)));
      SHARED.uShade.value.multiplyScalar(1 - 0.35 * n);
      CARD.uTint.value.multiply(new Vector3(lerp(1, 0.6, n), lerp(1, 0.64, n), lerp(1, 0.86, n)));
    }

    // kamera
    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    camera.rotateZ(cam.roll);
    camera.updateMatrixWorld(true);

    sky.update(s.light, pos, look, F, s.id, sunDir);
    if (s.place === "house") setShutters(world, shutterOpen(s.id, t));

    // properti latar depan (1/3 adegan)
    props.forEach((m) => (m.visible = false));
    const fg = foregroundFor(i);
    if (fg) {
      const m = props.get(fg.prop as PropName);
      if (m) {
        m.visible = true;
        m.position.set(fg.pos[0], fg.pos[1], fg.pos[2]);
        m.rotation.y = fg.ry;
      }
    }

    cast.update(i, F, pos);

    // penyingkir penghalang garis pandang
    const targets: Vector3[] = [];
    for (const sub of s.subjects) {
      const q = subjectAt(sub, t);
      targets.push(new Vector3(q[0], q[1] + 0.3, q[2]), new Vector3(q[0], q[1] + sub.h * 0.9, q[2]));
    }
    cullForCamera(world, pos, targets);

    chain.setCamera(camera);
    chain.setGrade(s.light);
    chain.lens.set({ cInf: cam.cInf, focus: cam.focus, range: cam.range });
  };

  return {
    render(frame: number) {
      const F = Math.max(0, Math.min(TOTAL - 1, Math.floor(frame)));
      const cur = SHOTS.findIndex((s) => F >= s.a && F < s.b);
      const xf = xfadeAt(F);
      if (xf && xf.prev >= 0) {
        renderScene(xf.prev, F); // adegan lama tetap berjalan selama crossfade
        const prevTex = chain.renderOffscreen();
        renderScene(cur, F);
        chain.setBlend(xf.mix, prevTex, 0);
      } else {
        renderScene(cur, F);
        chain.setBlend(0, null, 0);
      }
      chain.render();
    },
    dispose() {
      cast.dispose();
      chain.dispose();
      renderer.dispose();
    },
  };
}
