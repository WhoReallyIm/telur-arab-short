import {
  CanvasTexture,
  Color,
  LinearFilter,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { LIGHTS, sunDirection, type LightId } from "./lights";
import { SHARED } from "./shade";
import { ADULT_PX, CARD_H, CARD_W, SEAT_Y, SOLE_Y } from "./toon";

/** Skala kartu: 1,7 m = ADULT_PX piksel. Kartu 600x1000 px = 1,275 x 2,125 m. */
export const PX_PER_M = ADULT_PX / 1.7;
export const CARD_M_W = CARD_W / PX_PER_M;
export const CARD_M_H = CARD_H / PX_PER_M;
/** Jarak dari telapak kaki (SOLE_Y) ke tepi bawah kartu. */
export const SOLE_BELOW = (CARD_H - SOLE_Y) / PX_PER_M;
/** Tinggi dudukan yang cocok dengan pose duduk: pinggul di SEAT_Y => dudukan SEAT_H di atas telapak. */
export const SEAT_H = (SOLE_Y - SEAT_Y) / PX_PER_M;

/** Geometri kartu: titik tumpu (0,0,0) = telapak kaki, tepat di tinggi lantai. Kartu menghadap +z. */
export function makeCardGeometry(): PlaneGeometry {
  const g = new PlaneGeometry(CARD_M_W, CARD_M_H);
  g.translate(0, CARD_M_H / 2 - SOLE_BELOW, 0);
  return g;
}

/** Tekstur dari kanvas toon (sRGB, tanpa mipmap, supaya tepi stiker tetap tajam). */
export function makeCardTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  return t;
}

/** Uniform kartu yang berubah per adegan (dibagi semua kartu). */
export const CARD = {
  uTint: { value: new Vector3(1, 1, 1) },
  uSunUV: { value: new Vector2(1, 0) }, // arah matahari di layar (x kanan, y atas)
  uRim: { value: 0 },
  uRimColor: { value: new Vector3(1, 0.78, 0.5) },
};

/** Pengali kartu = campuran bayangan/terang preset, dinormalkan agar wajah ~ 0,93 terang. */
export function applyCardLight(id: LightId, camPos: Vector3, camLook: Vector3): void {
  const P = LIGHTS[id];
  const k = 0.62;
  CARD.uTint.value.set(
    (P.shade[0] + (P.lit[0] - P.shade[0]) * P.cardLit) * k,
    (P.shade[1] + (P.lit[1] - P.shade[1]) * P.cardLit) * k,
    (P.shade[2] + (P.lit[2] - P.shade[2]) * P.cardLit) * k,
  );
  CARD.uRim.value = P.cardRim;
  CARD.uRimColor.value.set(...P.rimColor);
  const sun = sunDirection(id, camPos, camLook);
  const fwd = new Vector3().subVectors(camLook, camPos).normalize();
  const right = new Vector3().crossVectors(fwd, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, fwd).normalize();
  const sx = sun.dot(right);
  const sy = sun.dot(up);
  const len = Math.hypot(sx, sy) || 1;
  CARD.uSunUV.value.set(sx / len, sy / len);
}

const CARD_VERT = /* glsl */ `
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

// Rim: HANYA sisi dalam, kepala/torso saja (uv.y > 0.4). Tidak pernah salinan luar yang digeser (jadi bingkai foto).
const CARD_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uTexel, uSunUV;
uniform vec3 uTint, uRimColor, uFogColor, uHazeColor;
uniform float uRim, uFlip, uFogNear, uFogFar, uHazeStart, uHazeAmt, uSat, uFade;
varying vec2 vUv;
varying float vDepth;
void main() {
  vec2 uv = vec2(mix(vUv.x, 1.0 - vUv.x, uFlip), vUv.y);
  vec4 t = texture2D(uMap, uv);
  if (t.a < 0.02) discard;
  vec3 col = t.rgb * uTint;                              // tanpa emissive: kartu disinari cahaya adegan
  vec2 dir = vec2(uSunUV.x * (1.0 - 2.0 * uFlip), uSunUV.y);
  float a2 = texture2D(uMap, uv + dir * uTexel * 9.0).a;
  float rim = t.a * (1.0 - a2) * smoothstep(0.34, 0.46, uv.y) * uRim;
  col += uRimColor * rim * 0.9;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  float h = smoothstep(uHazeStart, uFogFar, vDepth) * uHazeAmt;
  col = mix(col, uHazeColor, h);
  col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(col, t.a * uFade);
}`;

/**
 * Satu material per kartu (uFlip, uFade dan tekstur milik sendiri).
 * JANGAN membalik kartu dengan scale.x negatif: pakai uFlip supaya rim tetap di sisi yang benar.
 * userData.map dibaca ink.ts untuk membuat topeng potongan (kartu tidak diberi garis tinta dunia).
 */
export function makeCardMaterial(map: CanvasTexture): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: {
      ...SHARED,
      uMap: { value: map },
      uTexel: { value: new Vector2(1 / CARD_W, 1 / CARD_H) },
      uSunUV: CARD.uSunUV,
      uTint: CARD.uTint,
      uRim: CARD.uRim,
      uRimColor: CARD.uRimColor,
      uFlip: { value: 0 },
      uFade: { value: 1 },
    },
    vertexShader: CARD_VERT,
    fragmentShader: CARD_FRAG,
    transparent: false,
    alphaToCoverage: true, // tepi halus lewat MSAA 4, tanpa pengurutan transparansi
    side: 2,
  });
  m.userData.map = map;
  return m;
}

/** Tekstur bayangan lembut (elips gradasi) untuk bayangan kontak dan ekor bayangan. */
export function makeShadowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.7)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * Bayangan datar di lantai. Mesh-nya harus di layer DECAL (ink.ts) agar tidak membuat garis tinta,
 * dan diletakkan ~1 cm di atas permukaan. opacity ~0,5 untuk bayangan kontak.
 */
export function makeShadowMaterial(map: CanvasTexture, opacity = 0.5): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map,
    color: new Color("#1b1230"),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
}
