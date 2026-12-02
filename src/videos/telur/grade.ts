import {
  HalfFloatType,
  NeutralToneMapping,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { InkPass } from "./ink";
import { LensBlur } from "./lensblur";
import type { LightId } from "./lights";

/**
 * Bloom hangat: hanya pada emisif HDR (ambang 1,0). UnrealBloomPass memakai 5 level mip (bukan 6 seperti
 * versi jembatan, selisih tidak terlihat); tiap level diberi tint hangat.
 */
export const BLOOM = { threshold: 1.0, strength: 0.5, radius: 0.6, tint: [1.0, 0.86, 0.66] as [number, number, number] };

export type GradeParams = {
  contrast: number;
  sat: number;
  vignette: number;
  shadowTint: [number, number, number];
  shadowMix: number;
  highTint: [number, number, number];
  highMix: number;
};

/** Grading akhir di ruang sRGB (setelah tone map NEUTRAL). Siang median luma ~0,57; emas ungu di bayangan, persik di terang. */
export const GRADES: Record<LightId, GradeParams> = {
  day: { contrast: 1.06, sat: 1.03, vignette: 0.1, shadowTint: [0.9, 0.95, 1.12], shadowMix: 0.1, highTint: [1.04, 1.0, 0.94], highMix: 0.08 },
  golden: { contrast: 1.08, sat: 1.08, vignette: 0.16, shadowTint: [0.82, 0.78, 1.18], shadowMix: 0.18, highTint: [1.1, 0.96, 0.8], highMix: 0.16 },
};

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as Texture | null },
    tPrev: { value: null as Texture | null },
    uMix: { value: 0 }, // bobot frame adegan sebelumnya (crossfade); 0 = hanya adegan sekarang
    uFlash: { value: 0 }, // kilat putih aditif
    uContrast: { value: 1.06 },
    uSat: { value: 1.03 },
    uVig: { value: 0.1 },
    uShadowTint: { value: new Vector3(0.9, 0.95, 1.12) },
    uShadowMix: { value: 0.1 },
    uHighTint: { value: new Vector3(1.04, 1.0, 0.94) },
    uHighMix: { value: 0.08 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tPrev;
    uniform float uMix, uFlash, uContrast, uSat, uVig, uShadowMix, uHighMix;
    uniform vec3 uShadowTint, uHighTint;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = (c - 0.5) * uContrast + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c * uShadowTint, uShadowMix * (1.0 - smoothstep(0.0, 0.5, l)));
      c = mix(c, c * uHighTint, uHighMix * smoothstep(0.45, 0.95, l));
      vec2 q = (vUv - 0.5) * vec2(1.0, 0.75);
      c *= 1.0 - uVig * smoothstep(0.35, 0.95, length(q) * 1.6);
      vec3 p = texture2D(tPrev, vUv).rgb;
      c = mix(c, p, uMix);               // crossfade: frame sebelumnya sudah ter-grade di rantai lain
      c += vec3(uFlash);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export type PostChain = {
  composer: EffectComposer;
  renderPass: RenderPass;
  ink: InkPass;
  lens: LensBlur;
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  setCamera(camera: Camera): void;
  setGrade(id: LightId): void;
  /** mix = bobot adegan sebelumnya (0..1); prev = tekstur dari renderOffscreen() rantai lain; flash 0..1 */
  setBlend(mix: number, prev: Texture | null, flash?: number): void;
  /** Render ke layar/kanvas. */
  render(): void;
  /** Render ke buffer luar layar dan kembalikan hasilnya (sudah ter-grade). Untuk crossfade antar adegan. */
  renderOffscreen(): Texture;
  setSize(width: number, height: number): void;
  dispose(): void;
};

/**
 * Urutan rantai (SKILL.md): ink -> lens pre -> lens main -> bloom -> tone map NEUTRAL -> grade, MSAA 4.
 * width/height = ukuran buffer piksel sebenarnya (setelah dpr / --scale).
 */
export function createPostChain(renderer: WebGLRenderer, scene: Scene, camera: Camera, width: number, height: number): PostChain {
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;

  const rt = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples: 4 });
  // salinan hasil rantai untuk crossfade (buffer composer akan tertimpa render berikutnya)
  const copyRT = new WebGLRenderTarget(width, height, { depthBuffer: false });
  const copyQuad = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: { tDiffuse: { value: null as Texture | null } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }",
      fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }",
      depthTest: false,
      depthWrite: false,
    }),
  );
  const composer = new EffectComposer(renderer, rt);

  const renderPass = new RenderPass(scene, camera);
  const ink = new InkPass(scene, camera);
  const lens = new LensBlur();
  lens.setData(ink.dataTexture);
  const bloom = new UnrealBloomPass(new Vector2(width, height), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  bloom.bloomTintColors.forEach((v) => v.set(...BLOOM.tint)); // tint hangat per level mip
  const output = new OutputPass();
  const grade = new ShaderPass(GRADE_SHADER);

  composer.addPass(renderPass);
  composer.addPass(ink);
  lens.passes.forEach((p) => composer.addPass(p));
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(grade);

  const prepareCamera = (cam: Camera) => cam.layers.enableAll(); // WORLD, NOINK, SKY, DECAL
  prepareCamera(camera);
  lens.setScale(height / 1920);

  const chain: PostChain = {
    composer,
    renderPass,
    ink,
    lens,
    bloom,
    grade,
    setCamera(cam) {
      prepareCamera(cam);
      renderPass.camera = cam;
      ink.camera = cam;
    },
    setGrade(id) {
      const g = GRADES[id];
      const u = grade.uniforms;
      u.uContrast.value = g.contrast;
      u.uSat.value = g.sat;
      u.uVig.value = g.vignette;
      u.uShadowTint.value.set(...g.shadowTint);
      u.uShadowMix.value = g.shadowMix;
      u.uHighTint.value.set(...g.highTint);
      u.uHighMix.value = g.highMix;
    },
    setBlend(mix, prev, flash = 0) {
      grade.uniforms.uMix.value = prev ? mix : 0;
      grade.uniforms.tPrev.value = prev;
      grade.uniforms.uFlash.value = flash;
    },
    render() {
      composer.renderToScreen = true;
      composer.render();
    },
    renderOffscreen() {
      composer.renderToScreen = false;
      composer.render();
      composer.renderToScreen = true;
      // pass terakhir menulis ke writeBuffer lalu ditukar: hasil ada di readBuffer; salin sebelum tertimpa
      (copyQuad.material as ShaderMaterial).uniforms.tDiffuse.value = composer.readBuffer.texture;
      renderer.setRenderTarget(copyRT);
      copyQuad.render(renderer);
      renderer.setRenderTarget(null);
      return copyRT.texture;
    },
    setSize(w, h) {
      composer.setSize(w, h);
      copyRT.setSize(w, h);
      lens.setScale(h / 1920);
    },
    dispose() {
      composer.dispose();
      ink.dispose();
      lens.dispose();
      bloom.dispose();
      output.dispose();
      rt.dispose();
      copyRT.dispose();
      copyQuad.dispose();
    },
  };
  chain.setGrade("day");
  return chain;
}
