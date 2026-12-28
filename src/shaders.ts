import * as T from 'three'

export type BatchMaterialKind = 'matte' | 'metal' | 'polymer' | 'fabric' | 'skin' | 'flesh' | 'bone'

export type WorldSurfaceStyle = 'sand' | 'stone' | 'paint' | 'slab' | 'metal' | 'strata'

// Shared desert sun direction (aligned across desert sky, shadow directional light, world shaders, and viewmodel!)
export const SUN_DIRECTION = new T.Vector3(-34, 30, 14).normalize()

let _softwareRenderMode = false
export function setSoftwareRenderMode(v: boolean) {
  _softwareRenderMode = v
}
export function isSoftwareRenderMode() {
  return _softwareRenderMode
}

const GLSL_HASH_NOISE = /* glsl */ `
float osoHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float osoVNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = osoHash31(i);
  float n100 = osoHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = osoHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = osoHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = osoHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = osoHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = osoHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = osoHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float osoFbm3(vec3 p) {
  float v = 0.0;
  float a = 0.55;
  v += a * osoVNoise3(p); p = p * 2.07 + vec3(17.1, 31.7, 11.3); a *= 0.48;
  v += a * osoVNoise3(p); p = p * 2.11 + vec3(9.2, 13.4, 27.8); a *= 0.46;
  v += a * osoVNoise3(p);
  return v;
}
`

/**
 * Inject world-space macro weathering, anti-tiling variation, ground-contact desert dust,
 * sedimentary rock strata, tarmac oil/tar variation, and fine silica/concrete micro-detail
 * directly into Three.js MeshStandardMaterial!
 */
export function enhanceWorldSurfaceMaterial(mat: T.MeshStandardMaterial, style: WorldSurfaceStyle) {
  mat.customProgramCacheKey = () => (_softwareRenderMode ? '' : `oso-world-surface-v1-${style}`)
  mat.onBeforeCompile = (shader) => {
    if (_softwareRenderMode) return

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoWorldPos;
        varying vec3 vOsoWorldNorm;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 osoWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          osoWp = instanceMatrix * osoWp;
        #endif
        osoWp = modelMatrix * osoWp;
        vOsoWorldPos = osoWp.xyz;
        mat3 osoNm = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          osoNm = osoNm * mat3(instanceMatrix);
        #endif
        vOsoWorldNorm = normalize(osoNm * objectNormal);`,
      )

    const styleCode =
      style === 'sand'
        ? /* glsl */ `
          float macro = osoFbm3(wp * vec3(0.055, 0.08, 0.055));
          float mid = osoVNoise3(wp * vec3(0.32, 0.4, 0.32));
          float fine = osoVNoise3(wp * 4.8);
          // Warm dune crest ochre vs cooler reddish-brown windward trough variation (eliminates any tiling!)
          vec3 warmSand = vec3(1.07, 1.02, 0.92);
          vec3 deepOchre = vec3(0.84, 0.75, 0.66);
          diffuseColor.rgb *= mix(deepOchre, warmSand, smoothstep(0.24, 0.82, macro));
          diffuseColor.rgb *= 0.92 + 0.16 * mid;
          // Subtle wind-swept fine ripple luminance contrast
          float ripple = sin(wp.x * 4.2 + wp.z * 2.1 + macro * 6.5) * 0.5 + 0.5;
          diffuseColor.rgb *= 0.965 + 0.07 * ripple;
          osoRoughMod = mix(-0.08, 0.08, fine) - smoothstep(0.86, 0.99, osoHash31(floor(wp * 42.0))) * 0.48;
        `
        : style === 'strata'
          ? /* glsl */ `
            // Stratified desert canyon Navajo sandstone: crisp sedimentary bedding bands, vertical desert varnish & ledge dust
            float warp = osoFbm3(wp * vec3(0.04, 0.055, 0.04)) * 2.8;
            float bandA = sin(wp.y * 1.15 + warp) * 0.5 + 0.5;
            float bandB = sin(wp.y * 3.45 + warp * 1.5 + 1.3) * 0.5 + 0.5;
            float fineBed = sin(wp.y * 9.8 + warp * 2.1) * 0.5 + 0.5;
            float crag = osoFbm3(wp * vec3(0.28, 0.16, 0.28));
            float micro = osoVNoise3(wp * 0.95);
            float vertFace = 1.0 - abs(wn.y);
            float varnish = 0.0;
            if (vertFace > 0.01) {
              varnish = smoothstep(0.54, 0.86, osoFbm3(vec3(wp.x * 0.18, wp.y * 0.028, wp.z * 0.18)));
            }
            vec3 strataLight = vec3(1.12, 0.97, 0.82);
            vec3 strataRust = vec3(0.72, 0.47, 0.34);
            vec3 strataDark = vec3(0.46, 0.34, 0.29);
            float strataMix = smoothstep(0.18, 0.86, bandA * 0.58 + bandB * 0.28 + fineBed * 0.14);
            vec3 rockMod = mix(strataRust, strataLight, strataMix);
            // Dark vertical desert-varnish manganese mineral streaks on sheer vertical cliff faces
            rockMod = mix(rockMod, strataDark, varnish * vertFace * 0.48);
            // Subtle sunlit crag relief contrast
            rockMod *= 0.86 + 0.28 * crag;
            // Warm sand dust settling cleanly on flat caprock plateaus & stepped erosion benches
            float ledgeDust = smoothstep(0.62, 0.9, wn.y) * (0.58 + 0.42 * micro);
            rockMod = mix(rockMod, vec3(1.06, 0.9, 0.72), ledgeDust * 0.56);
            diffuseColor.rgb *= rockMod * (0.9 + 0.2 * micro);
            osoRoughMod = mix(-0.05, 0.14, micro);
          `
          : style === 'stone'
            ? /* glsl */ `
              float macro = osoFbm3(wp * 0.16);
              float fine = osoVNoise3(wp * 3.8);
              // Architectural concrete tonal shifts + vertical rain/grime staining + desert sand base skirting
              diffuseColor.rgb *= 0.88 + 0.24 * macro;
              float vertFace = 1.0 - abs(wn.y);
              float rainGrime = 0.0;
              if (vertFace > 0.01) {
                float streak = osoVNoise3(vec3(wp.x * 0.85, wp.y * 0.16, wp.z * 0.85));
                rainGrime = smoothstep(0.55, 0.88, streak) * vertFace * 0.18;
                diffuseColor.rgb *= (1.0 - rainGrime);
              }
              // Ground-contact wind-blown ochre dust near floor (y < 0.85m)
              float baseDust = (1.0 - smoothstep(0.0, 0.88, max(0.0, wp.y))) * (0.45 + 0.55 * macro);
              float topDust = smoothstep(0.65, 0.92, wn.y) * (0.35 + 0.45 * macro);
              vec3 dustTint = vec3(0.84, 0.67, 0.48);
              diffuseColor.rgb = mix(diffuseColor.rgb, dustTint, clamp((baseDust * 0.46 + topDust * 0.3) * (1.0 - rainGrime), 0.0, 0.52));
              // Slight damp/cavity darkening at base crease
              float baseCrease = 1.0 - smoothstep(0.0, 0.24, max(0.0, wp.y));
              diffuseColor.rgb *= 1.0 - baseCrease * 0.18;
              osoRoughMod = mix(-0.1, 0.1, fine) + baseDust * 0.12;
            `
            : style === 'slab'
              ? /* glsl */ `
                // Weathered tarmac / concrete apron: tire wear tracks, subtle oil/tar patches, sand blown onto edges!
                float macro = osoFbm3(wp * 0.12);
                float patchN = osoVNoise3(wp * 0.46 + vec3(4.1, 0.0, 9.7));
                float fine = osoVNoise3(wp * 5.2);
                // Tire track darkening along main approach lanes
                float laneDist = min(abs(abs(wp.x) - 1.55), abs(abs(wp.x) - 3.35));
                float tireWear = (1.0 - smoothstep(0.25, 1.05, laneDist)) * 0.12 * smoothstep(0.2, 0.8, macro);
                diffuseColor.rgb *= (0.87 + 0.24 * macro) * (1.0 - tireWear);
                // Wind-blown sand drifting onto tarmac edges
                float sandDrift = smoothstep(0.58, 0.86, patchN) * smoothstep(2.0, 5.2, abs(wp.x)) * 0.44;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.69, 0.48), sandDrift);
                // Occasional subtle dark oil/tar sheen spots (lower roughness reflects sky!)
                float oilPatch = smoothstep(0.76, 0.9, osoVNoise3(wp * 0.38 + vec3(19.3, 0.0, 3.7)));
                diffuseColor.rgb *= 1.0 - oilPatch * 0.22;
                osoRoughMod = mix(-0.08, 0.1, fine) - oilPatch * 0.34 + sandDrift * 0.2;
              `
              : style === 'paint'
                ? /* glsl */ `
                  // Industrial painted steel containers & barrels: sun-bleaching, vertical rain/oxide streaks & realistic dusty skirts!
                  float macro = osoFbm3(wp * 0.42);
                  float micro = osoVNoise3(wp * 14.0);
                  float sunFade = smoothstep(0.45, 0.92, wn.y) * 0.1;
                  float baseDust = (1.0 - smoothstep(0.0, 0.58, max(0.0, wp.y))) * 0.28 * macro;
                  diffuseColor.rgb *= (0.91 + 0.16 * macro + sunFade + (micro - 0.5) * 0.045);
                  // Subtle vertical rain grime & oxidized rust runs on vertical container panels
                  float vertFace = 1.0 - abs(wn.y);
                  float rustMask = 0.0;
                  if (vertFace > 0.01) {
                    float streak = osoVNoise3(vec3(wp.x * 2.2, wp.y * 0.32, wp.z * 2.2));
                    rustMask = smoothstep(0.68, 0.92, streak * macro * 1.32) * vertFace;
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.13, 0.07), rustMask * 0.34);
                  }
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.57, 0.40), baseDust);
                  // Subtle metallic micro-scuff roughness variation (never pale polka dots!)
                  float wearSpec = smoothstep(0.76, 0.94, micro * macro * 1.25);
                  osoRoughMod = mix(-0.07, 0.11, macro) + rustMask * 0.24 + baseDust * 0.18 - wearSpec * 0.16;
                  osoMetalMod = wearSpec * 0.18 - rustMask * 0.2;
                `
                : /* glsl */ `
                  // Structural brushed metal: anisotropic micro-sheen, grease variation & desert dust in recesses
                  float macro = osoFbm3(wp * 0.55);
                  float brush = osoVNoise3(wp * vec3(1.6, 16.0, 1.6));
                  float fine = osoVNoise3(wp * 6.5);
                  diffuseColor.rgb *= 0.9 + 0.18 * macro + (brush - 0.5) * 0.07;
                  float dust = smoothstep(0.6, 0.92, wn.y) * 0.22 * macro;
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.62, 0.46), dust);
                  osoRoughMod = (brush - 0.5) * 0.16 + (fine - 0.5) * 0.1 + dust * 0.35;
                  osoMetalMod = -dust * 0.45;
                `

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoWorldPos;
        varying vec3 vOsoWorldNorm;
        ${GLSL_HASH_NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float osoRoughMod = 0.0;
        float osoMetalMod = 0.0;
        {
          vec3 wp = vOsoWorldPos;
          vec3 wn = normalize(vOsoWorldNorm);
          ${styleCode}
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + osoRoughMod, 0.06, 0.98);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = clamp(metalnessFactor + osoMetalMod, 0.0, 1.0);`,
      )
  }
}

/**
 * Inject high-frequency object-space procedural micro-surface shading into baked geometry batches
 * (soldiers, armor, fabrics, weapons, skin, wet gore viscera, bone, props) so NOTHING ever looks
 * like flat untextured plastic!
 */
export function enhanceBatchMaterial(mat: T.MeshStandardMaterial, kind: BatchMaterialKind) {
  mat.customProgramCacheKey = () => (_softwareRenderMode ? '' : `oso-batch-pbr-v1-${kind}`)
  mat.onBeforeCompile = (shader) => {
    if (_softwareRenderMode) return
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoLocalPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vOsoLocalPos = (instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vOsoLocalPos = position;
        #endif`,
      )

    let colorSnippet = ''
    let lightEndSnippet = ''

    if (kind === 'fabric') {
      colorSnippet = /* glsl */ `
        // Isotropic ripstop tactical Cordura weave + organic cloth crease & dust modulation
        vec3 fp = vOsoLocalPos * 54.0;
        float weave = (sin(fp.x + fp.z * 0.7) * sin(fp.y + fp.x * 0.5) + sin(fp.z - fp.y * 0.6) * sin(fp.x)) * 0.28;
        float macro = osoVNoise3(vOsoLocalPos * 7.5);
        float fine = osoVNoise3(vOsoLocalPos * 28.0);
        diffuseColor.rgb *= 0.92 + 0.15 * macro + weave * 0.028 + (fine - 0.5) * 0.045;
        osoBatchRough = (fine - 0.5) * 0.12 - weave * 0.025;
      `
      lightEndSnippet = /* glsl */ `
        // Soft micro-fiber cloth rim sheen at grazing view angles
        float osoNdv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        float clothSheen = pow(1.0 - osoNdv, 3.2) * 0.095;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * clothSheen;
      `
    } else if (kind === 'metal') {
      colorSnippet = /* glsl */ `
        // Fine bead-blasted / parkerized tactical gunmetal micro-grain (zero harsh lathe striping on close-up cuffs!)
        float grain = osoVNoise3(vOsoLocalPos * 38.0);
        float micro = osoVNoise3(vOsoLocalPos * vec3(28.0, 36.0, 28.0));
        float wear = osoVNoise3(vOsoLocalPos * 9.5);
        diffuseColor.rgb *= 0.93 + 0.12 * wear + (micro - 0.5) * 0.036;
        osoBatchRough = (micro - 0.5) * 0.14 + (grain - 0.5) * 0.08;
      `
      lightEndSnippet = /* glsl */ `
        // Crisp metallic grazing edge sheen
        float osoNdv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        float edgeHighlight = pow(1.0 - osoNdv, 4.0) * 0.11;
        reflectedLight.indirectSpecular += (diffuseColor.rgb * 0.6 + vec3(0.4)) * edgeHighlight;
      `
    } else if (kind === 'polymer') {
      colorSnippet = /* glsl */ `
        // Bead-blasted tactical matte polymer stipple + faint edge scuffing
        float stipple = osoVNoise3(vOsoLocalPos * 58.0);
        float scuff = osoVNoise3(vOsoLocalPos * 11.0);
        diffuseColor.rgb *= 0.93 + 0.13 * scuff + (stipple - 0.5) * 0.06;
        osoBatchRough = (stipple - 0.5) * 0.18 + (0.5 - scuff) * 0.08;
      `
    } else if (kind === 'skin') {
      colorSnippet = /* glsl */ `
        // Subtle organic skin tone micro-mottling & fine pore roughness
        float mottle = osoVNoise3(vOsoLocalPos * 16.0);
        float pores = osoVNoise3(vOsoLocalPos * 75.0);
        vec3 warmFlush = vec3(1.04, 0.96, 0.93);
        vec3 coolTone = vec3(0.95, 0.97, 0.98);
        diffuseColor.rgb *= mix(coolTone, warmFlush, mottle) * (0.96 + 0.08 * pores);
        osoBatchRough = (pores - 0.5) * 0.16;
      `
      lightEndSnippet = /* glsl */ `
        // Pre-integrated warm hemoglobin subsurface wrap scattering on skin
        float osoNdv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        float sssRim = pow(1.0 - osoNdv, 2.4) * 0.18;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.25, 0.42, 0.28) * sssRim;
      `
    } else if (kind === 'flesh') {
      colorSnippet = /* glsl */ `
        // Wet striated anatomical muscle fibers, deep venous oxblood crevices & pale fascia marbling!
        float stria = osoFbm3(vOsoLocalPos * vec3(24.0, 62.0, 24.0));
        float vein = osoVNoise3(vOsoLocalPos * 19.0 + vec3(3.1, 7.4, 1.9));
        float fascia = smoothstep(0.75, 0.92, osoVNoise3(vOsoLocalPos * 40.0));
        float wetPool = smoothstep(0.42, 0.78, osoVNoise3(vOsoLocalPos * 28.0 + vec3(8.2, 1.4, 5.6)));
        vec3 deepMeat = diffuseColor.rgb * vec3(0.36, 0.16, 0.19);
        vec3 brightMeat = diffuseColor.rgb * vec3(1.48, 0.72, 0.68);
        vec3 tissue = mix(deepMeat, brightMeat, smoothstep(0.22, 0.78, stria));
        // Subtle pale connective fascia / sinew marbling strands
        tissue = mix(tissue, vec3(0.78, 0.42, 0.38), fascia * 0.2);
        // Dark glistening pooled arterial blood in crevices
        tissue *= mix(0.58, 1.15, smoothstep(0.25, 0.75, vein));
        tissue = mix(tissue, vec3(0.14, 0.005, 0.008), wetPool * 0.34);
        diffuseColor.rgb = tissue;
        osoBatchRough = mix(-0.12, 0.14, 1.0 - stria) - wetPool * 0.08;
      `
      lightEndSnippet = /* glsl */ `
        // Translucent wet arterial subsurface crimson glow at grazing & backlit angles
        float osoNdv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        float wetSss = pow(1.0 - osoNdv, 2.3) * 0.38;
        reflectedLight.indirectDiffuse += vec3(0.82, 0.032, 0.042) * wetSss;
      `
    } else if (kind === 'bone') {
      colorSnippet = /* glsl */ `
        // Porous fractured ivory bone with subtle bloody periosteum staining
        float grain = osoVNoise3(vOsoLocalPos * vec3(26.0, 64.0, 26.0));
        float stain = smoothstep(0.58, 0.86, osoVNoise3(vOsoLocalPos * 16.0 + vec3(5.2)));
        diffuseColor.rgb *= 0.9 + 0.18 * grain;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.08, 0.09), stain * 0.28);
        osoBatchRough = (grain - 0.5) * 0.22 - stain * 0.18;
      `
    } else {
      colorSnippet = /* glsl */ `
        float grain = osoVNoise3(vOsoLocalPos * 14.0);
        float fine = osoVNoise3(vOsoLocalPos * 42.0);
        diffuseColor.rgb *= 0.93 + 0.14 * grain + (fine - 0.5) * 0.04;
        osoBatchRough = (fine - 0.5) * 0.14;
      `
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoLocalPos;
        ${GLSL_HASH_NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float osoBatchRough = 0.0;
        {
          ${colorSnippet}
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + osoBatchRough, 0.04, 0.98);`,
      )

    if (lightEndSnippet) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          ${lightEndSnippet}
        }`,
      )
    }
  }
}

export type OpticReticleKind = 'eotech' | 'milDot' | 'shotgunRing' | 'railCross' | 'phaserHex' | 'pistolDot'

/**
 * Infinite-focus parallax holographic & red-dot weapon optic shader!
 * Combines anti-reflective multi-coated optical glass Fresnel sheen with a true parallax-tracked HDR reticle.
 */
export function createHolographicOpticMaterial(
  kind: OpticReticleKind,
  reticleHex: number,
  glassTintHex: number,
): T.ShaderMaterial {
  const reticleCol = new T.Color(reticleHex)
  const tintCol = new T.Color(glassTintHex)
  const reticleId =
    kind === 'eotech'
      ? 0
      : kind === 'milDot'
        ? 1
        : kind === 'shotgunRing'
          ? 2
          : kind === 'railCross'
            ? 3
            : kind === 'phaserHex'
              ? 4
              : 5

  return new T.ShaderMaterial({
    uniforms: {
      uReticleColor: { value: reticleCol },
      uTintColor: { value: tintCol },
      uReticleId: { value: reticleId },
      uBrightness: { value: 2.85 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalViewDir;
      varying float vNdotV;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 viewDirV = normalize(-mvPos.xyz);
        vec3 normalV = normalize(normalMatrix * normal);
        vNdotV = abs(dot(normalV, viewDirV));
        // Compute camera position in optic local space for true infinite-focus optical parallax!
        vec3 camLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        vLocalViewDir = normalize(position - camLocal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uReticleColor;
      uniform vec3 uTintColor;
      uniform int uReticleId;
      uniform float uBrightness;
      varying vec2 vUv;
      varying vec3 vLocalViewDir;
      varying float vNdotV;

      void main() {
        vec2 centered = vUv * 2.0 - 1.0;
        // True optical parallax shift: reticle stays projected at optical infinity along -Z bore axis!
        vec2 parallax = vLocalViewDir.xy / max(0.35, abs(vLocalViewDir.z));
        vec2 p = centered + parallax * 0.42;
        float r = length(p);
        float ax = abs(p.x);
        float ay = abs(p.y);

        float ret = 0.0;
        if (uReticleId == 0) {
          // VX-07 EOTech-style 65-MOA holographic circle + crisp 1-MOA center dot + 4 cardinal ticks
          float dotC = smoothstep(0.055, 0.022, r);
          float ring = smoothstep(0.032, 0.008, abs(r - 0.34));
          float ticksH = smoothstep(0.026, 0.008, ay) * smoothstep(0.24, 0.28, ax) * smoothstep(0.46, 0.42, ax);
          float ticksV = smoothstep(0.026, 0.008, ax) * smoothstep(0.24, 0.28, ay) * smoothstep(0.46, 0.42, ay);
          ret = max(max(dotC * 1.35, ring * 0.85), max(ticksH, ticksV) * 0.95);
        } else if (uReticleId == 1) {
          // K-50 .50 BMG tactical mil-dot chevron reticle with BDC drop stadia
          float dotC = smoothstep(0.05, 0.018, r);
          float hLine = smoothstep(0.016, 0.005, ay) * smoothstep(0.14, 0.18, ax) * smoothstep(0.78, 0.72, ax);
          float vLine = smoothstep(0.016, 0.005, ax) * smoothstep(0.14, 0.18, ay) * smoothstep(0.78, 0.72, ay);
          float outerR = smoothstep(0.028, 0.008, abs(r - 0.56)) * step(0.14, min(ax, ay));
          float bdc = smoothstep(0.015, 0.004, abs(p.y + 0.28)) * smoothstep(0.14, 0.11, ax)
                    + smoothstep(0.015, 0.004, abs(p.y + 0.42)) * smoothstep(0.09, 0.06, ax);
          ret = max(max(dotC * 1.35, outerR * 0.65), max(max(hLine, vLine) * 0.8, bdc * 0.9));
        } else if (uReticleId == 2) {
          // SG-12 wide CQB buckshot spread ring + center bead
          float dotC = smoothstep(0.065, 0.024, r);
          float ring = smoothstep(0.044, 0.012, abs(r - 0.52));
          float gap = smoothstep(0.08, 0.15, min(ax, ay));
          ret = max(dotC * 1.2, ring * (0.45 + 0.55 * gap));
        } else if (uReticleId == 3) {
          // M-90 Railgun electromagnetic rangefinder brackets + pinpoint diamond
          float diamond = smoothstep(0.085, 0.032, ax + ay);
          float innerHole = smoothstep(0.02, 0.045, ax + ay);
          float hBars = smoothstep(0.018, 0.005, ay) * smoothstep(0.18, 0.22, ax) * smoothstep(0.72, 0.66, ax);
          float bracket = smoothstep(0.022, 0.006, abs(ax - 0.48)) * smoothstep(0.32, 0.28, ay);
          ret = max(max(diamond * (0.35 + 0.85 * innerHole), hBars * 0.85), bracket * 0.85);
        } else if (uReticleId == 4) {
          // X-4 Phaser thermal emitter aperture ring + inner core
          float dotC = smoothstep(0.07, 0.025, r);
          float ring = smoothstep(0.036, 0.01, abs(r - 0.42));
          float diag = smoothstep(0.022, 0.006, abs(ax - ay)) * smoothstep(0.2, 0.24, r) * smoothstep(0.56, 0.52, r);
          ret = max(max(dotC * 1.25, ring * 0.85), diag * 0.8);
        } else {
          // P-42 Micro-RMR precision surgical emitter dot + delicate micro-halo
          float dotC = smoothstep(0.068, 0.024, r);
          float microRing = smoothstep(0.026, 0.008, abs(r - 0.24)) * 0.52;
          ret = max(dotC * 1.4, microRing);
        }

        // Clip reticle cleanly inside lens window aperture
        float windowMask = smoothstep(0.96, 0.84, max(abs(centered.x), abs(centered.y)));
        ret *= windowMask;

        // Anti-reflective multi-coated optical glass Fresnel sheen + subtle corner vignette
        float fresnel = pow(1.0 - clamp(vNdotV, 0.0, 1.0), 2.4);
        float edgeShade = smoothstep(0.72, 1.12, length(centered));
        vec3 glassCol = uTintColor * (0.28 + fresnel * 0.85) + vec3(0.04, 0.14, 0.18) * fresnel;
        float glassAlpha = clamp(0.10 + fresnel * 0.24 + edgeShade * 0.18, 0.0, 0.52);

        // Blazing HDR reticle core (white-hot center fading to saturated reticle color)
        vec3 retCol = mix(uReticleColor, vec3(1.0), clamp(ret - 0.85, 0.0, 0.65)) * uBrightness;
        vec3 outCol = glassCol + retCol * ret;
        float outAlpha = clamp(glassAlpha + ret * 0.92, 0.0, 1.0);
        gl_FragColor = vec4(outCol, outAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}
