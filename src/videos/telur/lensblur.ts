import { ShaderMaterial, Vector2, type Texture, type WebGLRenderTarget, type WebGLRenderer } from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

/**
 * Lens blur dua pass (pre -> main), setelah tinta:
 *  - pre : membaca kedalaman dari buffer InkPass dan menulis CoC bertanda ke alfa
 *          (negatif = lebih dekat dari fokus, positif = lebih jauh).
 *  - main: gather cakram (spiral sudut emas), dengan aturan agar latar tidak "bocor" ke karakter yang tajam.
 * Fokus TERKUNCI pada karakter: focus = jarak kamera ke titik fokus adegan (dofAt di story.ts).
 * Semua piksel diskalakan tinggi/1920 (cInf diberikan pada 1080x1920).
 */

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}`;

const PRE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tData;
uniform float uFocus, uRange, uCInf; // uCInf dalam piksel keluaran
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float d = max(texture2D(tData, vUv).a * 1000.0, 0.1);
  // zona fokus selebar uRange (karakter pipih tetap tajam seluruhnya)
  float dz = max(abs(d - uFocus) - uRange, 0.0);
  float de = uFocus + sign(d - uFocus) * dz;
  float k = (de >= uFocus) ? (1.0 - uFocus / de) : -(uFocus / max(de, 0.1) - 1.0) * 0.6;
  float coc = clamp(k * uCInf, -1.4 * uCInf, uCInf);
  gl_FragColor = vec4(c.rgb, coc);
}`;

const MAIN_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uMaxR;
varying vec2 vUv;
const int TAPS = 40;
const float GA = 2.39996323;
void main() {
  vec4 c0 = texture2D(tDiffuse, vUv);
  float cc = abs(c0.a);
  vec2 px = 1.0 / uRes;
  vec3 acc = c0.rgb;
  float wsum = 1.0;
  for (int i = 1; i <= TAPS; i++) {
    float fi = float(i);
    float r = sqrt(fi / float(TAPS)) * uMaxR;
    float a = fi * GA;
    vec4 s = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * px);
    float ct = s.a;
    float w;
    if (ct < 0.0) {
      w = clamp(-ct - r + 1.0, 0.0, 1.0);          // latar-depan menyebar menutupi segalanya
    } else {
      w = clamp(min(ct, cc) - r + 1.0, 0.0, 1.0);  // latar hanya mengisi piksel yang ikut buram
    }
    acc += s.rgb * w;
    wsum += w;
  }
  gl_FragColor = vec4(acc / wsum, 1.0);
}`;

export type LensParams = {
  /** cInf pada 1080x1920, piksel. 0 = mati (shot lebar/isometrik tetap tajam). */
  cInf: number;
  /** jarak (m) kamera -> titik fokus pada mata karakter depan */
  focus: number;
  /** setengah lebar zona fokus (m) */
  range?: number;
};

class LensPre extends Pass {
  dataTexture: Texture | null = null;
  private mat: ShaderMaterial;
  private quad: FullScreenQuad;
  constructor() {
    super();
    this.needsSwap = true;
    this.mat = new ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tData: { value: null },
        uFocus: { value: 8 },
        uRange: { value: 0.8 },
        uCInf: { value: 10 },
      },
      vertexShader: VERT,
      fragmentShader: PRE_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  get uniforms() {
    return this.mat.uniforms;
  }
  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void {
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    this.mat.uniforms.tData.value = this.dataTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose(): void {
    this.mat.dispose();
    this.quad.dispose();
  }
}

class LensMain extends Pass {
  private mat: ShaderMaterial;
  private quad: FullScreenQuad;
  constructor() {
    super();
    this.needsSwap = true;
    this.mat = new ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uRes: { value: new Vector2(1080, 1920) }, uMaxR: { value: 14 } },
      vertexShader: VERT,
      fragmentShader: MAIN_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  get uniforms() {
    return this.mat.uniforms;
  }
  setSize(width: number, height: number): void {
    this.mat.uniforms.uRes.value.set(width, height);
  }
  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void {
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose(): void {
    this.mat.dispose();
    this.quad.dispose();
  }
}

export class LensBlur {
  readonly pre = new LensPre();
  readonly main = new LensMain();
  private scale = 1;

  /** [pre, main] untuk ditambahkan berurutan ke EffectComposer. */
  get passes(): Pass[] {
    return [this.pre, this.main];
  }

  /** Peta kedalaman dari InkPass.dataTexture. */
  setData(t: Texture): void {
    this.pre.dataTexture = t;
  }

  /** Skala piksel = tinggi keluaran / 1920. Dipanggil dari rantai pasca-proses saat ukuran berubah. */
  setScale(s: number): void {
    this.scale = s;
  }

  /** Atur DOF untuk frame ini. cInf <= 0.01 mematikan kedua pass (tajam, tanpa biaya). */
  set(p: LensParams): void {
    const on = p.cInf > 0.01;
    this.pre.enabled = on;
    this.main.enabled = on;
    if (!on) return;
    const px = p.cInf * this.scale;
    this.pre.uniforms.uFocus.value = Math.max(p.focus, 0.5);
    this.pre.uniforms.uRange.value = p.range ?? 0.8;
    this.pre.uniforms.uCInf.value = px;
    this.main.uniforms.uMaxR.value = Math.max(1, px * 1.4);
  }

  dispose(): void {
    this.pre.dispose();
    this.main.dispose();
  }
}
