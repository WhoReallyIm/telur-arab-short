import { Color, ShaderMaterial, Vector3, type ColorRepresentation, type IUniform } from "three";
import { LIGHTS, sunDirection, type LightId, type V3 } from "./lights";

/**
 * Uniform bersama untuk SEMUA material dunia (toon, unlit, kartu). Diperbarui sekali per adegan lewat applyLight().
 * Kabut = warna horizon; kabut biru jauh hanya siang.
 */
export const SHARED = {
  uSunDir: { value: new Vector3(0.4, 0.8, 0.4) } as IUniform<Vector3>,
  uLit: { value: new Vector3(1.58, 1.5, 1.33) } as IUniform<Vector3>,
  uShade: { value: new Vector3(0.3, 0.29, 0.36) } as IUniform<Vector3>,
  uLift: { value: new Vector3(0.05, 0.06, 0.11) } as IUniform<Vector3>,
  uFogColor: { value: new Color("#b8d0ec") } as IUniform<Color>,
  uFogNear: { value: 25 } as IUniform<number>,
  uFogFar: { value: 300 } as IUniform<number>,
  uHazeColor: { value: new Color("#a9c4ea") } as IUniform<Color>,
  uHazeStart: { value: 60 } as IUniform<number>,
  uHazeAmt: { value: 0.15 } as IUniform<number>,
  uSat: { value: 1.08 } as IUniform<number>,
};

/** Pasang preset cahaya (matahari relatif kamera, dibekukan per adegan). */
export function applyLight(id: LightId, camPos: Vector3, camLook: Vector3): void {
  const P = LIGHTS[id];
  sunDirection(id, camPos, camLook, SHARED.uSunDir.value);
  SHARED.uLit.value.set(...P.lit);
  SHARED.uShade.value.set(...P.shade);
  SHARED.uLift.value.set(...P.lift);
  SHARED.uFogColor.value.set(P.skyHorizon);
  SHARED.uFogNear.value = P.fogNear;
  SHARED.uFogFar.value = P.fogFar;
  SHARED.uHazeColor.value.set(P.hazeColor);
  SHARED.uHazeStart.value = P.hazeStart;
  SHARED.uHazeAmt.value = P.hazeAmount;
  SHARED.uSat.value = P.uSat;
}

/**
 * Albedo yang, saat disinari sisi terang, tampil sebagai warna target.
 * Dipakai build.ts supaya warna yang ditulis di kode = warna yang terlihat di siang hari.
 * Mengembalikan Color linear (maks 1).
 */
export function untone(target: ColorRepresentation, lit: V3 = LIGHTS.day.lit): Color {
  const c = new Color(target);
  c.r = Math.min(1, c.r / lit[0]);
  c.g = Math.min(1, c.g / lit[1]);
  c.b = Math.min(1, c.b / lit[2]);
  return c;
}

const TOON_VERT = /* glsl */ `
varying vec3 vN;
varying float vDepth;
varying vec3 vAlb;
uniform vec3 uColor;
void main() {
  #ifdef USE_COLOR
    vAlb = color;
  #else
    vAlb = uColor;
  #endif
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * mv;
}`;

const FOG_GLSL = /* glsl */ `
vec3 applyFog(vec3 col, float depth) {
  float h = smoothstep(uHazeStart, uFogFar, depth) * uHazeAmt;
  col = mix(col, uHazeColor, h);
  float f = smoothstep(uFogNear, uFogFar, depth);
  return mix(col, uFogColor, f);
}`;

const TOON_FRAG = /* glsl */ `
uniform vec3 uSunDir, uLit, uShade, uLift, uFogColor, uHazeColor;
uniform float uFogNear, uFogFar, uHazeStart, uHazeAmt, uSat;
varying vec3 vN;
varying float vDepth;
varying vec3 vAlb;
${FOG_GLSL}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float ndl = dot(n, normalize(uSunDir));
  float t = smoothstep(-0.03, 0.05, ndl);              // dua tingkat: terang / bayangan
  vec3 col = vAlb * mix(uShade, uLit, t) + uLift * (1.0 - t); // tint dingin hanya di bayangan
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  gl_FragColor = vec4(applyFog(col, vDepth), 1.0);
}`;

export type ToonOpts = { color?: ColorRepresentation; vertexColors?: boolean };

/** Material toon dua tingkat. Dengan vertexColors, atribut `color` berisi albedo linear (lihat untone). */
export function makeToon(opts: ToonOpts = {}): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...SHARED, uColor: { value: untone(opts.color ?? "#ffffff") } },
    vertexShader: TOON_VERT,
    fragmentShader: TOON_FRAG,
    vertexColors: !!opts.vertexColors,
    side: 2, // DoubleSide: dinding tipis, pelepah daun
  });
}

const UNLIT_FRAG = /* glsl */ `
uniform vec3 uFogColor, uHazeColor;
uniform float uFogNear, uFogFar, uHazeStart, uHazeAmt, uPower, uFogOn;
varying vec3 vN;
varying float vDepth;
varying vec3 vAlb;
${FOG_GLSL}
void main() {
  vec3 col = vAlb * uPower;
  gl_FragColor = vec4(mix(col, applyFog(col, vDepth), uFogOn), 1.0);
}`;

/**
 * Material tanpa cahaya (HDR bila power > 1 -> bloom hangat). Untuk api lampu, cakram matahari/bulan.
 * Warna diberikan apa adanya (bukan albedo), jadi sign/lampu tetap terbaca di cahaya samping.
 */
export function makeUnlit(color: ColorRepresentation, power = 1, fog = true): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...SHARED, uColor: { value: new Color(color) }, uPower: { value: power }, uFogOn: { value: fog ? 1 : 0 } },
    vertexShader: TOON_VERT,
    fragmentShader: UNLIT_FRAG,
    side: 2,
  });
}
