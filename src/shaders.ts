import * as T from 'three'

export type BatchMaterialKind = 'matte' | 'metal' | 'polymer' | 'fabric' | 'skin' | 'flesh' | 'bone'

export type WorldSurfaceStyle = 'sand' | 'stone' | 'paint' | 'slab' | 'metal' | 'strata' | 'terrain'

export const TERRAIN_CRATER_TEX_W = 128
export const TERRAIN_CRATER_TEX_H = 4
export const MAX_GPU_TERRAIN_CRATERS = 128
export const MAX_GPU_BASE_CUTOUTS = 8

export type WorldSurfaceOptions = {
  splatMap?: T.DataTexture
  uTime?: { value: number }
  craterTex?: T.DataTexture
  uCraterCount?: { value: number }
  uCutoutCount?: { value: number }
}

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
export function enhanceWorldSurfaceMaterial(
  mat: T.MeshStandardMaterial,
  style: WorldSurfaceStyle,
  opts?: WorldSurfaceOptions,
) {
  const hasSplat = style === 'terrain' && !!opts?.splatMap
  const hasCraters = hasSplat && !!opts?.craterTex
  mat.customProgramCacheKey = () =>
    _softwareRenderMode
      ? ''
      : `oso-world-surface-v3-${style}${hasSplat ? '-splat' : ''}${hasCraters ? '-craters' : ''}`
  mat.onBeforeCompile = (shader) => {
    if (_softwareRenderMode) return
    if (hasSplat) {
      shader.uniforms.uOsoTerrainSplat = { value: opts!.splatMap }
      shader.uniforms.uOsoTime = opts!.uTime ?? { value: 0 }
    }
    if (hasCraters) {
      shader.uniforms.uOsoTerrainCraterTex = { value: opts!.craterTex }
      shader.uniforms.uOsoCraterCount = opts!.uCraterCount ?? { value: 0 }
      shader.uniforms.uOsoCutoutCount = opts!.uCutoutCount ?? { value: 0 }
      shader.uniforms.uOsoSunDir = { value: SUN_DIRECTION }
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoWorldPos;
        varying vec3 vOsoWorldNorm;${
          hasCraters
            ? `
        attribute float aCraterProx;
        varying float vOsoCraterProx;`
            : ''
        }`,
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
        vOsoWorldNorm = normalize(osoNm * objectNormal);${
          hasCraters
            ? `
        vOsoCraterProx = aCraterProx;`
            : ''
        }`,
      )

    const styleCode =
      style === 'terrain'
        ? hasSplat
          ? /* glsl */ `
          // AAA Procedural Multi-Biome Badlands Terrain (linear PBR calibrated — zero chalky whiteout!):
          // Combines baked 512x512 world splat (crisp highways, dry arroyos, valley cavity AO, alkali brine)
          // with per-pixel sand ripples, cracked salt polygons, canyon strata, drifting cloud shadows & bump relief!
          vec2 splatUv = clamp((wp.xz + 640.0) / 1280.0, 0.001, 0.999);
          vec4 splat = texture2D(uOsoTerrainSplat, splatUv);
          float roadVal = splat.r;
          float arroyoVal = splat.g;
          float cavityAO = splat.b;
          float alkaliVal = splat.a;

          float macroLarge = osoFbm3(wp * vec3(0.011, 0.02, 0.011));
          float macro = osoFbm3(wp * vec3(0.042, 0.055, 0.042));
          float mid = osoVNoise3(wp * vec3(0.28, 0.32, 0.28));
          float fine = osoVNoise3(wp * 4.2);
          float flatMask = smoothstep(0.68, 0.92, wn.y);
          float steepMask = 1.0 - smoothstep(0.56, 0.87, wn.y);

          // Rich warm sunlit dune crests vs deeper sienna-umber windward troughs
          vec3 duneWarm = vec3(1.10, 1.01, 0.88);
          vec3 duneDeep = vec3(0.70, 0.59, 0.50);
          diffuseColor.rgb *= mix(duneDeep, duneWarm, smoothstep(0.22, 0.80, macroLarge * 0.62 + macro * 0.38));
          diffuseColor.rgb *= 0.90 + 0.20 * mid;

          // Wind-swept sand ripple contrast & height scalar for screen-space derivative bump mapping
          float ripplePhase = wp.x * 2.8 + wp.z * 1.45 + macro * 5.6;
          float ripple = sin(ripplePhase) * 0.5 + 0.5;
          float rippleFine = sin(wp.x * 7.4 + wp.z * 3.8 + mid * 3.2) * 0.5 + 0.5;
          diffuseColor.rgb *= mix(1.0, 0.94 + 0.12 * ripple, flatMask * (1.0 - smoothstep(0.45, 0.65, roadVal)));
          osoBumpH = (ripple * 0.42 + rippleFine * 0.14 + mid * 0.48 + fine * 0.22) * 0.068;

          // Dry Desert Arroyo / Gravel Washes (darker stony riverbed channels breaking up open dunes)
          if (arroyoVal > 0.02) {
            float pebble = osoVNoise3(wp * 2.4);
            vec3 arroyoCol = mix(vec3(0.16, 0.12, 0.09), vec3(0.32, 0.24, 0.17), pebble * 0.65 + mid * 0.35);
            diffuseColor.rgb = mix(diffuseColor.rgb, arroyoCol, arroyoVal * 0.68);
            osoBumpH += arroyoVal * (pebble - 0.5) * 0.09;
            osoRoughMod += arroyoVal * 0.06;
          }

          // Alkali Cracked Polygonal Salt Pan & Sky-Reflecting Shallow Mineral Brine Pools
          if (alkaliVal > 0.05) {
            float saltMask = smoothstep(0.12, 0.52, alkaliVal);
            float brineMask = smoothstep(0.70, 0.92, alkaliVal);
            // Organic polygonal salt crust ridges & dark damp mineral cracks
            vec2 sp = wp.xz * 0.48 + vec2(macro * 1.6, mid * 0.8);
            float crackA = abs(sin(sp.x * 3.1 + sin(sp.y * 2.7)) + cos(sp.y * 3.3 - cos(sp.x * 2.3)));
            float crackLine = 1.0 - smoothstep(0.05, 0.24, crackA);
            vec3 saltCrust = mix(vec3(0.44, 0.37, 0.29), vec3(0.56, 0.48, 0.37), macro);
            vec3 crackCol = vec3(0.18, 0.15, 0.13);
            vec3 alkaliCol = mix(saltCrust, crackCol, crackLine * 0.55);
            // Shallow mineral brine mirror pools (warm amber-teal tint, smooth glossy sky reflection!)
            vec3 brineCol = mix(vec3(0.18, 0.25, 0.26), vec3(0.29, 0.33, 0.30), macro);
            alkaliCol = mix(alkaliCol, brineCol, brineMask * 0.78);
            diffuseColor.rgb = mix(diffuseColor.rgb, alkaliCol, saltMask * (1.0 - steepMask * 0.85));
            osoBumpH = mix(osoBumpH, (1.0 - crackLine) * 0.055 + fine * 0.014, saltMask * (1.0 - brineMask * 0.9));
            osoRoughMod = mix(osoRoughMod, mix(0.02, -0.74, brineMask), saltMask);
            osoMetalMod += brineMask * 0.12;
          }

          // Steep Stratified Monument-Valley Sandstone & Volcanic Cliff Bands (linear-space calibrated!)
          if (steepMask > 0.01) {
            float warp = osoFbm3(wp * vec3(0.045, 0.06, 0.045)) * 2.6;
            float bandA = sin(wp.y * 1.35 + warp) * 0.5 + 0.5;
            float bandB = sin(wp.y * 4.1 + warp * 1.45 + 1.1) * 0.5 + 0.5;
            vec3 strataDark = vec3(0.19, 0.085, 0.048);
            vec3 strataWarm = vec3(0.48, 0.24, 0.115);
            vec3 strataCol = mix(strataDark, strataWarm, bandA * 0.64 + bandB * 0.36);
            float varnish = smoothstep(0.52, 0.84, osoFbm3(vec3(wp.x * 0.15, wp.y * 0.026, wp.z * 0.15)));
            strataCol = mix(strataCol, vec3(0.075, 0.055, 0.048), varnish * 0.52);
            diffuseColor.rgb = mix(diffuseColor.rgb, strataCol * (0.82 + 0.34 * mid), steepMask * 0.86);
            osoBumpH += steepMask * ((bandA * 0.5 + bandB * 0.5) * 0.085 + mid * 0.05);
            osoRoughMod += steepMask * 0.06;
          }

          // Crisp Per-Pixel Desert Highway Asphalt, Gravel Shoulders, Sand Drifts & Faded Centerline!
          if (roadVal > 0.04) {
            float shoulderMask = smoothstep(0.08, 0.44, roadVal) * (1.0 - smoothstep(0.48, 0.62, roadVal));
            float tarmacMask = smoothstep(0.48, 0.60, roadVal);
            float asphaltGrit = osoVNoise3(wp * 5.8);
            float asphaltCrack = smoothstep(0.78, 0.91, osoVNoise3(wp * vec3(0.65, 0.2, 0.65)));
            // Gravel shoulder blends sand into road
            vec3 gravelCol = mix(vec3(0.24, 0.19, 0.15), vec3(0.36, 0.27, 0.19), mid);
            diffuseColor.rgb = mix(diffuseColor.rgb, gravelCol, shoulderMask * 0.72);
            // Weathered dark tarmac with faint dual wheel ruts & wind-blown sand encroachments on edges
            float edgeSand = (1.0 - smoothstep(0.55, 0.84, roadVal)) * smoothstep(0.48, 0.80, macro);
            vec3 tarmacCol = vec3(0.085, 0.09, 0.098) * (0.84 + 0.30 * mid + (asphaltGrit - 0.5) * 0.14);
            tarmacCol *= 1.0 - asphaltCrack * 0.28;
            // Faded ochre-amber highway dashed centerline along roadVal > 0.91
            float dashMask = smoothstep(0.905, 0.945, roadVal) * step(0.42, fract((wp.x * 0.055 + wp.z * 0.055) + 0.25));
            tarmacCol = mix(tarmacCol, vec3(0.52, 0.38, 0.14), dashMask * 0.68 * (0.65 + 0.35 * mid));
            tarmacCol = mix(tarmacCol, vec3(0.46, 0.29, 0.14), edgeSand * 0.58);
            diffuseColor.rgb = mix(diffuseColor.rgb, tarmacCol, tarmacMask);
            osoBumpH = mix(osoBumpH, asphaltGrit * 0.028 - asphaltCrack * 0.032, tarmacMask);
            osoRoughMod = mix(osoRoughMod, mix(-0.14, 0.06, asphaltGrit) + edgeSand * 0.16, tarmacMask);
          }

          // Local Valley Cavity AO + Slow Drifting Macro Desert Cloud Shadows across all 1.2 km!
          diffuseColor.rgb *= mix(0.68, 1.08, cavityAO);
          vec2 cloudUv = wp.xz * 0.0022 + vec2(uOsoTime * 0.0042, uOsoTime * 0.0019);
          float cloudFbm = osoFbm3(vec3(cloudUv, 0.37));
          float cloudShadow = smoothstep(0.49, 0.74, cloudFbm);
          vec3 cloudTint = mix(vec3(1.0), vec3(0.56, 0.60, 0.68), cloudShadow * 0.68);
          diffuseColor.rgb *= cloudTint;

          // Subtle silica sparkle on dry sunlit sand
          float silica = smoothstep(0.90, 0.995, osoHash31(floor(wp * 34.0))) * 0.26 * flatMask * (1.0 - smoothstep(0.45, 0.65, roadVal));
          osoRoughMod += mix(-0.06, 0.09, fine) - silica;${
            hasCraters
              ? /* glsl */ `

          // Per-pixel Forever War Nova Obsidian & Concussive HE Landscape Crater Shading!
          // Runs AFTER sand/arroyo/alkali/strata/highway passes so craters visibly glass & char EVERY biome!
          if (vOsoCraterProx > 0.001 && (uOsoCraterCount > 0 || uOsoCutoutCount > 0)) {
            float bestDep = 1.0;
            float winMode = 0.0;
            float winHeat = 0.0;
            float winSeed = 1.0;
            float winR = 4.0;
            float winDepth = 1.5;
            float winRNorm = 1.0;
            vec2 winCenter = vec2(0.0);
            vec3 winCraterN = wn;

            float heSootHalo = 0.0;
            float heRimGlow = 0.0;
            float novaHalo = 0.0;
            float novaLipCore = 0.0;
            float novaRimGlow = 0.0;
            float novaRimHeat = 0.0;

            for (int ci = 0; ci < ${MAX_GPU_TERRAIN_CRATERS}; ci++) {
              if (ci >= uOsoCraterCount) break;
              vec4 c0 = osoTerrCraterGeom(uOsoTerrainCraterTex, ci);
              float cRad = c0.z;
              if (cRad < 0.4) continue;
              vec2 cd = wp.xz - c0.xy;
              float cLim = cRad * 1.72 + 0.6;
              float dSq = dot(cd, cd);
              if (dSq > cLim * cLim) continue;
              vec4 c1 = osoTerrCraterMeta(uOsoTerrainCraterTex, ci);
              float cMode = c1.x;
              float cHeat = c1.y;
              float cSeed = c1.z;
              float cDepth = c0.w;
              float dist = sqrt(dSq);

              if (cMode > 1.5) {
                // Forever War Nova: razor-sharp constant-curvature spherical obsidian bowl + thermal-flash scorch apron
                float u = dist / max(0.25, cRad);
                if (u < 1.0) {
                  float rCap = (cRad * cRad + cDepth * cDepth) / max(0.001, 2.0 * cDepth);
                  float yCap = rCap - cDepth;
                  float under = max(0.0001, rCap * rCap - dSq);
                  float dep = min(0.0, yCap - sqrt(under));
                  if (dep < bestDep) {
                    bestDep = dep;
                    winMode = 2.0;
                    winHeat = cHeat;
                    winSeed = cSeed;
                    winR = cRad;
                    winDepth = cDepth;
                    winRNorm = u;
                    winCenter = c0.xy;
                    vec3 spN = normalize(vec3(-cd.x, sqrt(under), -cd.y));
                    winCraterN = normalize(spN + vec3(wn.x, 0.0, wn.z) * 0.14);
                  }
                } else {
                  float edgeDist = dist - cRad;
                  float haloSpan = clamp(cRad * 0.36, 1.35, 4.4);
                  if (edgeDist < haloSpan) {
                    float nAng = dSq > 1e-10 ? atan(cd.y, cd.x) : 0.0;
                    float flashRays = 0.78 + 0.22 * (sin(nAng * 17.0 + cSeed * 1.4) * 0.5 + 0.5);
                    float rimF = (1.0 - smoothstep(0.0, haloSpan, edgeDist)) * flashRays;
                    float lipF = 1.0 - smoothstep(0.0, min(0.45, haloSpan * 0.32), edgeDist);
                    novaHalo = max(novaHalo, rimF);
                    novaLipCore = max(novaLipCore, lipF);
                    if (cHeat > 0.01 && edgeDist < 0.28) {
                      float eg = (1.0 - smoothstep(0.0, 0.26, edgeDist)) * cHeat;
                      if (eg > novaRimGlow) {
                        novaRimGlow = eg;
                        novaRimHeat = cHeat;
                      }
                    }
                  }
                }
              } else if (cMode > 0.5) {
                // High Explosive: jagged multi-harmonic crater pit + dramatic radial blast soot streaks!
                float rimFac = osoTerrHeRim(cd, cSeed);
                float effR = max(0.25, cRad * rimFac);
                float u = dist / effR;
                if (u < 1.0) {
                  float t = 1.0 - u * u;
                  float dep = -cDepth * t * (0.44 + 0.56 * t);
                  if (dep < bestDep) {
                    bestDep = dep;
                    winMode = 1.0;
                    winHeat = cHeat;
                    winSeed = cSeed;
                    winR = effR;
                    winDepth = cDepth;
                    winRNorm = u;
                    winCenter = c0.xy;
                    float dhdr = (2.0 * u / effR) * cDepth * (0.44 + 1.12 * t);
                    vec2 dir2 = dist > 0.001 ? (cd / dist) : vec2(0.0);
                    vec3 paraN = normalize(vec3(-dir2.x * dhdr, 1.0, -dir2.y * dhdr));
                    winCraterN = normalize(mix(wn, paraN, 0.62));
                  }
                } else if (u < 1.82) {
                  float ang = dSq > 1e-10 ? atan(cd.y, cd.x) : 0.0;
                  float raysA = sin(ang * 11.0 + cSeed * 1.9) * 0.5 + 0.5;
                  float raysB = sin(ang * 23.0 - cSeed * 3.1) * 0.5 + 0.5;
                  float rayMod = raysA * 0.62 + raysB * 0.38;
                  float reach = 1.48 + 0.34 * rayMod;
                  float soot = (1.0 - smoothstep(1.0, reach, u)) * (0.78 + 0.22 * rayMod);
                  heSootHalo = max(heSootHalo, soot);
                  if (cHeat > 0.01 && (dist - effR) < 0.36) {
                    float eg = (1.0 - smoothstep(0.0, 0.34, dist - effR)) * cHeat * cHeat;
                    heRimGlow = max(heRimGlow, eg);
                  }
                }
              }
            }

            // Base Nova Mega-Crater Cutout Outer Seared Obsidian Rim Halo
            for (int bi = 0; bi < ${MAX_GPU_BASE_CUTOUTS}; bi++) {
              if (bi >= uOsoCutoutCount) break;
              vec4 bc = osoTerrBaseCutout(uOsoTerrainCraterTex, bi);
              float bRad = bc.z;
              if (bRad < 1.0) continue;
              vec2 bd = wp.xz - bc.xy;
              float bMax = bRad + 5.2;
              float bdSq = dot(bd, bd);
              if (bdSq > bMax * bMax) continue;
              float bDist = sqrt(bdSq);
              float bHalo = 1.0 - smoothstep(bRad - 0.2, bRad + 4.8, bDist);
              float bLip = 1.0 - smoothstep(bRad - 0.2, bRad + 1.05, bDist);
              novaHalo = max(novaHalo, bHalo);
              novaLipCore = max(novaLipCore, bLip);
              if (bc.w > 0.01 && bDist > bRad - 0.45 && bDist < bRad + 0.72) {
                float edgeBand = smoothstep(bRad - 0.45, bRad + 0.05, bDist) * (1.0 - smoothstep(bRad + 0.05, bRad + 0.65, bDist));
                float eg = edgeBand * bc.w;
                if (eg > novaRimGlow) {
                  novaRimGlow = eg;
                  novaRimHeat = bc.w;
                }
              }
            }

            // 1. Apply outer blast halos FIRST (scorching cleanly over roads, salt flats, dunes & strata!)
            if (heSootHalo > 0.005 && winMode < 0.5) {
              float ashN = osoVNoise3(wp * 3.8);
              vec3 sootCol = mix(vec3(0.016, 0.013, 0.011), vec3(0.068, 0.048, 0.034), ashN * 0.62);
              diffuseColor.rgb = mix(diffuseColor.rgb, sootCol, clamp(heSootHalo * 0.94, 0.0, 0.95));
              osoRoughMod = mix(osoRoughMod, 0.08, heSootHalo);
              osoBumpH += heSootHalo * (ashN - 0.45) * 0.105;
              if (heRimGlow > 0.01) {
                float rimEmber = smoothstep(0.45, 0.85, ashN) * heRimGlow * heRimGlow;
                osoCraterGlow += vec3(1.95, 0.34, 0.03) * (rimEmber * 0.42);
              }
            }
            if (novaHalo > 0.005 && winMode < 0.5) {
              float fuseN = osoVNoise3(wp * 5.8);
              vec3 scorchApron = mix(vec3(0.020, 0.017, 0.016), vec3(0.095, 0.062, 0.034), fuseN * 0.55);
              vec3 fusedGlass = mix(scorchApron, vec3(0.006, 0.007, 0.010), novaLipCore * 0.85);
              float mask = clamp(novaHalo * 0.88 + novaLipCore * 0.30, 0.0, 0.98);
              diffuseColor.rgb = mix(diffuseColor.rgb, fusedGlass, mask);
              osoCraterMatBlend = max(osoCraterMatBlend, mask * 0.90);
              osoCraterRough = mix(0.76, 0.34, novaLipCore);
              osoCraterMetal = mix(0.03, 0.08, novaLipCore);
              if (novaRimGlow > 0.01) {
                vec3 hotRim = mix(vec3(1.55, 0.34, 0.04), vec3(0.45, 1.35, 1.85), clamp(novaRimHeat * 2.2 - 1.45, 0.0, 1.0));
                osoCraterGlow += hotRim * (novaRimGlow * novaRimGlow * (0.28 + 0.42 * fuseN));
              }
            }

            // 2. Apply Winning Interior Crater PBR Material (overrides strata/tarmac/salt 100%!)
            if (winMode > 1.5) {
              // FOREVER WAR VITRIFIED SATIN PITCH-BLACK VOLCANIC OBSIDIAN HEMISPHERE!
              float depthBelow = max(0.0, -bestDep);
              float crN1 = osoVNoise3(wp * 1.35 + vec3(winSeed));
              float crN2 = osoVNoise3(wp * 5.6 - vec3(winSeed));
              float crFine = osoVNoise3(wp * 16.5);
              float ringWave = sin(winRNorm * 32.0 + crN1 * 3.4) * 0.5 + 0.5;
              vec2 wD = wp.xz - winCenter;
              float wAng = dot(wD, wD) > 1e-10 ? atan(wD.y, wD.x) : 0.0;
              float radialFlow = sin(wAng * 18.0 + crN1 * 5.0) * 0.5 + 0.5;

              vec3 obsCore = vec3(0.004, 0.005, 0.008);
              vec3 obsGlaze = vec3(0.028, 0.029, 0.038);
              vec3 fusedRim = vec3(0.115, 0.070, 0.032);
              vec3 col = mix(obsCore, obsGlaze, ringWave * 0.44 + crN2 * 0.32 + radialFlow * 0.24);
              float rimCrust = smoothstep(0.90, 1.0, winRNorm) * (1.0 - clamp(depthBelow / 0.42, 0.0, 1.0));
              col = mix(col, fusedRim, rimCrust * 0.78);
              col *= 0.80 + 0.40 * crFine;
              diffuseColor.rgb = col;

              osoCraterMatBlend = 1.0;
              osoCraterRough = clamp(0.34 + crN2 * 0.16 + rimCrust * 0.34 + (1.0 - ringWave) * 0.10, 0.32, 0.84);
              osoCraterMetal = mix(0.08, 0.02, rimCrust);
              osoBumpH = (ringWave * 0.42 + crN2 * 0.30 + crFine * 0.16) * 0.032;
              osoCraterWorldN = winCraterN;
              osoCraterNormBlend = 0.88;

              // Analytic desert-rim crescent sun shadow sweeping across the obsidian hemisphere!
              if (depthBelow > 0.03 && uOsoSunDir.y > 0.05) {
                float tExit = depthBelow / uOsoSunDir.y;
                vec2 exitXZ = wp.xz + uOsoSunDir.xz * tExit;
                float exitR = length(exitXZ - winCenter);
                osoCraterSunVis = 1.0 - smoothstep(winR - 0.28, winR + 0.18, exitR);
              }
              float lipCrease = mix(0.50, 1.0, smoothstep(0.0, 0.22, depthBelow));
              osoCraterAO = mix(1.0, 0.28, clamp(depthBelow / max(0.8, winDepth), 0.0, 1.0)) * lipCrease;

              if (winHeat > 0.01) {
                // Sparse, localized, razor-thin glowing plasma/magma fissures etched into dark obsidian core!
                float crackNet = osoCraterCrack(wp * 0.58 + vec3(winSeed * 0.7));
                float patchMask = smoothstep(0.42, 0.78, crN1);
                float ringCrack = pow(ringWave, 9.0) * smoothstep(0.55, 0.88, crN1);
                float fissure = clamp(crackNet * patchMask * 0.92 + ringCrack * 0.36, 0.0, 1.0);
                vec3 thermCol = mix(vec3(1.85, 0.34, 0.03), vec3(0.42, 1.38, 1.95), clamp(winHeat * 2.1 - 1.35, 0.0, 1.0));
                float coreFocus = pow(clamp(1.0 - winRNorm * 0.88, 0.0, 1.0), 1.25) * 0.85 + 0.15;
                osoCraterGlow += thermCol * (winHeat * winHeat * coreFocus * (0.005 + 1.15 * fissure));
              }
            } else if (winMode > 0.5) {
              // HIGH EXPLOSIVE JAGGED BLASTED EARTH & SCORCHED CRUSHED ROCK CRATER!
              float depthBelow = max(0.0, -bestDep);
              float crN1 = osoVNoise3(wp * 1.5 + vec3(winSeed));
              float crN2 = osoVNoise3(wp * 6.4 - vec3(winSeed));
              float crGrit = osoVNoise3(wp * 15.0);
              float rockCrag = osoCraterCrack(wp * 0.95 + vec3(winSeed));
              vec3 charSoil = mix(vec3(0.014, 0.012, 0.010), vec3(0.135, 0.090, 0.058), smoothstep(0.20, 1.0, winRNorm));
              diffuseColor.rgb = charSoil * (0.68 + 0.56 * (crN1 * 0.52 + crGrit * 0.48)) * (1.0 - rockCrag * 0.28);

              osoCraterMatBlend = 1.0;
              osoCraterRough = 0.95;
              osoCraterMetal = 0.02;
              osoBumpH = (crN1 * 0.44 + crN2 * 0.42 + crGrit * 0.28 - rockCrag * 0.30) * 0.15;
              osoCraterWorldN = winCraterN;
              osoCraterNormBlend = 0.58;

              if (depthBelow > 0.03 && uOsoSunDir.y > 0.05) {
                float tExit = depthBelow / uOsoSunDir.y;
                vec2 exitXZ = wp.xz + uOsoSunDir.xz * tExit;
                float exitR = length(exitXZ - winCenter);
                osoCraterSunVis = 1.0 - smoothstep(winR - 0.30, winR + 0.22, exitR);
              }
              float lipCrease = mix(0.56, 1.0, smoothstep(0.0, 0.22, depthBelow));
              osoCraterAO = mix(1.0, 0.32, clamp(depthBelow / max(0.75, winDepth), 0.0, 1.0)) * lipCrease;

              if (winHeat > 0.01) {
                // Realistic localized smoldering red-orange ember pockets & sparse heat cracks near blast core (never a lava lake!)
                float hotPocket = smoothstep(0.54, 0.86, crN1 * 0.62 + crN2 * 0.38);
                float crackEmber = osoCraterCrack(wp * 0.85 + vec3(winSeed)) * smoothstep(0.46, 0.80, crN1);
                float coreFalloff = pow(clamp(1.0 - winRNorm * 0.92, 0.0, 1.0), 1.4);
                float ember = (crackEmber * 0.72 + hotPocket * 0.42) * coreFalloff * winHeat * winHeat;
                osoCraterGlow += vec3(2.05, 0.34, 0.03) * ember * 1.15;
              }
            }
          }`
              : ''
          }
        `
          : /* glsl */ `
          float macro = osoFbm3(wp * vec3(0.032, 0.05, 0.032));
          float mid = osoVNoise3(wp * vec3(0.24, 0.28, 0.24));
          float fine = osoVNoise3(wp * 3.8);
          float flatMask = smoothstep(0.68, 0.92, wn.y);
          float steepMask = 1.0 - smoothstep(0.55, 0.88, wn.y);
          float ripple = sin(wp.x * 3.6 + wp.z * 1.9 + macro * 5.8) * 0.5 + 0.5;
          diffuseColor.rgb *= mix(0.86, 1.12, macro);
          diffuseColor.rgb *= 0.93 + 0.14 * mid;
          diffuseColor.rgb *= mix(1.0, 0.96 + 0.08 * ripple, flatMask);
          if (steepMask > 0.01) {
            float warp = osoFbm3(wp * vec3(0.045, 0.06, 0.045)) * 2.4;
            float bandA = sin(wp.y * 1.25 + warp) * 0.5 + 0.5;
            float bandB = sin(wp.y * 3.8 + warp * 1.4 + 1.1) * 0.5 + 0.5;
            vec3 strataCol = mix(vec3(0.22, 0.10, 0.055), vec3(0.48, 0.25, 0.12), bandA * 0.65 + bandB * 0.35);
            float varnish = smoothstep(0.56, 0.86, osoFbm3(vec3(wp.x * 0.14, wp.y * 0.026, wp.z * 0.14)));
            strataCol = mix(strataCol, vec3(0.09, 0.06, 0.05), varnish * 0.44);
            diffuseColor.rgb = mix(diffuseColor.rgb, strataCol * (0.85 + 0.28 * mid), steepMask * 0.82);
          }
          osoRoughMod = mix(-0.07, 0.10, fine) + steepMask * 0.06 - smoothstep(0.88, 0.99, osoHash31(floor(wp * 34.0))) * 0.34 * flatMask;
        `
        : style === 'sand'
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

    const terrainUniformDecl = hasSplat
      ? `uniform sampler2D uOsoTerrainSplat;
        uniform float uOsoTime;${
          hasCraters
            ? `
        varying float vOsoCraterProx;
        uniform sampler2D uOsoTerrainCraterTex;
        uniform int uOsoCraterCount;
        uniform int uOsoCutoutCount;
        uniform vec3 uOsoSunDir;
        vec4 osoTerrCraterGeom(sampler2D tex, int i) {
          return texture2D(tex, vec2((float(i) + 0.5) / ${TERRAIN_CRATER_TEX_W.toFixed(1)}, 0.125));
        }
        vec4 osoTerrCraterMeta(sampler2D tex, int i) {
          return texture2D(tex, vec2((float(i) + 0.5) / ${TERRAIN_CRATER_TEX_W.toFixed(1)}, 0.375));
        }
        vec4 osoTerrBaseCutout(sampler2D tex, int i) {
          return texture2D(tex, vec2((float(i) + 0.5) / ${TERRAIN_CRATER_TEX_W.toFixed(1)}, 0.625));
        }
        float osoTerrHeRim(vec2 d, float seed) {
          float ang = dot(d, d) > 1e-12 ? atan(d.y, d.x) : 0.0;
          float j = sin(ang * 3.0 + seed * 0.8) * 0.032
                  + sin(ang * 5.0 + seed * 1.7) * 0.024
                  + cos(ang * 11.0 - seed * 2.3) * 0.016;
          return 0.94 + j;
        }`
            : ''
        }`
      : ''

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoWorldPos;
        varying vec3 vOsoWorldNorm;
        ${terrainUniformDecl}
        ${GLSL_HASH_NOISE}${
          hasCraters
            ? `
        float osoCraterCrack(vec3 p) {
          float a = 1.0 - abs(osoVNoise3(p) * 2.0 - 1.0);
          float b = 1.0 - abs(osoVNoise3(p * 2.15 + vec3(7.3, 1.9, -4.1)) * 2.0 - 1.0);
          float c = max(pow(a, 11.0), pow(b, 13.0) * 0.65);
          return smoothstep(0.45, 0.96, c);
        }`
            : ''
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float osoRoughMod = 0.0;
        float osoMetalMod = 0.0;
        float osoBumpH = 0.0;${
          hasCraters
            ? `
        float osoCraterMatBlend = 0.0;
        float osoCraterRough = 0.9;
        float osoCraterMetal = 0.03;
        float osoCraterSunVis = 1.0;
        float osoCraterAO = 1.0;
        float osoCraterNormBlend = 0.0;
        vec3 osoCraterWorldN = vec3(0.0, 1.0, 0.0);
        vec3 osoCraterGlow = vec3(0.0);`
            : ''
        }
        {
          vec3 wp = vOsoWorldPos;
          vec3 wn = normalize(vOsoWorldNorm);
          ${styleCode}
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + osoRoughMod, 0.06, 0.98);${
          hasCraters
            ? `
        if (osoCraterMatBlend > 0.001) {
          roughnessFactor = mix(roughnessFactor, osoCraterRough, osoCraterMatBlend);
        }`
            : ''
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = clamp(metalnessFactor + osoMetalMod, 0.0, 1.0);${
          hasCraters
            ? `
        if (osoCraterMatBlend > 0.001) {
          metalnessFactor = mix(metalnessFactor, osoCraterMetal, osoCraterMatBlend);
        }`
            : ''
        }`,
      )

    if (hasSplat) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {${
          hasCraters
            ? `
          if (osoCraterNormBlend > 0.001) {
            vec3 cViewN = normalize((viewMatrix * vec4(osoCraterWorldN, 0.0)).xyz);
            normal = normalize(mix(normal, cViewN, osoCraterNormBlend));
          }`
            : ''
        }
          vec3 vSigmaX = dFdx(-vViewPosition);
          vec3 vSigmaY = dFdy(-vViewPosition);
          vec3 vN = normal;
          vec3 R1 = cross(vSigmaY, vN);
          vec3 R2 = cross(vN, vSigmaX);
          float fDet = dot(vSigmaX, R1);
          if (abs(fDet) > 1e-6) {
            vec3 vGrad = sign(fDet) * (dFdx(osoBumpH) * R1 + dFdy(osoBumpH) * R2);
            float bumpFade = smoothstep(235.0, 16.0, length(vViewPosition));
            normal = normalize(abs(fDet) * vN - vGrad * bumpFade);
          }
        }`,
      )
    }

    if (hasCraters) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          if (osoCraterSunVis < 0.999) {
            reflectedLight.directDiffuse *= osoCraterSunVis;
            reflectedLight.directSpecular *= osoCraterSunVis;
          }
          if (osoCraterAO < 0.999) {
            reflectedLight.indirectDiffuse *= osoCraterAO;
            reflectedLight.indirectSpecular *= mix(0.45, 1.0, osoCraterAO);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += osoCraterGlow;`,
        )
    }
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

      float invSmoothstep(float lo, float hi, float x) {
        return 1.0 - smoothstep(lo, hi, x);
      }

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
          float dotC = invSmoothstep(0.022, 0.055, r);
          float ring = invSmoothstep(0.008, 0.032, abs(r - 0.34));
          float ticksH = invSmoothstep(0.008, 0.026, ay) * smoothstep(0.24, 0.28, ax) * invSmoothstep(0.42, 0.46, ax);
          float ticksV = invSmoothstep(0.008, 0.026, ax) * smoothstep(0.24, 0.28, ay) * invSmoothstep(0.42, 0.46, ay);
          ret = max(max(dotC * 1.35, ring * 0.85), max(ticksH, ticksV) * 0.95);
        } else if (uReticleId == 1) {
          // K-50 .50 BMG tactical mil-dot chevron reticle with BDC drop stadia
          float dotC = invSmoothstep(0.018, 0.05, r);
          float hLine = invSmoothstep(0.005, 0.016, ay) * smoothstep(0.14, 0.18, ax) * invSmoothstep(0.72, 0.78, ax);
          float vLine = invSmoothstep(0.005, 0.016, ax) * smoothstep(0.14, 0.18, ay) * invSmoothstep(0.72, 0.78, ay);
          float outerR = invSmoothstep(0.008, 0.028, abs(r - 0.56)) * step(0.14, min(ax, ay));
          float bdc = invSmoothstep(0.004, 0.015, abs(p.y + 0.28)) * invSmoothstep(0.11, 0.14, ax)
                    + invSmoothstep(0.004, 0.015, abs(p.y + 0.42)) * invSmoothstep(0.06, 0.09, ax);
          ret = max(max(dotC * 1.35, outerR * 0.65), max(max(hLine, vLine) * 0.8, bdc * 0.9));
        } else if (uReticleId == 2) {
          // SG-12 wide CQB buckshot spread ring + center bead
          float dotC = invSmoothstep(0.024, 0.065, r);
          float ring = invSmoothstep(0.012, 0.044, abs(r - 0.52));
          float gap = smoothstep(0.08, 0.15, min(ax, ay));
          ret = max(dotC * 1.2, ring * (0.45 + 0.55 * gap));
        } else if (uReticleId == 3) {
          // M-90 Railgun electromagnetic rangefinder brackets + pinpoint diamond
          float diamond = invSmoothstep(0.032, 0.085, ax + ay);
          float innerHole = smoothstep(0.02, 0.045, ax + ay);
          float hBars = invSmoothstep(0.005, 0.018, ay) * smoothstep(0.18, 0.22, ax) * invSmoothstep(0.66, 0.72, ax);
          float bracket = invSmoothstep(0.006, 0.022, abs(ax - 0.48)) * invSmoothstep(0.28, 0.32, ay);
          ret = max(max(diamond * (0.35 + 0.85 * innerHole), hBars * 0.85), bracket * 0.85);
        } else if (uReticleId == 4) {
          // X-4 Phaser thermal emitter aperture ring + inner core
          float dotC = invSmoothstep(0.025, 0.07, r);
          float ring = invSmoothstep(0.01, 0.036, abs(r - 0.42));
          float diag = invSmoothstep(0.006, 0.022, abs(ax - ay)) * smoothstep(0.2, 0.24, r) * invSmoothstep(0.52, 0.56, r);
          ret = max(max(dotC * 1.25, ring * 0.85), diag * 0.8);
        } else {
          // P-42 Micro-RMR precision surgical emitter dot + delicate micro-halo
          float dotC = invSmoothstep(0.024, 0.068, r);
          float microRing = invSmoothstep(0.008, 0.026, abs(r - 0.24)) * 0.52;
          ret = max(dotC * 1.4, microRing);
        }

        // Clip reticle cleanly inside lens window aperture
        float windowMask = invSmoothstep(0.84, 0.96, max(abs(centered.x), abs(centered.y)));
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

const GLSL_HEX_GRID = /* glsl */ `
// Exact analytical hexagonal tiling: returns vec4(distToEdge, cellCenterX, cellCenterY, hexRadius)
vec4 osoHexGrid(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  vec2 d = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
  vec2 id = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? hC.xy : hC.zw + 0.5;
  vec2 a = abs(d);
  float hexD = max(dot(a, s * 0.5), a.x);
  return vec4(0.5 - hexD, id.x, id.y, hexD);
}
`

/**
 * Molten-amber atmospheric re-entry bow-shock plasma shader for Aegis Mk-IV Orbital Drop Pods.
 * Smoothly blends incandescent white-gold stagnation heat -> molten amber shock sheath -> ionized cyan wake.
 */
export function createDropPodPlasmaMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uCyanShift: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vViewNorm;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNorm = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uCyanShift;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vViewNorm;
      varying vec3 vViewDir;
      ${GLSL_HASH_NOISE}

      void main() {
        // vUv.y = 0 at leading nose stagnation cap, 1 at upper trailing wake edge
        float y = clamp(vUv.y, 0.0, 1.0);
        float ndv = abs(dot(normalize(vViewNorm), normalize(vViewDir)));
        float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.55);

        // Rapid upward-streaming supersonic plasma turbulence filaments
        vec3 flowP = vec3(vLocalPos.x * 3.1, vLocalPos.y * 1.45 - uTime * 11.5, vLocalPos.z * 3.1);
        float turbA = osoFbm3(flowP);
        float turbB = osoVNoise3(vec3(vLocalPos.x * 6.8, vLocalPos.y * 3.4 - uTime * 21.0, vLocalPos.z * 6.8));
        float streaks = smoothstep(0.24, 0.86, turbA * 0.65 + turbB * 0.35);

        // Stagnation hot cap at leading nose tapering cleanly into shredded upper wake
        float noseCap = 1.0 - smoothstep(0.0, 0.44, y);
        float wakeFade = 1.0 - smoothstep(0.32, 0.98, y + (0.5 - streaks) * 0.24);
        float shell = clamp(noseCap * 1.15 + (0.28 + fresnel * 0.92) * (0.45 + 0.75 * streaks) * wakeFade, 0.0, 1.5);

        // Molten white-gold nose -> fiery orange-amber shock -> ionized electric-cyan upper slipstream!
        vec3 whiteHot = vec3(1.0, 0.96, 0.84);
        vec3 moltenAmber = vec3(1.0, 0.42, 0.09);
        vec3 ionizedCyan = vec3(0.24, 0.92, 1.0);

        float amberMix = smoothstep(0.06, 0.42, y - streaks * 0.12);
        float cyanMix = clamp(smoothstep(0.58, 0.96, y) * 0.78 + uCyanShift * 0.65, 0.0, 1.0);
        vec3 col = mix(whiteHot, moltenAmber, amberMix);
        col = mix(col, ionizedCyan, cyanMix);
        // Subtle incandescent flicker
        float flicker = 0.9 + 0.14 * sin(uTime * 52.0 + vLocalPos.y * 8.0);
        vec3 hdrCol = col * (2.6 + noseCap * 1.5 + fresnel * 1.1) * uIntensity * flicker;
        float alpha = clamp(shell * uIntensity * (1.0 - smoothstep(0.84, 1.0, y)), 0.0, 0.95);
        if (alpha <= 0.005) discard;
        gl_FragColor = vec4(hdrCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    toneMapped: false,
  })
}

/**
 * Supersonic electric-cyan Mach-diamond plasma thruster plume shader (used for both retro-braking & orbital boost-back).
 */
export function createDropPodThrusterMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrottle: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNorm = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThrottle;
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewDir;

      void main() {
        // Tapered LatheGeometry UV: vUv.y = 1.0 at nozzle throat, 0.0 at sharp exhaust tip
        float d = clamp(1.0 - vUv.y, 0.0, 1.0);
        float ndv = abs(dot(normalize(vViewNorm), normalize(vViewDir)));
        float coreMask = pow(clamp(ndv, 0.0, 1.0), 1.55);

        // Crisp supersonic Mach shock diamonds racing down the center axis
        float diamondWave = max(0.0, 0.5 + 0.5 * cos(d * 28.0 - uTime * 56.0));
        float diamonds = pow(diamondWave, 5.2) * (1.0 - d * 0.72) * coreMask;

        // Hot throat collar + soft axial fade
        float throat = exp(-d * 7.5);
        float lenFade = pow(max(0.0, 1.0 - d), 1.55);
        float flutter = 0.9 + 0.12 * sin(uTime * 74.0 + d * 19.0);

        vec3 throatWhite = vec3(0.95, 0.99, 1.0);
        vec3 plasmaCyan = vec3(0.14, 0.86, 1.0);
        vec3 outerBlue = vec3(0.08, 0.36, 0.95);

        vec3 col = mix(outerBlue, plasmaCyan, clamp(coreMask * 1.2 + lenFade * 0.25, 0.0, 1.0));
        col = mix(col, throatWhite, clamp(throat * 0.75 + diamonds * 0.95, 0.0, 1.0));

        float energy = (lenFade * (0.28 + 0.62 * coreMask) + diamonds * 1.35 + throat * 0.75) * uThrottle * flutter;
        float alpha = clamp(energy * 0.88, 0.0, 0.96);
        if (alpha <= 0.005) discard;
        gl_FragColor = vec4(col * (1.55 + diamonds * 2.25 + throat * 1.25) * uThrottle, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    toneMapped: false,
  })
}

/**
 * Aegis Hard-Light Tactical Ballistic Shield shader:
 * Crisp analytical hexagonal lattice, Fresnel edge brilliance, sweeping deployment laser line,
 * and localized white-cyan ripple shockwave on ballistic impact!
 */
export function createHardLightShieldMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeploy: { value: 0.0 },
      uOpacity: { value: 1.0 },
      uImpactFlash: { value: 0.0 },
      uImpactUv: { value: new T.Vector2(0.5, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNorm = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDeploy;
      uniform float uOpacity;
      uniform float uImpactFlash;
      uniform vec2 uImpactUv;
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewDir;
      ${GLSL_HEX_GRID}

      void main() {
        if (uDeploy <= 0.005 || uOpacity <= 0.005) discard;
        if (vUv.y > uDeploy + 0.025) discard;

        float ndv = abs(dot(normalize(vViewNorm), normalize(vViewDir)));
        float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.8);

        // Analytical hex energy lattice
        vec2 hexUv = vec2(vUv.x * 11.5, vUv.y * 5.8);
        vec4 hx = osoHexGrid(hexUv);
        float hexEdge = 1.0 - smoothstep(0.022, 0.068, hx.x);
        float cellPhase = fract(sin(dot(hx.yz, vec2(127.1, 311.7))) * 43758.5453);
        float cellShimmer = 0.72 + 0.28 * sin(uTime * 3.8 + cellPhase * 6.2831);

        // Subtle corporate telemetry scanline sweeping vertically
        float scan = exp(-abs(fract(vUv.y - uTime * 0.48) - 0.5) * 28.0) * 0.45;

        // Crisp emitter base bar, armored top hard-light crest & side pylon rails
        float botRail = 1.0 - smoothstep(0.0, 0.085, vUv.y);
        float topRail = smoothstep(0.90, 0.99, vUv.y) * smoothstep(0.88, 1.0, uDeploy);
        float sideRails = (1.0 - smoothstep(0.0, 0.055, vUv.x)) + smoothstep(0.945, 1.0, vUv.x);

        // Blazing leading projection beam during deployment / collapse sweep
        float deployBeam = exp(-abs(vUv.y - uDeploy) * 44.0) * (1.0 - smoothstep(0.96, 1.0, uDeploy));

        // Reactive localized concentric ripple ring on ballistic impact!
        float impDist = length((vUv - uImpactUv) * vec2(1.65, 1.0));
        float rippleRad = (1.0 - clamp(uImpactFlash, 0.0, 1.0)) * 0.85;
        float rippleRing = exp(-abs(impDist - rippleRad) * 26.0) * uImpactFlash;
        float impCore = exp(-impDist * 7.5) * uImpactFlash;
        float impHex = (rippleRing * 1.4 + impCore * 1.2) * (0.4 + 0.9 * hexEdge);

        vec3 baseCyan = vec3(0.06, 0.72, 0.98);
        vec3 brightCyan = vec3(0.28, 0.95, 1.0);
        vec3 hotWhite = vec3(0.95, 1.0, 1.0);

        float fieldFill = (0.12 + 0.22 * fresnel) * cellShimmer;
        float gridGlow = hexEdge * (0.58 + 0.45 * fresnel + scan) * cellShimmer;
        float borderGlow = (botRail * 1.15 + topRail * 1.38 + sideRails * 0.92);

        vec3 col = baseCyan * fieldFill + brightCyan * (gridGlow + borderGlow * 0.85 + scan * 0.55);
        col += hotWhite * (deployBeam * 2.4 + impHex * 2.8 + topRail * 0.42);

        float alpha = clamp(
          (fieldFill + gridGlow * 0.88 + borderGlow * 0.68 + deployBeam + impHex) * uOpacity,
          0.0,
          0.95
        );
        gl_FragColor = vec4(col * 1.65, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    toneMapped: false,
  })
}

/**
 * Touchdown Holographic Tactical Sonar Ring shader:
 * Crisp double-edged cyan radar sweep with degree tick marks and hex wake trailing behind the front.
 */
export function createDropPodSonarMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uTime;
      varying vec2 vUv;
      ${GLSL_HEX_GRID}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || uProgress <= 0.001 || uProgress >= 0.999) discard;

        float front = clamp(uProgress, 0.02, 0.98);
        // Sharp primary wavefront + trailing echo ring
        float primary = exp(-abs(r - front) * 46.0);
        float echo = exp(-abs(r - max(0.0, front - 0.13)) * 34.0) * 0.45 * step(0.14, front);

        // Corporate degree compass ticks along the sweeping wavefront
        float ang = dot(p, p) > 1e-12 ? atan(p.y, p.x) : 0.0;
        float ticks = smoothstep(0.72, 0.96, cos(ang * 36.0)) * exp(-abs(r - (front - 0.035)) * 42.0) * 0.72;

        // Subtle holographic hex-grid sweep wake just behind the wavefront
        float wakeBand = smoothstep(front - 0.24, front - 0.02, r) * (1.0 - smoothstep(front - 0.01, front + 0.015, r));
        vec4 hx = osoHexGrid(p * 14.0);
        float hexLine = (1.0 - smoothstep(0.03, 0.085, hx.x)) * wakeBand * 0.48;

        float fade = (1.0 - smoothstep(0.52, 1.0, uProgress)) * smoothstep(0.0, 0.07, uProgress);
        float intensity = (primary * 1.35 + echo + ticks + hexLine) * fade;
        if (intensity <= 0.004) discard;

        vec3 col = mix(vec3(0.18, 0.88, 1.0), vec3(0.92, 1.0, 1.0), clamp(primary * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col * 2.25 * intensity, clamp(intensity, 0.0, 0.92));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    toneMapped: false,
  })
}

export type NaniteDissolveUniforms = {
  uDissolve: { value: number }
  uTime: { value: number }
  uBaseY: { value: number }
}

/**
 * Inject Aegis IP-Denial Nanite Reclamation hex-grid dissolve shader into a plinth PBR MeshStandardMaterial.
 * At uDissolve = 0: renders as normal PBR armor. As uDissolve sweeps 0 -> 1: peels away hex tiles top-down
 * along a unified world-height white-cyan ionized reclamation scanline!
 */
export function applyNaniteDissolveShader(mat: T.MeshStandardMaterial, uniforms: NaniteDissolveUniforms) {
  mat.customProgramCacheKey = () => 'oso-pod-nanite-dissolve-v1'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = uniforms.uDissolve
    shader.uniforms.uTime = uniforms.uTime
    shader.uniforms.uBaseY = uniforms.uBaseY

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNaniteLocalPos;
        varying float vNaniteWorldY;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vNaniteLocalPos = transformed;
        vNaniteWorldY = (modelMatrix * vec4(transformed, 1.0)).y;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDissolve;
        uniform float uTime;
        uniform float uBaseY;
        varying vec3 vNaniteLocalPos;
        varying float vNaniteWorldY;
        ${GLSL_HEX_GRID}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uDissolve > 0.001) {
          float relY = vNaniteWorldY - uBaseY;
          vec2 hexCoord = vec2(vNaniteLocalPos.x * 6.8 + vNaniteLocalPos.z * 5.2, relY * 9.2);
          vec4 hx = osoHexGrid(hexCoord);
          float cellRand = fract(sin(dot(hx.yz, vec2(127.1, 311.7))) * 43758.5453);
          float hexBorder = 1.0 - smoothstep(0.03, 0.11, hx.x);
          // Sweep top-down across plinth (relY in -0.04..0.98) with staggered per-hex-tile vaporization
          float hNorm = clamp((relY + 0.04) / 1.02, 0.0, 1.0);
          float mask = (1.0 - hNorm) + cellRand * 0.16;
          float front = uDissolve * 1.24 - 0.04;
          if (mask < front) discard;
          float distToFront = mask - front;
          float band = 1.0 - smoothstep(0.0, 0.16, distToFront);
          float hotLip = 1.0 - smoothstep(0.0, 0.045, distToFront);
          vec3 naniteCol = mix(vec3(0.18, 0.92, 1.0), vec3(0.95, 1.0, 1.0), hotLip);
          totalEmissiveRadiance += naniteCol * (band * (1.35 + hexBorder * 2.5) + hotLip * 3.6);
        }`,
      )
  }
}
