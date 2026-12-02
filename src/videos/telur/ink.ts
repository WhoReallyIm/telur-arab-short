import {
  Color,
  HalfFloatType,
  NearestFilter,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Mesh,
  type Scene,
  type WebGLRenderer,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { SHARED } from "./shade";

/**
 * Layer kontrak antar-file (cast.ts, world.ts, build.ts membacanya):
 *   WORLD  0  geometri dunia, diberi garis tinta
 *   NOINK  1  kartu karakter (membawa tinta plum sendiri; hanya menutup/occlude garis dunia)
 *   SKY    2  kubah langit, matahari/bulan (tidak pernah diberi tinta)
 *   DECAL  3  bayangan datar di lantai (tidak menulis normal/kedalaman)
 */
export const LAYER_WORLD = 0;
export const NOINK = 1;
export const LAYER_SKY = 2;
export const LAYER_DECAL = 3;

/** Nilai look (dari SKILL.md, pada 1080x1920): 5,1 px dekat (6 m) -> 3,3 px jauh (90 m). */
export const INK_LOOK = {
  color: "#030303",
  wNear: 5.1,
  wFar: 3.3,
  dNear: 6,
  dFar: 90,
  inkFar: 160, // di atas jarak ini tidak ada garis (horizon tanpa garis)
  depthJump: 0.01, // lompatan kedalaman 1%
  creaseDeg: 35,
  creaseK: 0.8, // garis lipatan 0,8x lebih tipis
};

const DATA_VERT = /* glsl */ `
varying vec3 vN;
varying float vD;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vD = -mv.z;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * mv;
}`;

// Normal dunia (xyz*0.5+0.5) + kedalaman/1000 di alfa. Langit = alfa 1 (hasil clear).
const NORMAL_FRAG = /* glsl */ `
varying vec3 vN;
varying float vD;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  gl_FragColor = vec4(n * 0.5 + 0.5, vD / 1000.0);
}`;

// Kartu: rgb = 0 sebagai penanda "kartu", kedalaman tetap ditulis supaya menutup garis dunia di belakangnya.
const MASK_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
varying float vD;
varying vec2 vUv;
varying vec3 vN;
void main() {
  if (uHasMap > 0.5 && texture2D(uMap, vUv).a < 0.5) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, vD / 1000.0);
}`;

const COMPOSITE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tData;
uniform vec2 uRes;
uniform float uScale, uWNear, uWFar, uDNear, uDFar, uInkFar, uDepthJump, uCreaseCos, uCreaseK;
uniform vec3 uInk, uFogColor;
varying vec2 vUv;

struct S { vec3 n; float d; bool card; bool sky; };

S fetchS(vec2 uv) {
  vec4 t = texture2D(tData, uv);
  S s;
  s.d = t.a * 1000.0;
  s.sky = t.a >= 0.999;
  s.card = (!s.sky) && dot(t.rgb, t.rgb) < 1e-4;
  s.n = normalize(t.rgb * 2.0 - 1.0);
  return s;
}

// Siluet: piksel LEBIH DEKAT daripada rata-rata dua tetangga berlawanan (turunan kedua kedalaman,
// jadi bidang miring/lantai tidak ikut terkena). Garis jatuh di dalam benda yang lebih dekat.
float silhouette(S s0, vec2 o) {
  S a = fetchS(vUv + o);
  S b = fetchS(vUv - o);
  float da = a.card ? s0.d : a.d;
  float db = b.card ? s0.d : b.d;
  float sd = (da + db - 2.0 * s0.d) / s0.d;
  return smoothstep(uDepthJump * 0.5, uDepthJump, sd);
}

// Lipatan normal: bukan pada pertemuan dinding/lantai (salah satu normal menghadap atas).
float creaseOne(S s0, S n) {
  if (n.card || n.sky) return 0.0;
  if (abs(n.d - s0.d) > 0.04 * s0.d + 0.03) return 0.0;
  if (max(s0.n.y, n.n.y) > 0.9) return 0.0;
  return step(dot(s0.n, n.n), uCreaseCos);
}

void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  S s0 = fetchS(vUv);
  if (s0.card || s0.sky || s0.d > uInkFar) { gl_FragColor = c; return; }

  float tt = clamp((s0.d - uDNear) / (uDFar - uDNear), 0.0, 1.0);
  float w = mix(uWNear, uWFar, tt) * uScale; // lebar garis dalam piksel keluaran
  vec2 px = 1.0 / uRes;

  float ink = 0.0;
  vec2 d0 = vec2(1.0, 0.0), d1 = vec2(0.0, 1.0), d2 = vec2(0.7071, 0.7071), d3 = vec2(0.7071, -0.7071);
  for (int k = 0; k < 2; k++) {
    float r = (k == 0) ? w : w * 0.5;
    ink = max(ink, silhouette(s0, d0 * r * px));
    ink = max(ink, silhouette(s0, d1 * r * px));
    ink = max(ink, silhouette(s0, d2 * r * px));
    ink = max(ink, silhouette(s0, d3 * r * px));
  }

  // lipatan: radius 0,4 w di kedua sisi => total ~0,8 w
  vec2 o = vec2(w * 0.4 * uCreaseK / 0.8) * px;
  float cr = 0.0;
  cr = max(cr, creaseOne(s0, fetchS(vUv + vec2(o.x, 0.0))));
  cr = max(cr, creaseOne(s0, fetchS(vUv - vec2(o.x, 0.0))));
  cr = max(cr, creaseOne(s0, fetchS(vUv + vec2(0.0, o.y))));
  cr = max(cr, creaseOne(s0, fetchS(vUv - vec2(0.0, o.y))));
  ink = max(ink, cr);

  vec3 inkCol = mix(uInk, uFogColor, 0.3 * smoothstep(60.0, uInkFar, s0.d)); // tint kabut hanya di jauh
  gl_FragColor = vec4(mix(c.rgb, inkCol, ink), 1.0);
}`;

/**
 * Pass tinta SENDIRI (sebelum lens blur; tinta di pass efek yang sama dengan DOF akan tertimpa).
 * Membangun buffer normal+kedalaman (float setengah) lalu menggambar garis di atas warna.
 * Buffer itu dipakai ulang oleh LensBlur sebagai peta kedalaman: lihat dataTexture.
 */
export class InkPass extends Pass {
  scene: Scene;
  camera: Camera;
  readonly rt: WebGLRenderTarget;
  private normalMat: ShaderMaterial;
  private masks = new WeakMap<Material, ShaderMaterial>();
  private plainMask: ShaderMaterial;
  private quad: FullScreenQuad;
  private mat: ShaderMaterial;

  constructor(scene: Scene, camera: Camera) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = true;
    this.rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true });
    this.normalMat = new ShaderMaterial({ vertexShader: DATA_VERT, fragmentShader: NORMAL_FRAG, side: 2 });
    this.plainMask = this.makeMask(null);
    const L = INK_LOOK;
    this.mat = new ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tData: { value: this.rt.texture },
        uRes: { value: new Vector2(1080, 1920) },
        uScale: { value: 1 },
        uWNear: { value: L.wNear },
        uWFar: { value: L.wFar },
        uDNear: { value: L.dNear },
        uDFar: { value: L.dFar },
        uInkFar: { value: L.inkFar },
        uDepthJump: { value: L.depthJump },
        uCreaseCos: { value: Math.cos((L.creaseDeg * Math.PI) / 180) },
        uCreaseK: { value: L.creaseK },
        uInk: { value: new Color(L.color) },
        uFogColor: SHARED.uFogColor,
      },
      vertexShader: COMPOSITE_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  /** Buffer normal(rgb)+kedalaman/1000(a). Langit a=1, kartu rgb=0. */
  get dataTexture() {
    return this.rt.texture;
  }

  setSize(width: number, height: number): void {
    this.rt.setSize(width, height);
    this.mat.uniforms.uRes.value.set(width, height);
    this.mat.uniforms.uScale.value = height / 1920; // semua parameter piksel mengikuti tinggi keluaran / 1920
  }

  private makeMask(map: unknown): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: { uMap: { value: map }, uHasMap: { value: map ? 1 : 0 } },
      vertexShader: DATA_VERT,
      fragmentShader: MASK_FRAG,
      side: 2,
    });
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void {
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevClear = new Color();
    renderer.getClearColor(prevClear);
    const prevAlpha = renderer.getClearAlpha();
    const prevMask = this.camera.layers.mask;
    const prevBg = this.scene.background;
    const prevOverride = this.scene.overrideMaterial;

    this.scene.background = null;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 1); // alfa 1 => "langit" (1000 m)
    renderer.clear(true, true, true);

    // 1) dunia dengan material normal/kedalaman
    this.scene.overrideMaterial = this.normalMat;
    this.camera.layers.set(LAYER_WORLD);
    renderer.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;

    // 2) kartu: topeng potongan, kedalaman bersama (menutup garis dunia di belakang kartu)
    const swapped: Array<[Mesh, Material | Material[]]> = [];
    this.scene.traverseVisible((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.layers.isEnabled(NOINK)) return;
      const orig = m.material as Material;
      let mask = this.masks.get(orig);
      if (!mask) {
        const map = (orig.userData && orig.userData.map) || null;
        mask = map ? this.makeMask(map) : this.plainMask;
        this.masks.set(orig, mask);
      }
      swapped.push([m, m.material]);
      m.material = mask;
    });
    this.camera.layers.set(NOINK);
    renderer.render(this.scene, this.camera);
    swapped.forEach(([m, mat]) => (m.material = mat));

    // 3) gabungkan garis ke warna
    this.camera.layers.mask = prevMask;
    this.scene.background = prevBg;
    this.scene.overrideMaterial = prevOverride;
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
  }

  dispose(): void {
    this.rt.dispose();
    this.normalMat.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}
