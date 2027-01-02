import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, group, metal, polymer, random, surface, type Vec } from './art'
import { SUN_DIRECTION } from './shaders'

export type CarveMode = 'he' | 'nova'

export type CarveOptions = {
  heavyRubble?: boolean
  mega?: boolean
  /** Skip floor/ground cratering (e.g. SG-12 Breacher Slug punching wall/cover holes without burning floor crater slots). */
  skipGround?: boolean
  /** External heightfield crater (e.g. Sector 06 TerrainChunkManager) for GPU carveFloorOnly slab cutouts without spawning duplicate CSG floor patches. */
  externalGround?: { floorY: number; groundRadius: number }
}

export type CarvableBoxSpec = {
  collider?: R.Collider
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  yaw: number
  isFloor?: boolean
  isBase?: boolean
  indestructible?: boolean
  /** Total solid earth/rock depth (meters) beneath an elevated terrain floor top surface (clamps crater depth inside hill). */
  floorThickness?: number
  /** Minimum horizontal clearance (meters) from outer cliff edges when carving craters on an elevated terrain plateau. */
  cliffRimMargin?: number
  /** Shared outer horizontal footprint bounds for tiled elevated terrain plateaus (so internal cutout seams are not treated as cliff rims). */
  floorBounds?: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** Visual-only elevated structure (watchtower cab, skylight beam, mullion, radar pedestal) tracked for structural support & collapse. */
  visualOnly?: boolean
  /** Opt out of structural collapse (e.g. permanent terrain bluffs or perimeter boundary cliffs). */
  noCollapse?: boolean
  /** Material flavor for collapse rubble & debris VFX. */
  structureMaterial?: 'concrete' | 'metal'
  /** Extra visual exclusion padding (meters) when this whole box collapses (e.g. shipping container door latches & exterior labels). */
  collapsePad?: number
  /** Optional animated/dynamic child meshes (radar dishes, flags, beacons) hidden when this box collapses and restored on reset(). */
  attachedObjects?: readonly T.Object3D[]
  /** Optional open-world streaming zone ID (base, minor POI, or corridor landmark) for syncing collider & visualOnly boxes on stream in/out. */
  streamZoneId?: string
}

export type CollapseBoxRecord = {
  cx: number
  cy: number
  cz: number
  yaw: number
  hx: number
  hy: number
  hz: number
  mode: CarveMode
  isBase: boolean
}

export type CollapsedPieceEvent = {
  center: Vec
  size: Vec
  volume: number
  mode: CarveMode
  material: 'concrete' | 'metal'
  wasVaporized: boolean
}

type LocalBox = {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

type TrackedBox = CarvableBoxSpec & {
  cos: number
  sin: number
  carved: boolean
  collapsed: boolean
  craterRemoved: boolean
  streamDisabled: boolean
  initiallyGrounded: boolean
  leaves: LocalBox[]
  subColliders: R.Collider[]
}

export type CarveRecord = {
  id: number
  center: Vec
  radius: number
  mode: CarveMode
  heat: number
  seed: number
  groundRadius: number
  floorY: number
  maxCraterDepth: number
  externalGround?: boolean
}

type CapUniformBag = {
  uCenter: { value: Vec }
  uRadius: { value: number }
  uMode: { value: number }
  uHeat: { value: number }
  uSeed: { value: number }
  uSelfIdx: { value: number }
  uBoxCount: { value: number }
  uBoxPosYaw: { value: T.Vector4[] }
  uBoxHalf: { value: T.Vector4[] }
}

type CavityCapSlot = {
  mesh: T.Mesh
  mat: T.MeshStandardMaterial
  capUniforms: CapUniformBag
  active: boolean
  recordIdx: number
  boxes: TrackedBox[]
}

type GroundConformMeta = {
  x: number
  z: number
  sink: number
  baseRot: T.Euler
  collider?: R.Collider
  halfExtents?: Vec
  baseY: number
}

type UnifiedCraterPatch = {
  mesh: T.Mesh
  collider: R.Collider
  key: string
}

export type CarveUniforms = {
  uCarveCount: { value: number }
  uCollapseCount: { value: number }
  uDestructTex: { value: T.DataTexture }
  dataBuf: Float32Array
}

export const MAX_CARVES = 96
export const MAX_COLLAPSES = 64
const DATA_TEX_W = 128
const DATA_TEX_H = 8
const MAX_CAP_SLOTS = 64
const MAX_CAP_BOXES = 14
const MAX_WALL_LEAVES = 256
const MAX_FLOOR_LEAVES = 768
const MIN_PEEL_THICKNESS = 0.08
const MERGE_EPS = 1e-4
const DEFAULT_COLLIDER_GROUPS = 0xffffffff >>> 0

const _tmpQuat = new T.Quaternion()
const _slopeQuat = new T.Quaternion()
const _rotQuat = new T.Quaternion()
const _surfNorm = new V(0, 1, 0)
const _up = new V(0, 1, 0)
const _tmpWorldPos = new V()
const _tmpFullBox: LocalBox = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 }

function createCarveUniforms(): CarveUniforms {
  const dataBuf = new Float32Array(DATA_TEX_W * DATA_TEX_H * 4)
  for (let i = 0; i < MAX_CARVES; i++) {
    dataBuf[i * 4 + 1] = -9999
  }
  const tex = new T.DataTexture(dataBuf, DATA_TEX_W, DATA_TEX_H, T.RGBAFormat, T.FloatType)
  tex.minFilter = T.NearestFilter
  tex.magFilter = T.NearestFilter
  tex.wrapS = T.ClampToEdgeWrapping
  tex.wrapT = T.ClampToEdgeWrapping
  tex.generateMipmaps = false
  tex.flipY = false
  tex.needsUpdate = true
  return {
    uCarveCount: { value: 0 },
    uCollapseCount: { value: 0 },
    uDestructTex: { value: tex },
    dataBuf,
  }
}

const _novaCapOut = { depth: 0, rCap: 0, yCap: 0 }

/** Exact constant-curvature spherical cap parameters matching both TS geometry and GLSL per-pixel shading! */
function novaCapParams(rCut: number, maxDepthCap = 0): { depth: number; rCap: number; yCap: number } {
  const stdDepth = rCut >= 10 ? Math.min(rCut * 0.46, 4.6) : Math.min(rCut * 0.5, 2.35)
  const depth = maxDepthCap > 0.15 ? Math.min(stdDepth, maxDepthCap) : stdDepth
  const rCap = (rCut * rCut + depth * depth) / (2 * Math.max(0.001, depth))
  _novaCapOut.depth = depth
  _novaCapOut.rCap = rCap
  _novaCapOut.yCap = rCap - depth
  return _novaCapOut
}

const CRATER_RIM_Y = -0.016
const CRATER_CLIP_Y = CRATER_RIM_Y + 0.005

/**
 * Exact smooth multi-harmonic HE ground crater perimeter factor (`[0.82, 1.00]`), shared 1:1 across
 * TypeScript mesh/physics generation, CPU `isPointCarved`, and all GLSL carve/crater shaders so
 * crater walls ALWAYS seal flush against the ground & floor slabs with zero gaps from any camera angle!
 */
function evalHeRimFactor(dx: number, dz: number, seed: number): number {
  const ang = Math.atan2(dz, dx)
  const j =
    Math.sin(ang * 3 + seed * 0.8) * 0.032 +
    Math.sin(ang * 5 + seed * 1.7) * 0.036 +
    Math.cos(ang * 9 - seed * 2.3) * 0.022
  return 0.91 + j
}

const GLSL_CARVE_HELPERS = /* glsl */ `
vec4 osoCarveSphere(sampler2D tex, int i) {
  return texture2D(tex, vec2((float(i) + 0.5) / ${DATA_TEX_W.toFixed(1)}, 0.0625));
}
vec4 osoCarveMeta(sampler2D tex, int i) {
  return texture2D(tex, vec2((float(i) + 0.5) / ${DATA_TEX_W.toFixed(1)}, 0.1875));
}
vec4 osoCollapsePosYaw(sampler2D tex, int i) {
  return texture2D(tex, vec2((float(i) + 0.5) / ${DATA_TEX_W.toFixed(1)}, 0.3125));
}
vec4 osoCollapseHalf(sampler2D tex, int i) {
  return texture2D(tex, vec2((float(i) + 0.5) / ${DATA_TEX_W.toFixed(1)}, 0.4375));
}
vec4 osoCarveFloor(sampler2D tex, int i) {
  return texture2D(tex, vec2((float(i) + 0.5) / ${DATA_TEX_W.toFixed(1)}, 0.5625));
}
bool osoPointInCollapsed(sampler2D tex, int count, vec3 wp, float pad) {
  for (int bi = 0; bi < ${MAX_COLLAPSES}; bi++) {
    if (bi >= count) break;
    vec4 bp = osoCollapsePosYaw(tex, bi);
    vec4 bh = osoCollapseHalf(tex, bi);
    vec3 d = wp - bp.xyz;
    if (abs(d.y) > bh.y + pad) continue;
    float maxH = max(bh.x, bh.z) * 1.45 + pad;
    if (abs(d.x) > maxH || abs(d.z) > maxH) continue;
    float cc = cos(bp.w);
    float ss = sin(bp.w);
    float lx = d.x * cc - d.z * ss;
    float lz = d.x * ss + d.z * cc;
    if (abs(lx) <= bh.x + pad && abs(lz) <= bh.z + pad) return true;
  }
  return false;
}
float osoCarveDirJag(vec3 dir, float seed) {
  vec3 q = dir * 3.1 + vec3(seed * 1.7, seed * 0.9, -seed * 1.3);
  float a = sin(q.x * 1.7 + cos(q.z * 2.1)) * cos(q.y * 1.9 + sin(q.x * 1.3));
  float b = sin(q.z * 3.8 - q.x * 2.9 + seed) * cos(q.y * 3.4 + q.z * 2.2);
  return a * 0.62 + b * 0.38;
}
float osoCarveJag(vec3 p, float seed) {
  vec3 q = p * 2.15 + vec3(seed * 1.7, seed * 0.9, -seed * 1.3);
  float a = sin(q.x * 1.7 + cos(q.z * 2.1)) * cos(q.y * 1.9 + sin(q.x * 1.3));
  float b = sin(q.z * 3.8 - q.x * 2.9 + seed) * cos(q.y * 3.4 + q.z * 2.2);
  return a * 0.62 + b * 0.38;
}
float osoHeRimFactor(vec2 d, float seed) {
  float ang = dot(d, d) > 1e-12 ? atan(d.y, d.x) : 0.0;
  float j = sin(ang * 3.0 + seed * 0.8) * 0.032
          + sin(ang * 5.0 + seed * 1.7) * 0.036
          + cos(ang * 9.0 - seed * 2.3) * 0.022;
  return 0.91 + j;
}
float osoCarveHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float osoCarveNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(osoCarveHash31(i), osoCarveHash31(i + vec3(1,0,0)), f.x),
        mix(osoCarveHash31(i + vec3(0,1,0)), osoCarveHash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(osoCarveHash31(i + vec3(0,0,1)), osoCarveHash31(i + vec3(1,0,1)), f.x),
        mix(osoCarveHash31(i + vec3(0,1,1)), osoCarveHash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
`

/**
 * Inject GPU world-space carving (exact Nova spheres + jagged HE breaches + crisp seared obsidian rims
 * + collapsed structural OBB pruning) directly into any static Three.js world material.
 * Chains safely after any existing `onBeforeCompile` hook (e.g. `enhanceWorldSurfaceMaterial`).
 */
export function injectCarveUniforms(
  mat: T.Material,
  uniforms: CarveUniforms,
  keySuffix = 'carve-v4',
  novaOnly = false,
  floorOnly = false,
) {
  if (mat.userData.__osoCarveInjected) return
  mat.userData.__osoCarveInjected = true
  const prevCompile = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey
  const fullKey = `${keySuffix}${novaOnly ? '-nova' : ''}${floorOnly ? '-floor' : ''}`
  mat.customProgramCacheKey = function () {
    const base = prevKey ? prevKey.call(this) : ''
    return `${base}#${fullKey}`
  }
  mat.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer)
    shader.uniforms.uCarveCount = uniforms.uCarveCount
    shader.uniforms.uCollapseCount = uniforms.uCollapseCount
    shader.uniforms.uDestructTex = uniforms.uDestructTex

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveWp;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 osoCarveP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          osoCarveP = instanceMatrix * osoCarveP;
        #endif
        vOsoCarveWp = (modelMatrix * osoCarveP).xyz;`,
      )

    const hasEmissive = shader.fragmentShader.includes('#include <emissivemap_fragment>')
    const floorOnlyLoopBody = /* glsl */ `
          for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
            if (ci >= uCarveCount) break;
            vec4 cmt = osoCarveMeta(uDestructTex, ci);
            if (cmt.w < 0.45) continue;
            vec4 cfl = osoCarveFloor(uDestructTex, ci);
            if (abs(vOsoCarveWp.y - cfl.x) > 0.24) continue;
            vec4 csp = osoCarveSphere(uDestructTex, ci);
            if (cmt.x > 1.5) {
              vec2 gD = vOsoCarveWp.xz - csp.xz;
              float gSq = dot(gD, gD);
              float gMax = cmt.w + 0.3;
              if (gSq > gMax * gMax) continue;
              float effDist = sqrt(gSq);
              float cutR = cmt.w;
              if (effDist < cutR) discard;
              float rimChar = 1.0 - smoothstep(cutR, cutR + 0.24, effDist);
              if (rimChar > 0.005) {
                float coreLip = 1.0 - smoothstep(cutR, cutR + 0.09, effDist);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.015, 0.018), rimChar * 0.72 + coreLip * 0.26);
                float edgeHeat = (1.0 - smoothstep(cutR, cutR + 0.065, effDist)) * cmt.y;
                if (edgeHeat > 0.01) {
                  vec3 hotCol = mix(vec3(1.5, 0.34, 0.04), vec3(1.1, 1.8, 2.2), clamp(cmt.y * 1.6 - 0.85, 0.0, 1.0));
                  osoCarveGlow += hotCol * (edgeHeat * edgeHeat * 1.45);
                }
              }
            }${
              novaOnly
                ? ''
                : ` else if (cmt.x > 0.5) {
              vec2 gD = vOsoCarveWp.xz - csp.xz;
              float gSq = dot(gD, gD);
              float gMax = cmt.w * 1.05 + 1.35;
              if (gSq > gMax * gMax) continue;
              float effDist = sqrt(gSq);
              float effR = cmt.w * osoHeRimFactor(gD, cmt.z);
              if (effDist < effR) discard;
              float jag = osoCarveJag(vOsoCarveWp, cmt.z);
              float scorchPad = 0.95 + 0.24 * jag;
              float scorch = 1.0 - smoothstep(effR, effR + max(0.35, scorchPad), effDist);
              if (scorch > 0.005) {
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.035, 0.03), scorch * 0.82);
                float edgeBand = (1.0 - smoothstep(effR, effR + 0.18, effDist)) * cmt.y;
                osoCarveGlow += vec3(2.0, 0.48, 0.08) * (edgeBand * edgeBand * 1.7);
              }
            }`
            }
          }`

    const heBranch = novaOnly
      ? ''
      : ` else if (cmt.x > 0.5) {
              // High Explosive: jagged concussive demolition edge + charred blast soot halo
              if (osoIsGroundSurf) {
                if (cmt.w < 0.45 || cfl.x > 0.20) continue;
                vec2 gD = vOsoCarveWp.xz - csp.xz;
                float gSq = dot(gD, gD);
                float gMax = cmt.w * 1.05 + 1.35;
                if (gSq > gMax * gMax) continue;
                float effDist = sqrt(gSq);
                float effR = cmt.w * osoHeRimFactor(gD, cmt.z);
                if (effDist < effR) discard;
                float jag = osoCarveJag(vOsoCarveWp, cmt.z);
                float scorchPad = 0.95 + 0.24 * jag;
                float scorch = 1.0 - smoothstep(effR, effR + max(0.35, scorchPad), effDist);
                if (scorch > 0.005) {
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.035, 0.03), scorch * 0.82);
                  float edgeBand = (1.0 - smoothstep(effR, effR + 0.18, effDist)) * cmt.y;
                  osoCarveGlow += vec3(2.0, 0.48, 0.08) * (edgeBand * edgeBand * 1.7);
                }
              } else {
                vec3 cDiff = vOsoCarveWp - csp.xyz;
                float cSq = dot(cDiff, cDiff);
                float cMax = csp.w * 1.04 + 1.15;
                if (cSq > cMax * cMax) continue;
                float cDist = sqrt(cSq);
                vec3 cDir = cDist > 1e-5 ? (cDiff / cDist) : vec3(0.0, 1.0, 0.0);
                float jag = osoCarveDirJag(cDir, cmt.z);
                float effR = csp.w * (0.88 + 0.14 * jag);
                if (cDist < effR) discard;
                float scorch = 1.0 - smoothstep(effR, effR + 0.95, cDist);
                if (scorch > 0.005) {
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.035, 0.03), scorch * 0.82);
                  float edgeBand = (1.0 - smoothstep(effR, effR + 0.18, cDist)) * cmt.y;
                  osoCarveGlow += vec3(2.0, 0.48, 0.08) * (edgeBand * edgeBand * 1.7);
                }
              }
            }`

    const fullLoopBody = /* glsl */ `
          vec3 osoFCross = cross(dFdx(vOsoCarveWp), dFdy(vOsoCarveWp));
          float osoFLen = length(osoFCross);
          bool osoIsGroundSurf =
            vOsoCarveWp.y < -0.005 ||
            (vOsoCarveWp.y < 0.055 && osoFLen > 1e-8 && abs(osoFCross.y) > 0.72 * osoFLen);
          ${
            novaOnly
              ? ''
              : `if (uCollapseCount > 0 && !osoIsGroundSurf && vOsoCarveWp.y > 0.045) {
            if (osoPointInCollapsed(uDestructTex, uCollapseCount, vOsoCarveWp, 0.045)) discard;
          }`
          }
          for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
            if (ci >= uCarveCount) break;
            vec4 csp = osoCarveSphere(uDestructTex, ci);
            vec4 cmt = osoCarveMeta(uDestructTex, ci);
            vec4 cfl = osoCarveFloor(uDestructTex, ci);
            if (cmt.x > 1.5) {
              // Nova sphere: razor-exact mathematical spherical void + tight seared volcanic obsidian lip!
              if (osoIsGroundSurf) {
                if (cmt.w < 0.45 || cfl.x > 0.20) continue;
                vec2 gD = vOsoCarveWp.xz - csp.xz;
                float gSq = dot(gD, gD);
                float gMax = cmt.w + 0.3;
                if (gSq > gMax * gMax) continue;
                float effDist = sqrt(gSq);
                float cutR = cmt.w;
                if (effDist < cutR) discard;
                float rimChar = 1.0 - smoothstep(cutR, cutR + 0.24, effDist);
                if (rimChar > 0.005) {
                  float coreLip = 1.0 - smoothstep(cutR, cutR + 0.09, effDist);
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.015, 0.018), rimChar * 0.72 + coreLip * 0.26);
                  float edgeHeat = (1.0 - smoothstep(cutR, cutR + 0.065, effDist)) * cmt.y;
                  if (edgeHeat > 0.01) {
                    vec3 hotCol = mix(vec3(1.5, 0.34, 0.04), vec3(1.1, 1.8, 2.2), clamp(cmt.y * 1.6 - 0.85, 0.0, 1.0));
                    osoCarveGlow += hotCol * (edgeHeat * edgeHeat * 1.45);
                  }
                }
              } else {
                vec3 cDiff = vOsoCarveWp - csp.xyz;
                float cSq = dot(cDiff, cDiff);
                float cMax = csp.w + 0.3;
                if (cSq > cMax * cMax) continue;
                float effDist = sqrt(cSq);
                float cutR = csp.w;
                if (effDist < cutR) discard;
                float rimChar = 1.0 - smoothstep(cutR, cutR + 0.24, effDist);
                if (rimChar > 0.005) {
                  float coreLip = 1.0 - smoothstep(cutR, cutR + 0.09, effDist);
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.015, 0.018), rimChar * 0.72 + coreLip * 0.26);
                  float edgeHeat = (1.0 - smoothstep(cutR, cutR + 0.065, effDist)) * cmt.y;
                  if (edgeHeat > 0.01) {
                    vec3 hotCol = mix(vec3(1.5, 0.34, 0.04), vec3(1.1, 1.8, 2.2), clamp(cmt.y * 1.6 - 0.85, 0.0, 1.0));
                    osoCarveGlow += hotCol * (edgeHeat * edgeHeat * 1.45);
                  }
                }
              }
            }${heBranch}
          }`

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveWp;
        uniform int uCarveCount;
        uniform int uCollapseCount;
        uniform sampler2D uDestructTex;
        ${GLSL_CARVE_HELPERS}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 osoCarveGlow = vec3(0.0);
        if (${floorOnly ? 'uCarveCount > 0' : 'uCarveCount > 0 || uCollapseCount > 0'}) {
          ${floorOnly ? floorOnlyLoopBody : fullLoopBody}
        }`,
      )

    if (hasEmissive) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += osoCarveGlow;`,
      )
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `outgoingLight += osoCarveGlow;
        #include <opaque_fragment>`,
      )
    }
  }
  mat.needsUpdate = true
}

/**
 * Inject discard-only GPU world-space carving onto static blood pools and instanced micro-spatters
 * so fragments overhanging HE/Nova breaches or collapsed structures are clipped cleanly without altering color
 * or hiding blood that lands inside walkable sculpted ground craters (y <= minDiscardY).
 */
export function injectCarveDiscardOnly(mat: T.Material, uniforms: CarveUniforms, minDiscardY = -0.005) {
  if (mat.userData.__osoCarveDiscardInjected) return
  mat.userData.__osoCarveDiscardInjected = true
  const prevCompile = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey
  const keySuffix = `carve-discard-v2-${minDiscardY.toFixed(4)}`
  const minYStr = minDiscardY.toFixed(4)
  mat.customProgramCacheKey = function () {
    const base = prevKey && prevKey !== T.Material.prototype.customProgramCacheKey ? prevKey.call(this) : ''
    return base ? `${base}#${keySuffix}` : keySuffix
  }
  mat.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer)
    shader.uniforms.uCarveCount = uniforms.uCarveCount
    shader.uniforms.uCollapseCount = uniforms.uCollapseCount
    shader.uniforms.uDestructTex = uniforms.uDestructTex

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveWp;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 osoCarveP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          osoCarveP = instanceMatrix * osoCarveP;
        #endif
        vOsoCarveWp = (modelMatrix * osoCarveP).xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveWp;
        uniform int uCarveCount;
        uniform int uCollapseCount;
        uniform sampler2D uDestructTex;
        ${GLSL_CARVE_HELPERS}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if ((uCarveCount > 0 || uCollapseCount > 0) && vOsoCarveWp.y > ${minYStr}) {
          vec3 osoFCross = cross(dFdx(vOsoCarveWp), dFdy(vOsoCarveWp));
          float osoFLen = length(osoFCross);
          bool osoIsFlatUp = osoFLen > 1e-8 && abs(osoFCross.y) > 0.72 * osoFLen;
          bool osoIsZeroGround = vOsoCarveWp.y < 0.055 && osoIsFlatUp;
          if (uCollapseCount > 0 && !osoIsZeroGround && vOsoCarveWp.y > 0.045) {
            if (osoPointInCollapsed(uDestructTex, uCollapseCount, vOsoCarveWp, 0.045)) discard;
          }
          for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
            if (ci >= uCarveCount) break;
            vec4 csp = osoCarveSphere(uDestructTex, ci);
            vec4 cmt = osoCarveMeta(uDestructTex, ci);
            vec4 cfl = osoCarveFloor(uDestructTex, ci);
            if (osoIsZeroGround && cfl.x >= 0.20) continue;
            if (cfl.x > 0.15 && cmt.w >= 0.45 && vOsoCarveWp.y < cfl.x - 0.005) {
              vec2 cD = vOsoCarveWp.xz - csp.xz;
              float cLim = cmt.w + 0.15;
              if (dot(cD, cD) < cLim * cLim) continue;
            }
            bool osoOnFloor = osoIsZeroGround || (osoIsFlatUp && abs(vOsoCarveWp.y - cfl.x) < 0.18);
            if (cmt.x > 1.5) {
              if (osoOnFloor) {
                if (cmt.w >= 0.45) {
                  vec2 gD = vOsoCarveWp.xz - csp.xz;
                  float lim = cmt.w + 0.012;
                  if (dot(gD, gD) < lim * lim) discard;
                }
              } else {
                vec3 cDiff = vOsoCarveWp - csp.xyz;
                float lim = csp.w + 0.012;
                if (dot(cDiff, cDiff) < lim * lim) discard;
              }
            } else if (cmt.x > 0.5) {
              if (osoOnFloor) {
                if (cmt.w >= 0.45) {
                  vec2 gD = vOsoCarveWp.xz - csp.xz;
                  float gSq = dot(gD, gD);
                  float gMax = cmt.w * 1.04 + 0.04;
                  if (gSq < gMax * gMax && sqrt(gSq) < cmt.w * osoHeRimFactor(gD, cmt.z) + 0.012) discard;
                }
              } else {
                vec3 cDiff = vOsoCarveWp - csp.xyz;
                float cSq = dot(cDiff, cDiff);
                float cMax = csp.w * 1.04 + 0.04;
                if (cSq < cMax * cMax) {
                  float cDist = sqrt(cSq);
                  vec3 cDir = cDist > 1e-5 ? (cDiff / cDist) : vec3(0.0, 1.0, 0.0);
                  float jag = osoCarveDirJag(cDir, cmt.z);
                  float effR = csp.w * (0.88 + 0.14 * jag);
                  if (cDist < effR + 0.012) discard;
                }
              }
            }
          }
        }`,
      )
  }
  mat.needsUpdate = true
}

/**
 * Custom directional shadow-map depth material so sunlight pours accurately through carved
 * Nova spheres, HE wall breaches, and collapsed structures!
 */
function createCarveDepthMaterial(uniforms: CarveUniforms, novaOnly = false): T.MeshDepthMaterial {
  const mat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  const key = novaOnly ? 'oso-carve-depth-v3-nova' : 'oso-carve-depth-v3'
  mat.customProgramCacheKey = () => key
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCarveCount = uniforms.uCarveCount
    shader.uniforms.uCollapseCount = uniforms.uCollapseCount
    shader.uniforms.uDestructTex = uniforms.uDestructTex
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveDepthWp;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 osoDepthP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          osoDepthP = instanceMatrix * osoDepthP;
        #endif
        vOsoCarveDepthWp = (modelMatrix * osoDepthP).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveDepthWp;
        uniform int uCarveCount;
        uniform int uCollapseCount;
        uniform sampler2D uDestructTex;
        ${GLSL_CARVE_HELPERS}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (uCarveCount > 0 || uCollapseCount > 0) {
          vec3 osoFCross = cross(dFdx(vOsoCarveDepthWp), dFdy(vOsoCarveDepthWp));
          float osoFLen = length(osoFCross);
          bool osoIsGroundSurf =
            vOsoCarveDepthWp.y < -0.005 ||
            (vOsoCarveDepthWp.y < 0.055 && osoFLen > 1e-8 && abs(osoFCross.y) > 0.72 * osoFLen);
          ${
            novaOnly
              ? ''
              : `if (uCollapseCount > 0 && !osoIsGroundSurf && vOsoCarveDepthWp.y > 0.045) {
            if (osoPointInCollapsed(uDestructTex, uCollapseCount, vOsoCarveDepthWp, 0.045)) discard;
          }`
          }
          for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
            if (ci >= uCarveCount) break;
            vec4 csp = osoCarveSphere(uDestructTex, ci);
            vec4 cmt = osoCarveMeta(uDestructTex, ci);
            vec4 cfl = osoCarveFloor(uDestructTex, ci);
            if (cmt.x > 1.5) {
              if (osoIsGroundSurf) {
                if (cmt.w >= 0.45 && cfl.x < 0.20) {
                  vec2 gD = vOsoCarveDepthWp.xz - csp.xz;
                  if (dot(gD, gD) < cmt.w * cmt.w) discard;
                }
              } else {
                vec3 cDiff = vOsoCarveDepthWp - csp.xyz;
                if (dot(cDiff, cDiff) < csp.w * csp.w) discard;
              }
            }${
              novaOnly
                ? ''
                : ` else if (cmt.x > 0.5) {
              if (osoIsGroundSurf) {
                if (cmt.w >= 0.45 && cfl.x < 0.20) {
                  vec2 gD = vOsoCarveDepthWp.xz - csp.xz;
                  float gSq = dot(gD, gD);
                  float gMax = cmt.w * 1.04;
                  if (gSq < gMax * gMax && sqrt(gSq) < cmt.w * osoHeRimFactor(gD, cmt.z)) discard;
                }
              } else {
                vec3 cDiff = vOsoCarveDepthWp - csp.xyz;
                float cSq = dot(cDiff, cDiff);
                float cMax = csp.w * 1.04;
                if (cSq < cMax * cMax) {
                  float cDist = sqrt(cSq);
                  vec3 cDir = cDist > 1e-5 ? (cDiff / cDist) : vec3(0.0, 1.0, 0.0);
                  float jag = osoCarveDirJag(cDir, cmt.z);
                  float effR = csp.w * (0.88 + 0.14 * jag);
                  if (cDist < effR) discard;
                }
              }
            }`
            }
          }
        }`,
      )
  }
  return mat
}

/**
 * Real Three.js PBR material for solid concave wall/container interior cross-sections (`side: T.BackSide`):
 * Receives real directional sun shadows, PMREM desert sky/canyon IBL reflections, and fog!
 * - Nova: glossy dark volcanic obsidian / seared fused concrete-steel with subtle cooling veins.
 * - HE: rugged shattered blast-charred concrete & aggregate with fading ember cracks.
 */
function createInteriorCapPbrMaterial(uniforms: CarveUniforms): {
  mat: T.MeshStandardMaterial
  capUniforms: CapUniformBag
} {
  const capUniforms: CapUniformBag = {
    uCenter: { value: new V() },
    uRadius: { value: 4.5 },
    uMode: { value: 2 },
    uHeat: { value: 1 },
    uSeed: { value: 1 },
    uSelfIdx: { value: -1 },
    uBoxCount: { value: 0 },
    uBoxPosYaw: { value: Array.from({ length: MAX_CAP_BOXES }, () => new T.Vector4(0, -9999, 0, 0)) },
    uBoxHalf: { value: Array.from({ length: MAX_CAP_BOXES }, () => new T.Vector4(0, 0, 0, 0)) },
  }

  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
    metalness: 0.06,
    envMapIntensity: 0.36,
    side: T.BackSide,
  })
  mat.customProgramCacheKey = () => 'oso-carve-cap-pbr-v5'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, capUniforms, {
      uCarveCount: uniforms.uCarveCount,
      uCollapseCount: uniforms.uCollapseCount,
      uDestructTex: uniforms.uDestructTex,
      uSunDir: { value: SUN_DIRECTION },
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCenter;
        uniform float uRadius;
        uniform float uMode;
        uniform float uSeed;
        varying vec3 vCapWp;
        ${GLSL_CARVE_HELPERS}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 capUnit = normalize(position);
        if (uMode < 1.5) {
          float jag = osoCarveDirJag(capUnit, uSeed);
          transformed = capUnit * (0.88 + 0.14 * jag);
        }`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vCapWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCenter;
        uniform float uRadius;
        uniform float uMode;
        uniform float uHeat;
        uniform float uSeed;
        uniform int uSelfIdx;
        uniform int uBoxCount;
        uniform vec4 uBoxPosYaw[${MAX_CAP_BOXES}];
        uniform vec4 uBoxHalf[${MAX_CAP_BOXES}];
        uniform int uCarveCount;
        uniform int uCollapseCount;
        uniform sampler2D uDestructTex;
        uniform vec3 uSunDir;
        varying vec3 vCapWp;
        ${GLSL_CARVE_HELPERS}
        bool osoPointInCapBoxes(vec3 pt) {
          for (int bi = 0; bi < ${MAX_CAP_BOXES}; bi++) {
            if (bi >= uBoxCount) break;
            vec4 bp = uBoxPosYaw[bi];
            vec4 bh = uBoxHalf[bi];
            vec3 d = pt - bp.xyz;
            float cc = cos(bp.w);
            float ss = sin(bp.w);
            float lx = d.x * cc - d.z * ss;
            float lz = d.x * ss + d.z * cc;
            if (abs(lx) <= bh.x + 0.02 && abs(d.y) <= bh.y + 0.02 && abs(lz) <= bh.z + 0.02) return true;
          }
          return false;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vCapWp.y < -0.02) discard;
        if (uCollapseCount > 0 && vCapWp.y > 0.045) {
          if (osoPointInCollapsed(uDestructTex, uCollapseCount, vCapWp, 0.025)) discard;
        }
        bool capInsideAny = false;
        float capEdgeDist = 999.0;
        for (int bi = 0; bi < ${MAX_CAP_BOXES}; bi++) {
          if (bi >= uBoxCount) break;
          vec4 bp = uBoxPosYaw[bi];
          vec4 bh = uBoxHalf[bi];
          vec3 d = vCapWp - bp.xyz;
          float cc = cos(bp.w);
          float ss = sin(bp.w);
          float lx = d.x * cc - d.z * ss;
          float lz = d.x * ss + d.z * cc;
          if (abs(lx) <= bh.x + 0.02 && abs(d.y) <= bh.y + 0.02 && abs(lz) <= bh.z + 0.02) {
            capInsideAny = true;
            float mFace = min(bh.x + 0.02 - abs(lx), min(bh.y + 0.02 - abs(d.y), bh.z + 0.02 - abs(lz)));
            capEdgeDist = min(capEdgeDist, mFace);
          }
        }
        if (!capInsideAny) discard;
        for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
          if (ci >= uCarveCount) break;
          if (ci == uSelfIdx) continue;
          vec4 sp = osoCarveSphere(uDestructTex, ci);
          vec4 mt = osoCarveMeta(uDestructTex, ci);
          vec3 odV = vCapWp - sp.xyz;
          float oRad = mt.x > 1.5 ? sp.w : sp.w * 0.88;
          if (dot(odV, odV) < (oRad - 0.004) * (oRad - 0.004)) discard;
        }

        // Analytic sun self-occlusion by the overhanging intact wall/container shell!
        float capSunVis = 1.0;
        for (int si = 1; si <= 4; si++) {
          vec3 sp = vCapWp + uSunDir * (float(si) * 0.42);
          if (length(sp - uCenter) > uRadius + 0.04 && osoPointInCapBoxes(sp)) {
            capSunVis = 0.0;
            break;
          }
        }

        float capRough = 0.5;
        float capMetal = 0.06;
        float capAO = 1.0;
        vec3 capGlow = vec3(0.0);
        float capN1 = osoCarveNoise3(vCapWp * 1.9 + vec3(uSeed));
        float capN2 = osoCarveNoise3(vCapWp * 7.8 + vec3(-uSeed));
        if (uMode > 1.5) {
          // Satin dark volcanic obsidian / seared vitrified structural cross-section (never sky-mirror blue!)
          float nFine = osoCarveNoise3(vCapWp * 16.0);
          float strata = sin(vCapWp.y * 10.5 + capN1 * 3.8) * 0.5 + 0.5;
          float vitrifyRipple = sin((vCapWp.y * 6.5 + capN1 * 4.2 + capN2 * 1.6) * 2.2) * 0.5 + 0.5;
          vec3 obsDark = vec3(0.013, 0.014, 0.017);
          vec3 obsGlaze = vec3(0.056, 0.052, 0.055);
          vec3 edgeSear = vec3(0.095, 0.068, 0.046);
          vec3 col = mix(obsDark, obsGlaze, capN1 * 0.42 + strata * 0.3 + vitrifyRipple * 0.28);
          float rimBand = 1.0 - smoothstep(0.0, 0.24, capEdgeDist);
          col = mix(col, edgeSear, rimBand * 0.48);
          col *= 0.78 + 0.44 * nFine;
          diffuseColor.rgb = col;
          capRough = clamp(0.4 + nFine * 0.18 + (1.0 - vitrifyRipple) * 0.14 + rimBand * 0.2, 0.36, 0.78);
          capMetal = mix(0.08, 0.03, rimBand);
          // Deep recessed cavity AO + vertical gradient makes concave bites read unmistakably in 3D from every angle!
          capAO = mix(0.38, 1.0, (1.0 - smoothstep(0.0, 1.9, capEdgeDist)) * 0.65 + 0.35);
          if (uHeat > 0.01) {
            // Crisp cooling molten-magma veins only (never floods the entire cavity in flat cyan!)
            float vein = smoothstep(0.62, 0.94, capN1 * 0.55 + vitrifyRipple * 0.45);
            vec3 thermCol = mix(vec3(1.65, 0.36, 0.04), vec3(1.1, 1.85, 2.3), clamp(uHeat * 1.6 - 0.85, 0.0, 1.0));
            capGlow = thermCol * (uHeat * uHeat * (0.08 + 1.35 * vein));
          }
        } else {
          // Rugged HE shattered concrete / charred steel interior
          float g2 = osoCarveNoise3(vCapWp * 16.0);
          diffuseColor.rgb = mix(vec3(0.045, 0.04, 0.036), vec3(0.22, 0.195, 0.17), capN1 * 0.65 + g2 * 0.35);
          capRough = 0.92;
          capMetal = 0.04;
          capAO = mix(0.48, 1.0, 1.0 - smoothstep(0.0, 1.6, capEdgeDist));
          if (uHeat > 0.01) {
            float ember = smoothstep(0.68, 0.94, capN1 * 0.6 + g2 * 0.4) * uHeat * uHeat;
            capGlow = vec3(2.2, 0.52, 0.08) * ember * 1.8;
          }
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Micro-normal vitrification ripples / fractured concrete relief for unmistakable 3D curvature!
          float eps = 0.045;
          float bumpScale = uMode > 1.5 ? 0.12 : 0.24;
          float n0 = capN2;
          float nx = osoCarveNoise3((vCapWp + vec3(eps, 0.0, 0.0)) * 7.8 + vec3(-uSeed));
          float ny = osoCarveNoise3((vCapWp + vec3(0.0, eps, 0.0)) * 7.8 + vec3(-uSeed));
          float nz = osoCarveNoise3((vCapWp + vec3(0.0, 0.0, eps)) * 7.8 + vec3(-uSeed));
          vec3 wGrad = vec3(nx - n0, ny - n0, nz - n0) * (bumpScale / eps);
          vec3 vGrad = (viewMatrix * vec4(wGrad, 0.0)).xyz;
          normal = normalize(normal - vGrad * 0.2);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = capRough;`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = capMetal;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= capSunVis;
        reflectedLight.directSpecular *= capSunVis;
        reflectedLight.indirectDiffuse *= capAO;
        reflectedLight.indirectSpecular *= mix(0.5, 1.0, capAO);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += capGlow;`,
      )
  }

  return { mat, capUniforms }
}

const GLSL_CRATER_SURFACE_FN = /* glsl */ `
float osoEvalCraterY(vec2 xz, vec4 csp, vec4 cmt, vec4 cfl, out vec3 outN) {
  float rCut = cmt.w;
  float baseY = cfl.x;
  float depthCap = cfl.y;
  float rimY = baseY + ${CRATER_RIM_Y.toFixed(4)};
  vec2 d = xz - csp.xz;
  float rSq = dot(d, d);
  float r = sqrt(rSq);
  if (cmt.x > 1.5) {
    float stdD = rCut >= 10.0 ? min(rCut * 0.46, 4.6) : min(rCut * 0.5, 2.35);
    float D = depthCap > 0.15 ? min(stdD, depthCap) : stdD;
    float rCap = (rCut * rCut + D * D) / max(0.001, 2.0 * D);
    float yCap = rCap - D;
    float under = rCap * rCap - rSq;
    if (under <= 0.0001) {
      outN = vec3(0.0, 1.0, 0.0);
      return baseY + 1.0;
    }
    float root = sqrt(under);
    float yVal = yCap - root + rimY;
    vec3 spC = vec3(csp.x, yCap + rimY, csp.z);
    outN = normalize(spC - vec3(xz.x, yVal, xz.y));
    return yVal;
  } else {
    float ang = dot(d, d) > 1e-12 ? atan(d.y, d.x) : 0.0;
    float rimF = osoHeRimFactor(d, cmt.z);
    float effR = max(0.1, rCut * rimF);
    float frac = r / effR;
    float stdMaxD = rCut > 6.2 ? min(1.85 + (rCut - 6.2) * 0.42, 2.55) : min(rCut * 0.44, 1.85);
    float maxD = depthCap > 0.15 ? min(stdMaxD, depthCap) : stdMaxD;
    float depthFade = smoothstep(0.0, 0.35, frac);
    float jag = (sin(ang * 5.0 + cmt.z * 1.7) * 0.08 + cos(ang * 9.0 - cmt.z * 2.3) * 0.05) * depthFade;
    float depthScale = maxD * (1.0 + jag * 0.5);
    float yVal = -(1.0 - frac * frac) * depthScale + rimY;
    float dhdr = (2.0 * frac / effR) * depthScale;
    vec2 dir2 = r > 0.001 ? (d / r) : vec2(0.0);
    vec2 tan2 = vec2(-dir2.y, dir2.x);
    float dRimDa = (cos(ang * 3.0 + cmt.z * 0.8) * 0.096
                  + cos(ang * 5.0 + cmt.z * 1.7) * 0.18
                  - sin(ang * 9.0 - cmt.z * 2.3) * 0.198);
    float dhdT = r > 0.02 ? (-2.0 * frac * frac * depthScale * (dRimDa / max(0.25, rimF)) / r) : 0.0;
    vec2 gradXZ = dir2 * dhdr + tan2 * dhdT;
    outN = normalize(vec3(-gradXZ.x, 1.0, -gradXZ.y));
    return yVal;
  }
}
`

/**
 * Real Three.js PBR material for the UNIFIED CSG ground crater mesh!
 * - Exact per-pixel CSG union & analytical spherical normals (razor-sharp obsidian cusp ridges where craters overlap!)
 * - Exact per-pixel analytical desert-rim crescent sun shadow casting across single & multi-lobe merged craters!
 * - Satin dark volcanic obsidian / vitrified basalt response (zero mirror-puddle sky glare from grazing angles!)
 */
function createUnifiedCraterPbrMaterial(uniforms: CarveUniforms): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.06,
    envMapIntensity: 0.36,
    side: T.FrontSide,
  })
  mat.customProgramCacheKey = () => 'oso-unified-crater-pbr-v7'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCarveCount = uniforms.uCarveCount
    shader.uniforms.uDestructTex = uniforms.uDestructTex
    shader.uniforms.uSunDir = { value: SUN_DIRECTION }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aCraterBaseY;
        varying vec3 vCraterWp;
        varying float vCraterBaseY;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vCraterWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vCraterBaseY = aCraterBaseY;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform int uCarveCount;
        uniform sampler2D uDestructTex;
        uniform vec3 uSunDir;
        varying vec3 vCraterWp;
        varying float vCraterBaseY;
        ${GLSL_CARVE_HELPERS}
        ${GLSL_CRATER_SURFACE_FN}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Exact per-pixel CSG union: find the winning crater with minimum depth y_k(x, z) on this floor elevation!
        float patchRimY = vCraterBaseY + ${CRATER_RIM_Y.toFixed(4)};
        float patchClipY = vCraterBaseY + ${CRATER_CLIP_Y.toFixed(4)};
        float bestY = vCraterBaseY + 10.0;
        vec3 winWorldN = vec3(0.0, 1.0, 0.0);
        float winMode = 2.0;
        float winHeat = 0.0;
        float winSeed = 1.0;
        float winR = 4.5;
        vec3 winCenter = vec3(0.0);
        for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
          if (ci >= uCarveCount) break;
          vec4 cmt = osoCarveMeta(uDestructTex, ci);
          if (cmt.w < 0.4) continue;
          vec4 cfl = osoCarveFloor(uDestructTex, ci);
          if (abs(cfl.x - vCraterBaseY) > 0.25) continue;
          vec4 csp = osoCarveSphere(uDestructTex, ci);
          vec2 cd = vCraterWp.xz - csp.xz;
          float cLim = cmt.w + 1.05;
          if (dot(cd, cd) > cLim * cLim) continue;
          vec3 candN;
          float candY = osoEvalCraterY(vCraterWp.xz, csp, cmt, cfl, candN);
          if (candY < bestY) {
            bestY = candY;
            winWorldN = candN;
            winMode = cmt.x;
            winHeat = cmt.y;
            winSeed = cmt.z;
            winR = cmt.w;
            winCenter = csp.xyz;
          }
        }
        // Razor-clean exact union clip slightly above floor plane y = patchRimY (overlaps desert/plateau edge by ~5mm — ZERO gap!)
        if (bestY > patchClipY) discard;

        // Exact analytic desert-rim crescent sun shadow: trace ray from pixel toward uSunDir to y = patchRimY!
        float crRimShadow = 1.0;
        float depthBelow = max(0.0, patchClipY - bestY);
        if (depthBelow > 0.015 && uSunDir.y > 0.05) {
          float tExit = depthBelow / uSunDir.y;
          vec2 exitXZ = vCraterWp.xz + uSunDir.xz * tExit;
          float exitMinY = vCraterBaseY + 10.0;
          for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
            if (ci >= uCarveCount) break;
            vec4 cmt = osoCarveMeta(uDestructTex, ci);
            if (cmt.w < 0.4) continue;
            vec4 cfl = osoCarveFloor(uDestructTex, ci);
            if (abs(cfl.x - vCraterBaseY) > 0.25) continue;
            vec4 csp = osoCarveSphere(uDestructTex, ci);
            vec2 ed = exitXZ - csp.xz;
            float eLim = cmt.w + 1.05;
            if (dot(ed, ed) > eLim * eLim) continue;
            vec3 dummyN;
            exitMinY = min(exitMinY, osoEvalCraterY(exitXZ, csp, cmt, cfl, dummyN));
          }
          crRimShadow = 1.0 - smoothstep(-0.14, 0.08, exitMinY - patchRimY);
        }

        float crRough = 0.48;
        float crMetal = 0.06;
        float depthFrac = clamp(depthBelow / max(1.2, winR * 0.5), 0.0, 1.0);
        // Deep pit ambient occlusion + subtle lip overhang crease shadow right under the cut desert/tarmac edge
        float lipCrease = mix(0.55, 1.0, smoothstep(0.0, 0.16, depthBelow));
        float crAO = mix(1.0, 0.34, depthFrac) * lipCrease;
        vec3 crGlow = vec3(0.0);
        float rNorm = clamp(length(vCraterWp.xz - winCenter.xz) / max(0.3, winR), 0.0, 1.05);
        float crN1 = osoCarveNoise3(vCraterWp * 1.45 + vec3(winSeed));
        float crN2 = osoCarveNoise3(vCraterWp * 5.8 + vec3(-winSeed));

        if (winMode > 1.5) {
          // Forever War Vitrified Dark Volcanic Obsidian / Seared Basalt Hemisphere!
          float nFine = osoCarveNoise3(vCraterWp * 16.5);
          float ringWave = sin(rNorm * 24.0 + crN1 * 3.6) * 0.5 + 0.5;
          vec3 obsCore = vec3(0.012, 0.013, 0.017);
          vec3 obsGlaze = vec3(0.056, 0.052, 0.054);
          vec3 fusedRim = vec3(0.115, 0.078, 0.048);
          vec3 col = mix(obsCore, obsGlaze, ringWave * 0.4 + crN2 * 0.36 + nFine * 0.24);
          float rimCrust = smoothstep(0.84, 1.0, rNorm) * (1.0 - clamp(depthBelow / 0.42, 0.0, 1.0));
          col = mix(col, fusedRim, rimCrust * 0.7);
          col *= 0.78 + 0.44 * nFine;
          diffuseColor.rgb = col;
          crRough = clamp(0.38 + crN2 * 0.18 + rimCrust * 0.34 + (1.0 - ringWave) * 0.12, 0.34, 0.86);
          crMetal = mix(0.07, 0.02, rimCrust);
          if (winHeat > 0.01) {
            // Subtle cooling magma/ember fissures in deep obsidian — NEVER washes the bowl into pale blue!
            float vein = smoothstep(0.6, 0.94, crN1 * 0.52 + ringWave * 0.48);
            vec3 thermCol = mix(vec3(1.65, 0.36, 0.04), vec3(1.1, 1.85, 2.3), clamp(winHeat * 1.6 - 0.85, 0.0, 1.0));
            float centerHeat = (1.0 - rNorm * 0.4) * 0.75 + 0.25;
            crGlow = thermCol * (winHeat * winHeat * centerHeat * (0.06 + 1.35 * vein));
          }
        } else {
          // High Explosive jagged blasted desert soil & crushed concrete crater
          float g2 = osoCarveNoise3(vCraterWp * 12.0);
          vec3 charSoil = mix(vec3(0.032, 0.026, 0.022), vec3(0.18, 0.135, 0.095), smoothstep(0.22, 1.0, rNorm));
          diffuseColor.rgb = charSoil * (0.72 + 0.5 * (crN1 * 0.6 + g2 * 0.4));
          crRough = 0.94;
          crMetal = 0.02;
          if (winHeat > 0.01) {
            float ember = smoothstep(0.62, 0.94, crN1 * 0.55 + g2 * 0.45) * (1.0 - rNorm * 0.55) * winHeat * winHeat;
            crGlow = vec3(2.2, 0.55, 0.08) * ember * 1.9;
          }
        }`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        // Exact sub-pixel spherical normal + glassy vitrification ripples (crisp overlapping obsidian ridges!)
        {
          float eps = 0.05;
          float bAmp = winMode > 1.5 ? 0.11 : 0.22;
          float nx = osoCarveNoise3((vCraterWp + vec3(eps, 0.0, 0.0)) * 5.8 + vec3(-winSeed));
          float nz = osoCarveNoise3((vCraterWp + vec3(0.0, 0.0, eps)) * 5.8 + vec3(-winSeed));
          vec3 perturbed = normalize(winWorldN + vec3((crN2 - nx) * (bAmp / eps) * 0.22, 0.0, (crN2 - nz) * (bAmp / eps) * 0.22));
          normal = normalize((viewMatrix * vec4(perturbed, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = crRough;`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = crMetal;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= crRimShadow;
        reflectedLight.directSpecular *= crRimShadow;
        reflectedLight.indirectDiffuse *= crAO;
        reflectedLight.indirectSpecular *= mix(0.45, 1.0, crAO);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += crGlow;`,
      )
  }
  return mat
}

/**
 * Dedicated PBR material for the colossal Ironspire Vault Nova Bomb Mega-Crater!
 * Matches the exact Forever War satin dark volcanic obsidian vitrification, per-pixel analytic spherical normals,
 * and razor-crisp analytic desert-rim crescent sun shadow of Nova grenade craters at monumental 46m scale.
 */
export function createNovaMegaCraterMaterial(
  cx: number,
  cz: number,
  radius: number,
  depth: number,
  baseY = 0,
): { mat: T.MeshStandardMaterial; heatUniform: { value: number } } {
  const rCap = (radius * radius + depth * depth) / Math.max(0.001, 2 * depth)
  const yCap = rCap - depth
  const heatUniform = { value: 1.0 }
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.46,
    metalness: 0.06,
    envMapIntensity: 0.38,
    side: T.FrontSide,
  })
  mat.customProgramCacheKey = () => 'oso-nova-mega-crater-pbr-v3'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMegaCenter = { value: new T.Vector3(cx, baseY + yCap + CRATER_RIM_Y, cz) }
    shader.uniforms.uMegaParams = { value: new T.Vector4(radius, depth, rCap, baseY) }
    shader.uniforms.uHeat = heatUniform
    shader.uniforms.uSunDir = { value: SUN_DIRECTION }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMegaWp;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vMegaWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uMegaCenter;
        uniform vec4 uMegaParams;
        uniform float uHeat;
        uniform vec3 uSunDir;
        varying vec3 vMegaWp;
        ${GLSL_CARVE_HELPERS}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float mRad = uMegaParams.x;
        float mDepth = uMegaParams.y;
        float mBaseY = uMegaParams.w;
        vec2 mD = vMegaWp.xz - uMegaCenter.xz;
        float mHoriz = length(mD);
        float rNorm = clamp(mHoriz / max(0.5, mRad), 0.0, 1.08);
        float depthBelow = max(0.0, mBaseY + ${CRATER_RIM_Y.toFixed(4)} - vMegaWp.y);

        // Exact analytic desert-rim crescent sun shadow sweeping across the 46m obsidian hemisphere!
        float megaRimShadow = 1.0;
        if (depthBelow > 0.03 && uSunDir.y > 0.05) {
          float tExit = depthBelow / uSunDir.y;
          vec2 exitXZ = vMegaWp.xz + uSunDir.xz * tExit;
          float exitR = length(exitXZ - uMegaCenter.xz);
          megaRimShadow = 1.0 - smoothstep(mRad - 0.85, mRad + 0.65, exitR);
        }

        float mN1 = osoCarveNoise3(vMegaWp * 0.36 + vec3(4.2));
        float mN2 = osoCarveNoise3(vMegaWp * 1.85 + vec3(-2.7));
        float mFine = osoCarveNoise3(vMegaWp * 6.5);
        // Monumental concentric thermal shock vitrification terraces frozen in dark volcanic obsidian!
        float shockRings = sin(rNorm * 42.0 + mN1 * 4.5) * 0.5 + 0.5;
        float mAng = dot(mD, mD) > 1e-12 ? atan(mD.y, mD.x) : 0.0;
        float radialFlow = sin(mAng * 18.0 + mN1 * 6.0) * 0.5 + 0.5;
        vec3 obsCore = vec3(0.005, 0.006, 0.010);
        vec3 obsGlaze = vec3(0.034, 0.034, 0.044);
        vec3 fusedSand = vec3(0.13, 0.084, 0.044);
        vec3 col = mix(obsCore, obsGlaze, shockRings * 0.44 + mN2 * 0.34 + radialFlow * 0.22);
        float rimBand = smoothstep(0.9, 1.01, rNorm);
        col = mix(col, fusedSand, rimBand * 0.82);
        col *= 0.8 + 0.42 * mFine;
        diffuseColor.rgb = col;

        float megaRough = clamp(0.34 + mN2 * 0.16 + rimBand * 0.42 + (1.0 - shockRings) * 0.10, 0.32, 0.86);
        float megaMetal = mix(0.08, 0.02, rimBand);
        float lipCrease = mix(0.52, 1.0, smoothstep(0.0, 0.25, depthBelow));
        float megaAO = mix(1.0, 0.28, clamp(depthBelow / max(1.0, mDepth), 0.0, 1.0)) * lipCrease;
        vec3 megaGlow = vec3(0.0);
        if (uHeat > 0.01) {
          float cA = 1.0 - abs(osoCarveNoise3(vMegaWp * 0.42 + vec3(4.2)) * 2.0 - 1.0);
          float cB = 1.0 - abs(osoCarveNoise3(vMegaWp * 0.94 + vec3(-6.1, 2.3, 5.7)) * 2.0 - 1.0);
          float crack = smoothstep(0.45, 0.96, max(pow(cA, 11.0), pow(cB, 13.0) * 0.65));
          float patchMask = smoothstep(0.44, 0.78, mN1);
          float ringCrack = pow(shockRings, 9.0) * smoothstep(0.56, 0.88, mN1);
          float vein = clamp(crack * patchMask * 0.92 + ringCrack * 0.32, 0.0, 1.0);
          vec3 thermCol = mix(vec3(1.85, 0.34, 0.03), vec3(0.42, 1.38, 1.95), clamp(uHeat * 2.1 - 1.35, 0.0, 1.0));
          float coreHeat = pow(clamp(1.0 - rNorm * 0.88, 0.0, 1.0), 1.25) * 0.85 + 0.15;
          megaGlow = thermCol * (uHeat * uHeat * coreHeat * (0.005 + 1.10 * vein));
        }`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        {
          vec3 spN = normalize(uMegaCenter - vMegaWp);
          float eps = 0.14;
          float nx = osoCarveNoise3((vMegaWp + vec3(eps, 0.0, 0.0)) * 1.85 + vec3(-2.7));
          float nz = osoCarveNoise3((vMegaWp + vec3(0.0, 0.0, eps)) * 1.85 + vec3(-2.7));
          vec3 perturbed = normalize(spN + vec3((mN2 - nx) * 0.18, 0.0, (mN2 - nz) * 0.18));
          normal = normalize((viewMatrix * vec4(perturbed, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = megaRough;`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = megaMetal;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= megaRimShadow;
        reflectedLight.directSpecular *= megaRimShadow;
        reflectedLight.indirectDiffuse *= megaAO;
        reflectedLight.indirectSpecular *= mix(0.45, 1.0, megaAO);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += megaGlow;`,
      )
  }
  return { mat, heatUniform }
}

const _craterEvalOut = { y: 0.28, physY: CRATER_RIM_Y, nx: 0, ny: 1, nz: 0, inside: false }

/**
 * Evaluate exact CSG-union depth & analytical upward-facing normal of a cluster of overlapping
 * ground craters at world `(x, z)`!
 * - Inside the union: smooth exact spherical cap (`y <= CRATER_RIM_Y`)
 * - Slightly outside the rim: smoothly continues upward along the sphere (`y > CRATER_RIM_Y`, clamped at +0.28)
 *   so boundary triangles cross `y = CRATER_RIM_Y` at the EXACT mathematical circle `r = rCut` with ZERO gap!
 */
function evalCraterClusterSurface(
  x: number,
  z: number,
  records: readonly CarveRecord[],
  clusterIndices: readonly number[],
  baseY = 0,
): { y: number; physY: number; nx: number; ny: number; nz: number; inside: boolean } {
  const rimY = baseY + CRATER_RIM_Y
  const clipY = baseY + CRATER_CLIP_Y
  const capTopY = baseY + 0.28
  let bestY = capTopY
  let bestNx = 0
  let bestNy = 1
  let bestNz = 0
  let foundAny = false

  for (let i = 0; i < clusterIndices.length; i++) {
    const rec = records[clusterIndices[i]]
    const rCut = rec.groundRadius
    if (rCut < 0.4 || Math.abs(rec.floorY - baseY) > 0.25) continue
    const dx = x - rec.center.x
    const dz = z - rec.center.z
    const rSq = dx * dx + dz * dz

    let yk = baseY + 1.0
    let nx = 0
    let ny = 1
    let nz = 0
    if (rec.mode === 'nova') {
      const { rCap, yCap } = novaCapParams(rCut, rec.maxCraterDepth)
      const skirtLim = Math.min(rCap - 0.08, rCut + 0.72)
      if (rSq >= skirtLim * skirtLim) continue
      const root = Math.sqrt(Math.max(1e-4, rCap * rCap - rSq))
      yk = Math.min(capTopY, yCap - root + rimY)
      const cy = yCap + rimY
      const vx = -dx
      const vy = cy - yk
      const vz = -dz
      const invL = 1 / Math.hypot(vx, vy, vz)
      nx = vx * invL
      ny = vy * invL
      nz = vz * invL
    } else {
      const skirtLim = rCut + 0.95
      if (rSq >= skirtLim * skirtLim) continue
      const r = Math.sqrt(rSq)
      const ang = Math.atan2(dz, dx)
      const rimF = evalHeRimFactor(dx, dz, rec.seed)
      const effR = Math.max(0.1, rCut * rimF)
      const frac = r / effR
      const stdMaxD = rCut > 6.2 ? Math.min(1.85 + (rCut - 6.2) * 0.42, 2.55) : Math.min(rCut * 0.44, 1.85)
      const maxDepth = rec.maxCraterDepth > 0.15 ? Math.min(stdMaxD, rec.maxCraterDepth) : stdMaxD
      const tFade = Math.max(0, Math.min(1, frac / 0.35))
      const depthFade = tFade * tFade * (3 - 2 * tFade)
      const jag =
        (Math.sin(ang * 5 + rec.seed * 1.7) * 0.08 + Math.cos(ang * 9 - rec.seed * 2.3) * 0.05) * depthFade
      const depthScale = maxDepth * (1 + jag * 0.5)
      yk = Math.min(capTopY, -(1 - frac * frac) * depthScale + rimY)
      const dhdr = ((2 * frac) / effR) * depthScale
      if (r > 1e-4) {
        const dirX = dx / r
        const dirZ = dz / r
        const dRimDa =
          Math.cos(ang * 3 + rec.seed * 0.8) * 0.096 +
          Math.cos(ang * 5 + rec.seed * 1.7) * 0.18 -
          Math.sin(ang * 9 - rec.seed * 2.3) * 0.198
        const dhdT = r > 0.02 ? (-2 * frac * frac * depthScale * (dRimDa / Math.max(0.25, rimF))) / r : 0
        const gx = dirX * dhdr - dirZ * dhdT
        const gz = dirZ * dhdr + dirX * dhdT
        const invL = 1 / Math.hypot(gx, 1, gz)
        nx = -gx * invL
        ny = invL
        nz = -gz * invL
      }
    }

    if (!foundAny || yk < bestY) {
      foundAny = true
      bestY = yk
      bestNx = nx
      bestNy = ny
      bestNz = nz
    }
  }

  _craterEvalOut.y = foundAny ? bestY : capTopY
  _craterEvalOut.physY = foundAny ? Math.min(rimY, bestY) : rimY
  _craterEvalOut.nx = bestNx
  _craterEvalOut.ny = bestNy
  _craterEvalOut.nz = bestNz
  _craterEvalOut.inside = foundAny && bestY <= clipY
  return _craterEvalOut
}

/** Build a single unified CSG terrain mesh + flush Rapier trimesh for a connected cluster of ground craters. */
function buildUnifiedClusterGeometry(
  records: readonly CarveRecord[],
  clusterIndices: readonly number[],
): { geo: T.BufferGeometry; vertices: Float32Array; indices: Uint32Array } | null {
  const clusterFloorY = records[clusterIndices[0]].floorY
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const idx of clusterIndices) {
    const r = records[idx]
    minX = Math.min(minX, r.center.x - r.groundRadius)
    maxX = Math.max(maxX, r.center.x + r.groundRadius)
    minZ = Math.min(minZ, r.center.z - r.groundRadius)
    maxZ = Math.max(maxZ, r.center.z + r.groundRadius)
  }
  const pad = 0.85
  minX -= pad
  maxX += pad
  minZ -= pad
  maxZ += pad

  const spanX = maxX - minX
  const spanZ = maxZ - minZ
  const cell = T.MathUtils.clamp(Math.max(spanX, spanZ) / 56, 0.18, 0.36)
  const cols = Math.max(8, Math.min(104, Math.ceil(spanX / cell)))
  const rows = Math.max(8, Math.min(104, Math.ceil(spanZ / cell)))
  const stepX = spanX / cols
  const stepZ = spanZ / rows

  const vxCount = cols + 1
  const vzCount = rows + 1
  const gridY = new Float32Array(vxCount * vzCount)
  const gridPhysY = new Float32Array(vxCount * vzCount)
  const gridNx = new Float32Array(vxCount * vzCount)
  const gridNy = new Float32Array(vxCount * vzCount)
  const gridNz = new Float32Array(vxCount * vzCount)
  const gridNear = new Uint8Array(vxCount * vzCount)

  const nearMargin = Math.max(stepX, stepZ) * 1.5
  for (let iz = 0; iz < vzCount; iz++) {
    const wz = minZ + iz * stepZ
    for (let ix = 0; ix < vxCount; ix++) {
      const wx = minX + ix * stepX
      const k = iz * vxCount + ix
      const ev = evalCraterClusterSurface(wx, wz, records, clusterIndices, clusterFloorY)
      gridY[k] = ev.y
      gridPhysY[k] = ev.physY
      gridNx[k] = ev.nx
      gridNy[k] = ev.ny
      gridNz[k] = ev.nz
      if (ev.inside) {
        gridNear[k] = 1
      } else {
        for (let ci = 0; ci < clusterIndices.length; ci++) {
          const rec = records[clusterIndices[ci]]
          const lim = rec.groundRadius + nearMargin
          const dx = wx - rec.center.x
          const dz = wz - rec.center.z
          if (dx * dx + dz * dz <= lim * lim) {
            gridNear[k] = 1
            break
          }
        }
      }
    }
  }

  // Emit active quads: visual mesh rises smoothly across y = clusterFloorY + CRATER_RIM_Y (fragment-clipped razor-sharp!),
  // while Rapier physics trimesh clamps flush at y <= clusterFloorY + CRATER_RIM_Y (zero invisible rim bump!).
  const vertexRemap = new Int32Array(vxCount * vzCount).fill(-1)
  const positions: number[] = []
  const physPositions: number[] = []
  const normals: number[] = []
  const indices: number[] = []

  const getVert = (ix: number, iz: number): number => {
    const k = iz * vxCount + ix
    let vIdx = vertexRemap[k]
    if (vIdx === -1) {
      vIdx = positions.length / 3
      vertexRemap[k] = vIdx
      const wx = minX + ix * stepX
      const wz = minZ + iz * stepZ
      positions.push(wx, gridY[k], wz)
      physPositions.push(wx, gridPhysY[k], wz)
      normals.push(gridNx[k], gridNy[k], gridNz[k])
    }
    return vIdx
  }

  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const k00 = iz * vxCount + ix
      const k10 = k00 + 1
      const k01 = k00 + vxCount
      const k11 = k01 + 1
      if (!(gridNear[k00] || gridNear[k10] || gridNear[k01] || gridNear[k11])) continue
      const a = getVert(ix, iz)
      const b = getVert(ix + 1, iz)
      const c = getVert(ix, iz + 1)
      const d = getVert(ix + 1, iz + 1)
      indices.push(a, c, b, b, c, d)
    }
  }

  if (indices.length === 0) return null

  const vertices = new Float32Array(positions)
  const physVertices = new Float32Array(physPositions)
  const normArr = new Float32Array(normals)
  const baseYs = new Float32Array(positions.length / 3).fill(clusterFloorY)
  const idxArr = new Uint32Array(indices)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(vertices, 3))
  geo.setAttribute('normal', new T.BufferAttribute(normArr, 3))
  geo.setAttribute('aCraterBaseY', new T.BufferAttribute(baseYs, 1))
  geo.setIndex(new T.BufferAttribute(idxArr, 1))
  geo.computeBoundingSphere()
  return { geo, vertices: physVertices, indices: idxArr }
}

function boxDistSqToPoint(b: LocalBox, px: number, py: number, pz: number): number {
  const cx = Math.max(b.minX, Math.min(px, b.maxX))
  const cy = Math.max(b.minY, Math.min(py, b.maxY))
  const cz = Math.max(b.minZ, Math.min(pz, b.maxZ))
  const dx = px - cx
  const dy = py - cy
  const dz = pz - cz
  return dx * dx + dy * dy + dz * dz
}

function boxMaxCornerDistSq(b: LocalBox, px: number, py: number, pz: number): number {
  const dx = Math.max(Math.abs(px - b.minX), Math.abs(px - b.maxX))
  const dy = Math.max(Math.abs(py - b.minY), Math.abs(py - b.maxY))
  const dz = Math.max(Math.abs(pz - b.minZ), Math.abs(pz - b.maxZ))
  return dx * dx + dy * dy + dz * dz
}

function boxDistSqToPointXZ(b: LocalBox, px: number, pz: number): number {
  const cx = Math.max(b.minX, Math.min(px, b.maxX))
  const cz = Math.max(b.minZ, Math.min(pz, b.maxZ))
  const dx = px - cx
  const dz = pz - cz
  return dx * dx + dz * dz
}

function boxMaxCornerDistSqXZ(b: LocalBox, px: number, pz: number): number {
  const dx = Math.max(Math.abs(px - b.minX), Math.abs(px - b.maxX))
  const dz = Math.max(Math.abs(pz - b.minZ), Math.abs(pz - b.maxZ))
  return dx * dx + dz * dz
}

function quantKey(v: number): number {
  return Math.round(v * 1e4)
}

function mergeLeavesAlongAxis(boxes: LocalBox[], axis: 0 | 1 | 2): LocalBox[] {
  if (boxes.length <= 1) return boxes
  const sorted = boxes.slice()
  if (axis === 0) {
    sorted.sort(
      (a, b) =>
        quantKey(a.minY) - quantKey(b.minY) ||
        quantKey(a.maxY) - quantKey(b.maxY) ||
        quantKey(a.minZ) - quantKey(b.minZ) ||
        quantKey(a.maxZ) - quantKey(b.maxZ) ||
        a.minX - b.minX,
    )
  } else if (axis === 2) {
    sorted.sort(
      (a, b) =>
        quantKey(a.minX) - quantKey(b.minX) ||
        quantKey(a.maxX) - quantKey(b.maxX) ||
        quantKey(a.minY) - quantKey(b.minY) ||
        quantKey(a.maxY) - quantKey(b.maxY) ||
        a.minZ - b.minZ,
    )
  } else {
    sorted.sort(
      (a, b) =>
        quantKey(a.minX) - quantKey(b.minX) ||
        quantKey(a.maxX) - quantKey(b.maxX) ||
        quantKey(a.minZ) - quantKey(b.minZ) ||
        quantKey(a.maxZ) - quantKey(b.maxZ) ||
        a.minY - b.minY,
    )
  }

  const out: LocalBox[] = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1]
    const cur = sorted[i]
    if (axis === 0) {
      if (
        Math.abs(prev.minY - cur.minY) < MERGE_EPS &&
        Math.abs(prev.maxY - cur.maxY) < MERGE_EPS &&
        Math.abs(prev.minZ - cur.minZ) < MERGE_EPS &&
        Math.abs(prev.maxZ - cur.maxZ) < MERGE_EPS &&
        Math.abs(prev.maxX - cur.minX) < MERGE_EPS
      ) {
        out[out.length - 1] = { ...prev, maxX: cur.maxX }
        continue
      }
    } else if (axis === 2) {
      if (
        Math.abs(prev.minX - cur.minX) < MERGE_EPS &&
        Math.abs(prev.maxX - cur.maxX) < MERGE_EPS &&
        Math.abs(prev.minY - cur.minY) < MERGE_EPS &&
        Math.abs(prev.maxY - cur.maxY) < MERGE_EPS &&
        Math.abs(prev.maxZ - cur.minZ) < MERGE_EPS
      ) {
        out[out.length - 1] = { ...prev, maxZ: cur.maxZ }
        continue
      }
    } else {
      if (
        Math.abs(prev.minX - cur.minX) < MERGE_EPS &&
        Math.abs(prev.maxX - cur.maxX) < MERGE_EPS &&
        Math.abs(prev.minZ - cur.minZ) < MERGE_EPS &&
        Math.abs(prev.maxZ - cur.maxZ) < MERGE_EPS &&
        Math.abs(prev.maxY - cur.minY) < MERGE_EPS
      ) {
        out[out.length - 1] = { ...prev, maxY: cur.maxY }
        continue
      }
    }
    out.push(cur)
  }
  return out
}

function mergeLeaves(boxes: LocalBox[], mergeY: boolean): LocalBox[] {
  if (boxes.length <= 1) return boxes
  let cur = boxes
  for (let pass = 0; pass < 2; pass++) {
    const before = cur.length
    cur = mergeLeavesAlongAxis(cur, 0)
    cur = mergeLeavesAlongAxis(cur, 2)
    if (mergeY) cur = mergeLeavesAlongAxis(cur, 1)
    if (cur.length === before) break
  }
  return cur
}

function splitBox3D(
  boxes: LocalBox[],
  lx: number,
  ly: number,
  lz: number,
  radius: number,
  mode: CarveMode,
  seed: number,
): LocalBox[] {
  const rSq = radius * radius
  const minCell = Math.max(0.38, Math.min(0.64, radius * 0.14))
  const out: LocalBox[] = []
  const queue = [...boxes]

  while (queue.length > 0) {
    const b0 = queue.pop()!
    if (boxDistSqToPoint(b0, lx, ly, lz) >= rSq) {
      out.push(b0)
      continue
    }
    if (boxMaxCornerDistSq(b0, lx, ly, lz) <= rSq) {
      continue
    }

    // Peel exact untouched outer slabs strictly outside the blast AABB so distant wall panels are never subdivided or dropped
    let cMinX = b0.minX
    let cMaxX = b0.maxX
    let cMinY = b0.minY
    let cMaxY = b0.maxY
    let cMinZ = b0.minZ
    let cMaxZ = b0.maxZ
    let peeled = false

    const cutMinX = lx - radius
    if (cutMinX - cMinX >= MIN_PEEL_THICKNESS && cMaxX - cutMinX >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cutMinX, minY: cMinY, maxY: cMaxY, minZ: cMinZ, maxZ: cMaxZ })
      cMinX = cutMinX
      peeled = true
    }
    const cutMaxX = lx + radius
    if (cMaxX - cutMaxX >= MIN_PEEL_THICKNESS && cutMaxX - cMinX >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cutMaxX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, minZ: cMinZ, maxZ: cMaxZ })
      cMaxX = cutMaxX
      peeled = true
    }
    const cutMinY = ly - radius
    if (cutMinY - cMinY >= MIN_PEEL_THICKNESS && cMaxY - cutMinY >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cutMinY, minZ: cMinZ, maxZ: cMaxZ })
      cMinY = cutMinY
      peeled = true
    }
    const cutMaxY = ly + radius
    if (cMaxY - cutMaxY >= MIN_PEEL_THICKNESS && cutMaxY - cMinY >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cMaxX, minY: cutMaxY, maxY: cMaxY, minZ: cMinZ, maxZ: cMaxZ })
      cMaxY = cutMaxY
      peeled = true
    }
    const cutMinZ = lz - radius
    if (cutMinZ - cMinZ >= MIN_PEEL_THICKNESS && cMaxZ - cutMinZ >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, minZ: cMinZ, maxZ: cutMinZ })
      cMinZ = cutMinZ
      peeled = true
    }
    const cutMaxZ = lz + radius
    if (cMaxZ - cutMaxZ >= MIN_PEEL_THICKNESS && cutMaxZ - cMinZ >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, minZ: cutMaxZ, maxZ: cMaxZ })
      cMaxZ = cutMaxZ
      peeled = true
    }

    const b = peeled ? { minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, minZ: cMinZ, maxZ: cMaxZ } : b0
    if (peeled && boxMaxCornerDistSq(b, lx, ly, lz) <= rSq) {
      continue
    }

    const sx = b.maxX - b.minX
    const sy = b.maxY - b.minY
    const sz = b.maxZ - b.minZ
    const maxDim = Math.max(sx, sy, sz)
    if (maxDim <= minCell || out.length + queue.length >= MAX_WALL_LEAVES) {
      const mx = (b.minX + b.maxX) * 0.5
      const my = (b.minY + b.maxY) * 0.5
      const mz = (b.minZ + b.maxZ) * 0.5
      const d = Math.hypot(mx - lx, my - ly, mz - lz)
      const jag =
        mode === 'he' ? 0.88 + 0.12 * Math.sin(mx * 2.9 + my * 2.3 + seed) * Math.cos(mz * 2.7 - seed) : 0.96
      if (d >= radius * jag) out.push(b)
      continue
    }
    if (sx >= sy && sx >= sz) {
      const mid = (b.minX + b.maxX) * 0.5
      queue.push({ ...b, maxX: mid }, { ...b, minX: mid })
    } else if (sy >= sz) {
      const mid = (b.minY + b.maxY) * 0.5
      queue.push({ ...b, maxY: mid }, { ...b, minY: mid })
    } else {
      const mid = (b.minZ + b.maxZ) * 0.5
      queue.push({ ...b, maxZ: mid }, { ...b, minZ: mid })
    }
  }
  return mergeLeaves(out, true)
}

function splitFloorBoxXZ(boxes: LocalBox[], lx: number, lz: number, rGround: number): LocalBox[] {
  const rSq = rGround * rGround
  const minCell = Math.max(0.58, Math.min(0.95, rGround * 0.24))
  const out: LocalBox[] = []
  const queue = [...boxes]

  while (queue.length > 0) {
    const b0 = queue.pop()!
    if (boxDistSqToPointXZ(b0, lx, lz) >= rSq) {
      out.push(b0)
      continue
    }
    if (boxMaxCornerDistSqXZ(b0, lx, lz) <= rSq) {
      continue
    }

    // Peel exact untouched outer floor slabs outside the crater AABB before bisecting
    let cMinX = b0.minX
    let cMaxX = b0.maxX
    let cMinZ = b0.minZ
    let cMaxZ = b0.maxZ
    let peeled = false

    const cutMinX = lx - rGround
    if (cutMinX - cMinX >= MIN_PEEL_THICKNESS && cMaxX - cutMinX >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cutMinX, minY: b0.minY, maxY: b0.maxY, minZ: cMinZ, maxZ: cMaxZ })
      cMinX = cutMinX
      peeled = true
    }
    const cutMaxX = lx + rGround
    if (cMaxX - cutMaxX >= MIN_PEEL_THICKNESS && cutMaxX - cMinX >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cutMaxX, maxX: cMaxX, minY: b0.minY, maxY: b0.maxY, minZ: cMinZ, maxZ: cMaxZ })
      cMaxX = cutMaxX
      peeled = true
    }
    const cutMinZ = lz - rGround
    if (cutMinZ - cMinZ >= MIN_PEEL_THICKNESS && cMaxZ - cutMinZ >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cMaxX, minY: b0.minY, maxY: b0.maxY, minZ: cMinZ, maxZ: cutMinZ })
      cMinZ = cutMinZ
      peeled = true
    }
    const cutMaxZ = lz + rGround
    if (cMaxZ - cutMaxZ >= MIN_PEEL_THICKNESS && cutMaxZ - cMinZ >= MIN_PEEL_THICKNESS) {
      out.push({ minX: cMinX, maxX: cMaxX, minY: b0.minY, maxY: b0.maxY, minZ: cutMaxZ, maxZ: cMaxZ })
      cMaxZ = cutMaxZ
      peeled = true
    }

    const b = peeled
      ? { minX: cMinX, maxX: cMaxX, minY: b0.minY, maxY: b0.maxY, minZ: cMinZ, maxZ: cMaxZ }
      : b0
    if (peeled && boxMaxCornerDistSqXZ(b, lx, lz) <= rSq) {
      continue
    }

    const sx = b.maxX - b.minX
    const sz = b.maxZ - b.minZ
    const maxDim = Math.max(sx, sz)
    if (maxDim <= minCell || out.length + queue.length >= MAX_FLOOR_LEAVES) {
      const mx = (b.minX + b.maxX) * 0.5
      const mz = (b.minZ + b.maxZ) * 0.5
      if (Math.hypot(mx - lx, mz - lz) >= rGround * 0.92) out.push(b)
      continue
    }
    if (sx >= sz) {
      const mid = (b.minX + b.maxX) * 0.5
      queue.push({ ...b, maxX: mid }, { ...b, minX: mid })
    } else {
      const mid = (b.minZ + b.maxZ) * 0.5
      queue.push({ ...b, maxZ: mid }, { ...b, minZ: mid })
    }
  }
  return mergeLeaves(out, false)
}

/**
 * First-class Real-Time Environment Destruction & Spherical Vaporization Manager:
 * - High Explosive ('he'): jagged breaches through walls/containers + rubble/rebar rims + blasted ground craters
 * - Nova ('nova'): Forever War razor-clean exact-sphere voids with real PBR shadowed volcanic obsidian
 *   cross-sections, unified CSG-merged hemispherical craters (zero overlapping saucer lips!), & sunlit shadow holes
 * - Physically carves Rapier3D static colliders so bullets, grenades, AI & players pass straight through breaches!
 * - Zero leaks: all cap meshes, crater patches, sub-colliders, and rubble props reset cleanly on `reset()` / `dispose()`.
 */
type CarveMeshBinding = {
  mesh: T.Mesh
  origMat: T.Material | T.Material[]
  carveMat?: T.Material | T.Material[]
  origDepth?: T.Material
  novaOnly?: boolean
  floorOnly?: boolean
}

type LeafNode = {
  tb: TrackedBox
  leafIdx: number
  leaf: LocalBox
  wx: number
  wy: number
  wz: number
  hx: number
  hy: number
  hz: number
  cos: number
  sin: number
  aMinX: number
  aMaxX: number
  aMinY: number
  aMaxY: number
  aMinZ: number
  aMaxZ: number
}

function leavesTouch(a: LeafNode, b: LeafNode): boolean {
  if (a.tb === b.tb) {
    const ox = Math.min(a.leaf.maxX, b.leaf.maxX) - Math.max(a.leaf.minX, b.leaf.minX)
    if (ox < -0.06) return false
    const oy = Math.min(a.leaf.maxY, b.leaf.maxY) - Math.max(a.leaf.minY, b.leaf.minY)
    if (oy < -0.06) return false
    const oz = Math.min(a.leaf.maxZ, b.leaf.maxZ) - Math.max(a.leaf.minZ, b.leaf.minZ)
    if (oz < -0.06) return false
    return (ox >= 0.04 ? 1 : 0) + (oy >= 0.04 ? 1 : 0) + (oz >= 0.04 ? 1 : 0) >= 2
  }

  const PAD = 0.09
  if (
    a.aMaxX + PAD < b.aMinX ||
    b.aMaxX + PAD < a.aMinX ||
    a.aMaxY + PAD < b.aMinY ||
    b.aMaxY + PAD < a.aMinY ||
    a.aMaxZ + PAD < b.aMinZ ||
    b.aMaxZ + PAD < a.aMinZ
  ) {
    return false
  }
  const oy = Math.min(a.aMaxY, b.aMaxY) - Math.max(a.aMinY, b.aMinY)
  if (oy < -PAD) return false

  const dx = b.wx - a.wx
  const dz = b.wz - a.wz
  const satOverlap = (ax: number, az: number): number => {
    const dist = Math.abs(dx * ax + dz * az)
    const rA = a.hx * Math.abs(a.cos * ax - a.sin * az) + a.hz * Math.abs(a.sin * ax + a.cos * az)
    const rB = b.hx * Math.abs(b.cos * ax - b.sin * az) + b.hz * Math.abs(b.sin * ax + b.cos * az)
    return rA + rB - dist
  }

  const ovAX = satOverlap(a.cos, -a.sin)
  if (ovAX < -PAD) return false
  const ovAZ = satOverlap(a.sin, a.cos)
  if (ovAZ < -PAD) return false

  if (Math.abs(a.tb.yaw - b.tb.yaw) > 1e-4) {
    if (satOverlap(b.cos, -b.sin) < -PAD) return false
    if (satOverlap(b.sin, b.cos) < -PAD) return false
  }

  return (ovAX >= 0.03 ? 1 : 0) + (ovAZ >= 0.03 ? 1 : 0) + (oy >= 0.03 ? 1 : 0) >= 2
}

export class WorldDestructionSystem {
  root = new T.Group()
  readonly uniforms: CarveUniforms = createCarveUniforms()
  readonly maxCarves = MAX_CARVES
  records: CarveRecord[] = []
  collapses: CollapseBoxRecord[] = []

  private boxes: TrackedBox[] = []
  private caps: CavityCapSlot[] = []
  private craterPatches: UnifiedCraterPatch[] = []
  private sectorBindings: CarveMeshBinding[] = []
  private destructibleBindings: CarveMeshBinding[] = []
  private worldBindings: CarveMeshBinding[] = []
  private carveVisualsActive = false
  private unifiedCraterMat: T.MeshStandardMaterial
  private carveDepthMat: T.MeshDepthMaterial
  private carveDepthDoubleMat: T.MeshDepthMaterial
  private carveDepthMapMat: T.MeshDepthMaterial
  private carveDepthDoubleMapMat: T.MeshDepthMaterial
  private carveDepthNovaMat: T.MeshDepthMaterial
  private depthDummyTex: T.DataTexture
  private heRubbleGroup = new T.Group()
  private rubbleColliders: R.Collider[] = []
  private ownedMaterials: T.Material[] = []
  private pendingFloorBroadphaseSync = false
  private readonly _pendingFloorHit = { y: 0, toi: 0, nx: 0, ny: 1, nz: 0 }
  private ownedWorldMaterials: T.Material[] = []
  private sectorClonedBySrc = new Map<T.Material, T.Material>()
  private sectorFloorClonedBySrc = new Map<T.Material, T.Material>()
  private destructibleClonedBySrc = new Map<T.Material, T.Material>()
  private worldClonedBySrc = new Map<T.Material, T.Material>()
  private worldFloorClonedBySrc = new Map<T.Material, T.Material>()
  private capSphereGeo: T.SphereGeometry
  private rubbleBoxGeo: T.BoxGeometry
  private rubbleRodGeo: T.CylinderGeometry
  private rubbleMat = surface(0x58524b, 'stone', 1, 1)
  private slabMat = surface(0x7c756c, 'slab', 1, 1)
  private scorchedMat = polymer(0x1b1816, 0.92, 0.08)
  private rebarMat = metal(0x613926, 0.66, 0.74, 0.95)
  private steelBeamMat = metal(0x3a4046, 0.52, 0.78, 1.0)
  private seedCounter = 1
  private nextRecordId = 1
  private groundIdxBuf: number[] = []
  private groundRecords: CarveRecord[] = []
  private groundMinX = Infinity
  private groundMaxX = -Infinity
  private groundMinZ = Infinity
  private groundMaxZ = -Infinity
  private _groundCraterVersion = 0
  private epicenterClearPos: Vec | null = null
  private epicenterClearRadius = 0
  private collapseGrid = new Map<number, number[]>()
  private collapseBucketPool: number[][] = []
  private collapseUsedBuckets: number[][] = []
  private collapseSeenStamp = new Int32Array(0)
  private collapseStampCounter = 0
  private externalBaseHeightFn: ((x: number, z: number) => number) | null = null
  private externalCraterHeightFn: ((x: number, z: number) => number) | null = null
  private externalCraterSurfaceFn:
    | ((x: number, z: number) => { y: number; nx: number; ny: number; nz: number; inside: boolean })
    | null = null

  get groundCraterVersion(): number {
    return this._groundCraterVersion
  }

  get craterPatchCount(): number {
    return this.craterPatches.length
  }

  get collapseCount(): number {
    return this.collapses.length
  }

  get rubbleClusterCount(): number {
    return this.heRubbleGroup.children.length
  }

  constructor(
    private scene: T.Scene,
    private world: R.World,
  ) {
    this.root.add(this.heRubbleGroup)
    scene.add(this.root)

    this.unifiedCraterMat = createUnifiedCraterPbrMaterial(this.uniforms)
    this.depthDummyTex = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, T.RGBAFormat)
    this.depthDummyTex.needsUpdate = true
    this.carveDepthMat = createCarveDepthMaterial(this.uniforms)
    this.carveDepthMat.side = T.BackSide
    this.carveDepthDoubleMat = createCarveDepthMaterial(this.uniforms)
    this.carveDepthDoubleMat.side = T.DoubleSide
    // WebGLShadowMap sets `depthMat.map = meshMat.map` unconditionally, turning on USE_MAP for textured walls/boulders!
    this.carveDepthMapMat = createCarveDepthMaterial(this.uniforms)
    this.carveDepthMapMat.side = T.BackSide
    this.carveDepthMapMat.map = this.depthDummyTex
    this.carveDepthDoubleMapMat = createCarveDepthMaterial(this.uniforms)
    this.carveDepthDoubleMapMat.side = T.DoubleSide
    this.carveDepthDoubleMapMat.map = this.depthDummyTex
    this.carveDepthNovaMat = createCarveDepthMaterial(this.uniforms, true)
    this.carveDepthNovaMat.side = T.BackSide

    this.rubbleBoxGeo = new T.BoxGeometry(1, 1, 1)
    this.rubbleBoxGeo.userData.shared = true
    this.rubbleRodGeo = new T.CylinderGeometry(1, 1, 1, 5)
    this.rubbleRodGeo.userData.shared = true

    this.capSphereGeo = new T.SphereGeometry(1, 44, 28)
    for (let i = 0; i < MAX_CAP_SLOTS; i++) {
      const { mat, capUniforms } = createInteriorCapPbrMaterial(this.uniforms)
      const mesh = new T.Mesh(this.capSphereGeo, mat)
      mesh.visible = false
      mesh.frustumCulled = false
      // Do NOT cast shadows from the uncut cap sphere (buildings already carve shadow holes via carveDepthMat!)
      mesh.castShadow = false
      mesh.receiveShadow = true
      this.root.add(mesh)
      this.caps.push({ mesh, mat, capUniforms, active: false, recordIdx: -1, boxes: [] })
    }
  }

  /** Register sector static colliders & static meshes; carving shaders activate lazily on first HE/Nova carve (zero overhead beforehand!). */
  bindSector(
    sectorRoot: T.Object3D,
    specs: readonly CarvableBoxSpec[],
    opts?: {
      externalBaseHeightFn?: (x: number, z: number) => number
      externalCraterHeightFn?: (x: number, z: number) => number
      externalCraterSurfaceFn?: (
        x: number,
        z: number,
      ) => { y: number; nx: number; ny: number; nz: number; inside: boolean }
    },
  ) {
    this.clearBeforeSectorDispose()
    this.externalBaseHeightFn = opts?.externalBaseHeightFn ?? null
    this.externalCraterHeightFn = opts?.externalCraterHeightFn ?? null
    this.externalCraterSurfaceFn = opts?.externalCraterSurfaceFn ?? null

    for (const sp of specs) {
      this.boxes.push({
        ...sp,
        cos: Math.cos(sp.yaw),
        sin: Math.sin(sp.yaw),
        carved: false,
        collapsed: false,
        craterRemoved: false,
        streamDisabled: false,
        initiallyGrounded: false,
        leaves: [
          {
            minX: -sp.w * 0.5,
            maxX: sp.w * 0.5,
            minY: -sp.h * 0.5,
            maxY: sp.h * 0.5,
            minZ: -sp.d * 0.5,
            maxZ: sp.d * 0.5,
          },
        ],
        subColliders: [],
      })
    }

    this.computeInitialGroundedness()

    sectorRoot.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return
      if (obj.userData.noCarve) return
      const mat = obj.material
      if (!mat) return
      this.sectorBindings.push({
        mesh: obj,
        origMat: Array.isArray(mat) ? [...mat] : mat,
        origDepth: obj.customDepthMaterial,
        floorOnly: !!obj.userData.carveFloorOnly,
      })
    })
  }

  /**
   * Bind glass window frame/pane meshes for Nova-only razor-edge shearing
   * (HE blasts cleanly collapse whole frames instead of leaving half-sheared black boxes).
   */
  bindDestructibleGlassRoot(glassRootObjects: readonly T.Object3D[]) {
    this.destructibleBindings.length = 0
    for (let i = 0; i < glassRootObjects.length; i++) {
      glassRootObjects[i].traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return
        if (obj.userData.noCarve) return
        const mat = obj.material
        if (!mat) return
        this.destructibleBindings.push({
          mesh: obj,
          origMat: Array.isArray(mat) ? [...mat] : mat,
          origDepth: obj.customDepthMaterial,
          novaOnly: true,
        })
      })
    }
    if (this.carveVisualsActive && this.destructibleBindings.length > 0) {
      this.applyBindings(
        this.destructibleBindings,
        this.ownedMaterials,
        this.destructibleClonedBySrc,
        this.destructibleClonedBySrc,
        true,
      )
    }
  }

  /** Register an exterior persistent world mesh (desert sand, boulders, pebbles, bushes, contact shadows) for lazy carve shader swapping. */
  attachWorldCarvableMesh(mesh: T.Mesh) {
    if (this.worldBindings.some((b) => b.mesh === mesh)) return
    const mat = mesh.material
    if (!mat) return
    const binding: CarveMeshBinding = {
      mesh,
      origMat: Array.isArray(mat) ? [...mat] : mat,
      origDepth: mesh.customDepthMaterial,
      floorOnly: !!mesh.userData.carveFloorOnly,
    }
    this.worldBindings.push(binding)
    if (this.carveVisualsActive) {
      this.applyBindings([binding], this.ownedWorldMaterials, this.worldClonedBySrc, this.worldFloorClonedBySrc)
    }
  }

  /** Legacy direct-material injection fallback (only used if caller passes a standalone material without a mesh). */
  attachSharedWorldMaterial(mat: T.Material) {
    injectCarveUniforms(mat, this.uniforms)
  }

  /** Attach custom shadow-carving depth material to an exterior shadow-casting world mesh (lazy via attachWorldCarvableMesh). */
  attachCarveShadowCaster(mesh: T.Mesh) {
    this.attachWorldCarvableMesh(mesh)
  }

  private prepareBindings(
    bindings: CarveMeshBinding[],
    ownedBucket: T.Material[],
    clonedBySrc: Map<T.Material, T.Material>,
    floorClonedBySrc: Map<T.Material, T.Material>,
    novaOnly = false,
  ) {
    const getCarved = (src: T.Material, floorOnly: boolean): T.Material => {
      if (src.userData.__osoCarveInjected) return src
      if (src.userData.carveInPlace) {
        injectCarveUniforms(src, this.uniforms, 'carve-v4', novaOnly, floorOnly)
        return src
      }
      const cache = floorOnly ? floorClonedBySrc : clonedBySrc
      let cloned = cache.get(src)
      if (!cloned) {
        cloned = src.clone()
        cloned.onBeforeCompile = src.onBeforeCompile
        cloned.customProgramCacheKey = src.customProgramCacheKey
        injectCarveUniforms(cloned, this.uniforms, 'carve-v4', novaOnly, floorOnly)
        cache.set(src, cloned)
        ownedBucket.push(cloned)
      }
      return cloned
    }
    for (const b of bindings) {
      if (!b.carveMat) {
        const isFloorOnly = !!b.floorOnly && !novaOnly
        b.carveMat = Array.isArray(b.origMat)
          ? b.origMat.map((m) => getCarved(m, isFloorOnly))
          : getCarved(b.origMat, isFloorOnly)
      }
    }
  }

  private applyBindings(
    bindings: CarveMeshBinding[],
    ownedBucket: T.Material[],
    clonedBySrc: Map<T.Material, T.Material>,
    floorClonedBySrc: Map<T.Material, T.Material>,
    novaOnly = false,
  ) {
    this.prepareBindings(bindings, ownedBucket, clonedBySrc, floorClonedBySrc, novaOnly)
    const depthMat = novaOnly ? this.carveDepthNovaMat : this.carveDepthMat
    for (const b of bindings) {
      if (b.carveMat) b.mesh.material = b.carveMat
      if (b.mesh.castShadow && !b.origDepth) {
        b.mesh.customDepthMaterial = depthMat
      }
    }
  }

  /**
   * Pre-create carved material clones & return lightweight proxy groups for startup / sector-switch GPU shader
   * precompilation without activating carve visuals before the first blast (zero steady-state overhead!).
   */
  buildPrewarmObjects(includeWorld = true): {
    worldGroup: T.Group
    depthGroup: T.Group
    dispose: () => void
  } {
    this.prepareBindings(
      this.sectorBindings,
      this.ownedMaterials,
      this.sectorClonedBySrc,
      this.sectorFloorClonedBySrc,
      false,
    )
    if (this.destructibleBindings.length > 0) {
      this.prepareBindings(
        this.destructibleBindings,
        this.ownedMaterials,
        this.destructibleClonedBySrc,
        this.destructibleClonedBySrc,
        true,
      )
    }
    if (includeWorld) {
      this.prepareBindings(
        this.worldBindings,
        this.ownedWorldMaterials,
        this.worldClonedBySrc,
        this.worldFloorClonedBySrc,
        false,
      )
    }

    const worldGroup = new T.Group()
    const depthGroup = new T.Group()
    const tempGeos: T.BufferGeometry[] = []
    const seen = new Set<string>()
    let sawShadowStatic = false
    let sawShadowInstanced = false

    const addBindingProxies = (bindings: CarveMeshBinding[]) => {
      for (let i = 0; i < bindings.length; i++) {
        const b = bindings[i]
        const srcMesh = b.mesh
        const geo = srcMesh.geometry
        if (!geo) continue
        const isInst = (srcMesh as T.InstancedMesh).isInstancedMesh === true
        const hasInstColor = isInst && !!(srcMesh as T.InstancedMesh).instanceColor
        if (srcMesh.castShadow && !b.origDepth) {
          if (isInst) sawShadowInstanced = true
          else sawShadowStatic = true
        }
        const carveMats = !b.carveMat ? [] : Array.isArray(b.carveMat) ? b.carveMat : [b.carveMat]
        const hasCol = !!geo.attributes.color
        const hasUv = !!geo.attributes.uv
        const hasNorm = !!geo.attributes.normal
        const hasTan = !!geo.attributes.tangent
        for (let mi = 0; mi < carveMats.length; mi++) {
          const mat = carveMats[mi]
          const key = `${mat.uuid}|${isInst ? 1 : 0}|${hasInstColor ? 1 : 0}|${srcMesh.receiveShadow ? 1 : 0}|${hasCol ? 1 : 0}|${hasUv ? 1 : 0}|${hasNorm ? 1 : 0}|${hasTan ? 1 : 0}`
          if (seen.has(key)) continue
          seen.add(key)
          let proxy: T.Mesh
          if (isInst) {
            const im = new T.InstancedMesh(geo, mat, 1)
            if (hasInstColor) {
              im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3), 3)
            }
            proxy = im
          } else {
            proxy = new T.Mesh(geo, mat)
          }
          proxy.receiveShadow = srcMesh.receiveShadow
          proxy.castShadow = false
          worldGroup.add(proxy)
        }
      }
    }

    addBindingProxies(this.sectorBindings)
    addBindingProxies(this.destructibleBindings)
    if (includeWorld) addBindingProxies(this.worldBindings)

    const craterGeo = new T.PlaneGeometry(1, 1)
    craterGeo.setAttribute('aCraterBaseY', new T.BufferAttribute(new Float32Array(craterGeo.attributes.position.count), 1))
    tempGeos.push(craterGeo)
    const craterProxy = new T.Mesh(craterGeo, this.unifiedCraterMat)
    craterProxy.receiveShadow = true
    worldGroup.add(craterProxy)

    for (const mat of [this.rubbleMat, this.slabMat, this.scorchedMat, this.rebarMat, this.steelBeamMat]) {
      const m = new T.Mesh(this.rubbleBoxGeo, mat)
      m.receiveShadow = true
      worldGroup.add(m)
    }

    if (sawShadowStatic || includeWorld) {
      depthGroup.add(
        new T.Mesh(this.rubbleBoxGeo, this.carveDepthMat),
        new T.Mesh(this.rubbleBoxGeo, this.carveDepthDoubleMat),
        new T.Mesh(this.rubbleBoxGeo, this.carveDepthMapMat),
        new T.Mesh(this.rubbleBoxGeo, this.carveDepthDoubleMapMat),
        new T.Mesh(this.rubbleBoxGeo, this.carveDepthNovaMat),
      )
    }
    if (sawShadowInstanced || includeWorld) {
      for (const dm of [
        this.carveDepthMat,
        this.carveDepthDoubleMat,
        this.carveDepthMapMat,
        this.carveDepthDoubleMapMat,
      ]) {
        const im = new T.InstancedMesh(this.rubbleBoxGeo, dm, 1)
        im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3), 3)
        depthGroup.add(im)
      }
    }

    return {
      worldGroup,
      depthGroup,
      dispose: () => {
        for (const g of tempGeos) g.dispose()
      },
    }
  }

  private activateCarveVisuals() {
    if (this.carveVisualsActive) return
    this.carveVisualsActive = true
    this.applyBindings(
      this.sectorBindings,
      this.ownedMaterials,
      this.sectorClonedBySrc,
      this.sectorFloorClonedBySrc,
      false,
    )
    if (this.destructibleBindings.length > 0) {
      this.applyBindings(
        this.destructibleBindings,
        this.ownedMaterials,
        this.destructibleClonedBySrc,
        this.destructibleClonedBySrc,
        true,
      )
    }
    this.applyBindings(
      this.worldBindings,
      this.ownedWorldMaterials,
      this.worldClonedBySrc,
      this.worldFloorClonedBySrc,
      false,
    )
  }

  private deactivateCarveVisuals() {
    if (!this.carveVisualsActive) return
    this.carveVisualsActive = false
    for (const b of this.sectorBindings) {
      b.mesh.material = b.origMat
      b.mesh.customDepthMaterial = b.origDepth
    }
    for (const b of this.destructibleBindings) {
      b.mesh.material = b.origMat
      b.mesh.customDepthMaterial = b.origDepth
    }
    for (const b of this.worldBindings) {
      b.mesh.material = b.origMat
      b.mesh.customDepthMaterial = b.origDepth
    }
  }

  private fullLocalBox(tb: TrackedBox): LocalBox {
    return {
      minX: -tb.w * 0.5,
      maxX: tb.w * 0.5,
      minY: -tb.h * 0.5,
      maxY: tb.h * 0.5,
      minZ: -tb.d * 0.5,
      maxZ: tb.d * 0.5,
    }
  }

  private recordHitsBox(rec: CarveRecord, tb: TrackedBox): boolean {
    const dx = rec.center.x - tb.x
    const dy = rec.center.y - tb.y
    const dz = rec.center.z - tb.z
    const lx = dx * tb.cos - dz * tb.sin
    const lz = dx * tb.sin + dz * tb.cos

    _tmpFullBox.minX = -tb.w * 0.5
    _tmpFullBox.maxX = tb.w * 0.5
    _tmpFullBox.minY = -tb.h * 0.5
    _tmpFullBox.maxY = tb.h * 0.5
    _tmpFullBox.minZ = -tb.d * 0.5
    _tmpFullBox.maxZ = tb.d * 0.5

    if (tb.isFloor) {
      if (rec.groundRadius < 0.45) return false
      const topY = tb.y + tb.h * 0.5
      if (Math.abs(topY - rec.floorY) > 0.35) return false
      return boxDistSqToPointXZ(_tmpFullBox, lx, lz) < rec.groundRadius * rec.groundRadius
    }

    return boxDistSqToPoint(_tmpFullBox, lx, dy, lz) < rec.radius * rec.radius
  }

  private carveBoxLeavesWithRecord(tb: TrackedBox, leaves: LocalBox[], rec: CarveRecord): LocalBox[] {
    const dx = rec.center.x - tb.x
    const dy = rec.center.y - tb.y
    const dz = rec.center.z - tb.z
    const lx = dx * tb.cos - dz * tb.sin
    const lz = dx * tb.sin + dz * tb.cos

    if (tb.isFloor) {
      return splitFloorBoxXZ(leaves, lx, lz, rec.groundRadius)
    }

    return splitBox3D(leaves, lx, dy, lz, rec.radius, rec.mode, rec.seed)
  }

  private reconcileBoxLeaves(tb: TrackedBox) {
    if (tb.collapsed || tb.craterRemoved) return
    const fullBox = this.fullLocalBox(tb)
    let leaves: LocalBox[] = [fullBox]
    let hitAny = false
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i]
      if (!this.recordHitsBox(rec, tb)) continue
      leaves = this.carveBoxLeavesWithRecord(tb, leaves, rec)
      hitAny = true
    }
    if (hitAny) {
      this.commitBoxLeaves(tb, leaves)
    } else {
      for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
      tb.subColliders.length = 0
      tb.leaves = [fullBox]
      tb.carved = false
      if (tb.collider) {
        if (tb.streamDisabled) {
          if (tb.collider.isEnabled()) {
            tb.collider.setCollisionGroups(0)
            tb.collider.setSolverGroups(0)
            tb.collider.setEnabled(false)
          }
        } else {
          const wasDisabled = !tb.collider.isEnabled()
          tb.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
          tb.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
          tb.collider.setEnabled(true)
          if (tb.isFloor && wasDisabled) this.pendingFloorBroadphaseSync = true
        }
      }
      if (tb.attachedObjects) {
        for (const obj of tb.attachedObjects) obj.visible = true
      }
    }
  }

  /** Purge any carved sub-colliders, records, collapses, caps, craters & rubble tied to the Ironspire Base when `craterBase('nova')` swaps intact -> obsidian mega-crater. */
  clearBaseCarvings() {
    let dirty = false
    this.epicenterClearPos = null
    this.epicenterClearRadius = 0
    if (this.rubbleColliders.length > 0) {
      this.clearCollapseRubble()
      dirty = true
    }
    const baseBoxes: TrackedBox[] = []
    for (const tb of this.boxes) {
      if (!tb.isBase) continue
      baseBoxes.push(tb)
      for (const sc of tb.subColliders) {
        this.world.removeCollider(sc, true)
        dirty = true
      }
      tb.subColliders.length = 0
      tb.carved = false
      tb.collapsed = false
      if (!tb.isFloor) tb.craterRemoved = true
      tb.leaves = [this.fullLocalBox(tb)]
      if (tb.attachedObjects) {
        for (const obj of tb.attachedObjects) obj.visible = true
      }
    }

    let purgedCollapse = false
    for (let i = this.collapses.length - 1; i >= 0; i--) {
      if (this.collapses[i].isBase) {
        this.collapses.splice(i, 1)
        purgedCollapse = true
      }
    }

    if (baseBoxes.length > 0 && this.records.length > 0) {
      const oldToNewIdx: number[] = new Array(this.records.length)
      const survivingRecords: CarveRecord[] = []
      const purgedRecords: CarveRecord[] = []
      const purgedIds = new Set<number>()
      let purgedHadGround = false

      for (let i = 0; i < this.records.length; i++) {
        const rec = this.records[i]
        let hitsBase = false
        for (let j = 0; j < baseBoxes.length; j++) {
          if (this.recordHitsBox(rec, baseBoxes[j])) {
            hitsBase = true
            break
          }
        }
        if (hitsBase) {
          oldToNewIdx[i] = -1
          purgedRecords.push(rec)
          purgedIds.add(rec.id)
          if (!rec.externalGround && rec.groundRadius >= 0.45) purgedHadGround = true
        } else {
          oldToNewIdx[i] = survivingRecords.length
          survivingRecords.push(rec)
        }
      }

      if (purgedRecords.length > 0) {
        this.records = survivingRecords

        for (const c of this.caps) {
          if (!c.active) continue
          const newIdx = c.recordIdx >= 0 && c.recordIdx < oldToNewIdx.length ? oldToNewIdx[c.recordIdx] : -1
          if (newIdx === -1) {
            c.active = false
            c.recordIdx = -1
            c.boxes.length = 0
            c.mesh.visible = false
            c.capUniforms.uSelfIdx.value = -1
            c.capUniforms.uBoxCount.value = 0
          } else {
            c.recordIdx = newIdx
            c.capUniforms.uSelfIdx.value = newIdx
          }
        }

        this.pruneHeRubbleForRecordIds(purgedIds)

        for (const tb of this.boxes) {
          if (tb.isBase || !tb.carved || tb.indestructible) continue
          if (purgedRecords.some((r) => this.recordHitsBox(r, tb))) {
            this.reconcileBoxLeaves(tb)
            dirty = true
          }
        }

        if (purgedHadGround) {
          this.refreshGroundCache()
          this.rebuildUnifiedGroundCraters()
          dirty = true
        }

        this.syncUniforms()
        if (this.records.length === 0 && this.collapses.length === 0) {
          this.deactivateCarveVisuals()
        }
      } else if (purgedCollapse) {
        this.syncUniforms()
      }
    } else if (purgedCollapse) {
      this.syncUniforms()
      if (this.records.length === 0 && this.collapses.length === 0) {
        this.deactivateCarveVisuals()
      }
    }

    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /**
   * Purge ONLY carved building-wall sub-colliders, collapses, interior caps & wall-mounted rebar for collapsed Ironspire
   * structures (`tb.isBase && !tb.isFloor`) while PRESERVING all live CSG-merged HE ground craters & crater rubble!
   */
  clearBaseWallCarvings() {
    let dirty = false
    for (const tb of this.boxes) {
      if (!tb.isBase || tb.isFloor) continue
      if (tb.subColliders.length > 0) {
        for (const sc of tb.subColliders) {
          this.world.removeCollider(sc, true)
          dirty = true
        }
        tb.subColliders.length = 0
      }
      tb.carved = false
      tb.collapsed = false
      tb.craterRemoved = true
      tb.leaves = [this.fullLocalBox(tb)]
      if (tb.attachedObjects) {
        for (const obj of tb.attachedObjects) obj.visible = true
      }
    }

    let purgedCollapse = false
    for (let i = this.collapses.length - 1; i >= 0; i--) {
      if (this.collapses[i].isBase) {
        this.collapses.splice(i, 1)
        purgedCollapse = true
      }
    }
    if (purgedCollapse) this.syncUniforms()

    for (const c of this.caps) {
      if (!c.active) continue
      const surviving = c.boxes.filter((b) => !(b.isBase && !b.isFloor))
      if (surviving.length === 0) {
        c.active = false
        c.recordIdx = -1
        c.boxes.length = 0
        c.mesh.visible = false
        c.capUniforms.uSelfIdx.value = -1
        c.capUniforms.uBoxCount.value = 0
      } else if (surviving.length !== c.boxes.length) {
        c.boxes = surviving
        const u = c.capUniforms
        const n = Math.min(MAX_CAP_BOXES, surviving.length)
        u.uBoxCount.value = n
        for (let i = 0; i < n; i++) {
          const b = surviving[i]
          u.uBoxPosYaw.value[i].set(b.x, b.y, b.z, b.yaw)
          u.uBoxHalf.value[i].set(b.w * 0.5, b.h * 0.5, b.d * 0.5, 1)
        }
      }
    }

    // Remove high wall-mounted rebar rods that belonged to vanished base walls (keep all ground-seated rubble!)
    const children = this.heRubbleGroup.children
    for (let i = children.length - 1; i >= 0; i--) {
      const ch = children[i]
      if (!ch.userData.onBaseWall) continue
      this.removeRubbleNode(ch)
    }
    this.pruneDetachedWallRubble()

    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /**
   * Reclaim all CSG carves, collapse boxes, wall rubble, and sub-colliders inside a base repair zone
   * AND restore original intact colliders for boxes in that zone (enables infinite open-world destroy + rebuild!).
   */
  reclaimCarvesInZone(center: Vec, radius: number, restoreOriginalColliders = true) {
    this.clearZoneCarvings(center, radius, true, !restoreOriginalColliders)
    let dirty = false
    if (restoreOriginalColliders) {
      for (const tb of this.boxes) {
        if (!tb.isBase || !tb.collider) continue
        const d = Math.hypot(tb.x - center.x, tb.z - center.z)
        if (d > radius + Math.max(tb.w, tb.d) * 0.5) continue
        tb.craterRemoved = false
        tb.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
        tb.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
        tb.collider.setEnabled(true)
        dirty = true
      }
    }
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /**
   * Keep carved/collapsed Rapier colliders in sync when a multi-base open-world cell streams in or out:
   * - Dehydrated (`showIntact = false`): disables all `subColliders` for carved walls in this base.
   * - Re-hydrated (`showIntact = true`): keeps original uncarved `tb.collider` disabled on carved/collapsed walls
   *   and re-enables only surviving carved `subColliders` (prevents invisible solid walls over open breaches!).
   */
  syncZoneColliderStreaming(
    intactHandles: ReadonlySet<number>,
    showIntact: boolean,
    cratered = false,
    streamZoneId?: string,
  ) {
    let dirty = false
    const grp = showIntact ? DEFAULT_COLLIDER_GROUPS : 0
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      const matchesZone = streamZoneId !== undefined && tb.streamZoneId === streamZoneId
      const matchesHandle = !!tb.collider && intactHandles.has(tb.collider.handle)
      if (!matchesZone && !matchesHandle) continue
      tb.streamDisabled = !showIntact
      tb.craterRemoved = cratered
      if (tb.attachedObjects) {
        const showAttached = showIntact && !tb.collapsed && !cratered && tb.leaves.length > 0
        for (let a = 0; a < tb.attachedObjects.length; a++) {
          tb.attachedObjects[a].visible = showAttached
        }
      }
      if (!tb.collider || (!tb.carved && !tb.collapsed)) continue
      if (tb.collider.isEnabled()) {
        tb.collider.setCollisionGroups(0)
        tb.collider.setSolverGroups(0)
        tb.collider.setEnabled(false)
        dirty = true
      }
      const subOn = showIntact && !tb.collapsed
      const subGrp = subOn ? grp : 0
      for (let j = 0; j < tb.subColliders.length; j++) {
        const sc = tb.subColliders[j]
        if (sc.isEnabled() !== subOn) {
          sc.setCollisionGroups(subGrp)
          sc.setSolverGroups(subGrp)
          sc.setEnabled(subOn)
          dirty = true
        }
      }
    }
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Report live carve & collapse slot consumption for [F3] Open-World Telemetry. */
  getUsageCounts() {
    return {
      carves: this.records.length,
      maxCarves: MAX_CARVES,
      collapses: this.collapses.length,
      maxCollapses: MAX_COLLAPSES,
    }
  }

  /**
   * Purge carved walls/collapses (and optionally ground craters when `includeFloors = true`) strictly inside
   * a single base's zone `(center, radius)` without disturbing other bases in multi-base open-world theaters!
   */
  clearZoneCarvings(center: Vec, radius: number, includeFloors: boolean, markCraterRemoved = true) {
    let dirty = false
    const zoneBoxes: TrackedBox[] = []
    for (const tb of this.boxes) {
      if (!tb.isBase) continue
      if (!includeFloors && tb.isFloor) continue
      const d = Math.hypot(tb.x - center.x, tb.z - center.z)
      if (d > radius + Math.max(tb.w, tb.d) * 0.5) continue
      zoneBoxes.push(tb)
      if (tb.subColliders.length > 0) {
        for (const sc of tb.subColliders) {
          this.world.removeCollider(sc, true)
          dirty = true
        }
        tb.subColliders.length = 0
      }
      tb.carved = false
      tb.collapsed = false
      if (!tb.isFloor) tb.craterRemoved = markCraterRemoved
      tb.leaves = [this.fullLocalBox(tb)]
      if (tb.attachedObjects) {
        for (const obj of tb.attachedObjects) obj.visible = true
      }
    }

    let purgedCollapse = false
    for (let i = this.collapses.length - 1; i >= 0; i--) {
      const c = this.collapses[i]
      if (!c.isBase) continue
      if (Math.hypot(c.cx - center.x, c.cz - center.z) <= radius + Math.max(c.hx, c.hz)) {
        this.collapses.splice(i, 1)
        purgedCollapse = true
      }
    }

    const zoneBoxSet = new Set(zoneBoxes)
    if (includeFloors && this.records.length > 0) {
      const oldToNewIdx: number[] = new Array(this.records.length)
      const survivingRecords: CarveRecord[] = []
      const purgedRecords: CarveRecord[] = []
      const purgedIds = new Set<number>()
      let purgedHadGround = false

      for (let i = 0; i < this.records.length; i++) {
        const rec = this.records[i]
        const dist = Math.hypot(rec.center.x - center.x, rec.center.z - center.z)
        let inZone = dist <= radius + rec.groundRadius * 0.35
        if (!inZone) {
          for (let j = 0; j < zoneBoxes.length; j++) {
            if (this.recordHitsBox(rec, zoneBoxes[j])) {
              inZone = true
              break
            }
          }
        }
        if (inZone) {
          oldToNewIdx[i] = -1
          purgedRecords.push(rec)
          purgedIds.add(rec.id)
          if (!rec.externalGround && rec.groundRadius >= 0.45) purgedHadGround = true
        } else {
          oldToNewIdx[i] = survivingRecords.length
          survivingRecords.push(rec)
        }
      }

      if (purgedRecords.length > 0) {
        this.records = survivingRecords
        for (const c of this.caps) {
          if (!c.active) continue
          const newIdx = c.recordIdx >= 0 && c.recordIdx < oldToNewIdx.length ? oldToNewIdx[c.recordIdx] : -1
          if (newIdx === -1) {
            c.active = false
            c.recordIdx = -1
            c.boxes.length = 0
            c.mesh.visible = false
            c.capUniforms.uSelfIdx.value = -1
            c.capUniforms.uBoxCount.value = 0
          } else {
            c.recordIdx = newIdx
            c.capUniforms.uSelfIdx.value = newIdx
          }
        }
        this.pruneHeRubbleForRecordIds(purgedIds)
        for (const tb of this.boxes) {
          if (zoneBoxSet.has(tb) || !tb.carved || tb.indestructible) continue
          if (purgedRecords.some((r) => this.recordHitsBox(r, tb))) {
            this.reconcileBoxLeaves(tb)
            dirty = true
          }
        }
        if (purgedHadGround) {
          this.refreshGroundCache()
          this.rebuildUnifiedGroundCraters()
          dirty = true
        }
        this.syncUniforms()
        if (this.records.length === 0 && this.collapses.length === 0) {
          this.deactivateCarveVisuals()
        }
      } else if (purgedCollapse) {
        this.syncUniforms()
      }
    } else {
      if (purgedCollapse) this.syncUniforms()
      for (const c of this.caps) {
        if (!c.active) continue
        const surviving = c.boxes.filter((b) => !zoneBoxSet.has(b))
        if (surviving.length === 0) {
          c.active = false
          c.recordIdx = -1
          c.boxes.length = 0
          c.mesh.visible = false
          c.capUniforms.uSelfIdx.value = -1
          c.capUniforms.uBoxCount.value = 0
        } else if (surviving.length !== c.boxes.length) {
          c.boxes = surviving
          const u = c.capUniforms
          const n = Math.min(MAX_CAP_BOXES, surviving.length)
          u.uBoxCount.value = n
          for (let i = 0; i < n; i++) {
            const b = surviving[i]
            u.uBoxPosYaw.value[i].set(b.x, b.y, b.z, b.yaw)
            u.uBoxHalf.value[i].set(b.w * 0.5, b.h * 0.5, b.d * 0.5, 1)
          }
        }
      }
    }

    // Remove rubble chunks inside the purged zone when vaporized by Nova,
    // or prune wall-mounted rebar belonging to vanished base walls during JDAM collapse
    const rSq = (radius + 2.0) * (radius + 2.0)
    if (includeFloors) {
      for (let i = this.heRubbleGroup.children.length - 1; i >= 0; i--) {
        const cluster = this.heRubbleGroup.children[i]
        for (let j = cluster.children.length - 1; j >= 0; j--) {
          const piece = cluster.children[j]
          const dx = piece.position.x - center.x
          const dz = piece.position.z - center.z
          if (dx * dx + dz * dz <= rSq) {
            this.removeRubbleNode(piece)
            dirty = true
          }
        }
        if (cluster.children.length === 0) this.heRubbleGroup.remove(cluster)
      }
    } else {
      for (let i = this.heRubbleGroup.children.length - 1; i >= 0; i--) {
        const cluster = this.heRubbleGroup.children[i]
        if (!cluster.userData.onBaseWall && !cluster.userData.hasWallAnchors) continue
        if (cluster.children.length === 0) {
          cluster.getWorldPosition(_tmpWorldPos)
          const dx = _tmpWorldPos.x - center.x
          const dz = _tmpWorldPos.z - center.z
          if (dx * dx + dz * dz <= rSq) {
            this.removeRubbleNode(cluster)
            dirty = true
          }
          continue
        }
        for (let j = cluster.children.length - 1; j >= 0; j--) {
          const piece = cluster.children[j]
          const anchor = piece.userData.wallAnchor as Vec | undefined
          let px: number
          let pz: number
          if (anchor) {
            px = anchor.x
            pz = anchor.z
          } else {
            piece.getWorldPosition(_tmpWorldPos)
            px = _tmpWorldPos.x
            pz = _tmpWorldPos.z
          }
          const dx = px - center.x
          const dz = pz - center.z
          if (dx * dx + dz * dz <= rSq) {
            this.removeRubbleNode(piece)
            dirty = true
          }
        }
        if (cluster.children.length === 0) this.removeRubbleNode(cluster)
      }
      this.pruneDetachedWallRubble()
    }

    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Check whether at least one live ground-carving HE crater already exists inside `(center, radius)`. */
  hasGroundCraterInZone(center: Vec, radius: number): boolean {
    const rSq = radius * radius
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i]
      if (rec.externalGround || rec.groundRadius < 0.45) continue
      const dx = rec.center.x - center.x
      const dz = rec.center.z - center.z
      if (dx * dx + dz * dz <= rSq) return true
    }
    return false
  }

  private refreshGroundCache() {
    this.groundIdxBuf.length = 0
    this.groundRecords.length = 0
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i]
      if (rec.externalGround || rec.groundRadius < 0.45) continue
      this.groundIdxBuf.push(this.groundRecords.length)
      this.groundRecords.push(rec)
      const lim = rec.groundRadius + 0.95
      const cx = rec.center.x
      const cz = rec.center.z
      if (cx - lim < minX) minX = cx - lim
      if (cx + lim > maxX) maxX = cx + lim
      if (cz - lim < minZ) minZ = cz - lim
      if (cz + lim > maxZ) maxZ = cz + lim
    }
    this.groundMinX = minX
    this.groundMaxX = maxX
    this.groundMinZ = minZ
    this.groundMaxZ = maxZ
    this._groundCraterVersion++
  }

  /** Resolve the highest active terrain floor (`isFloor`) top elevation at `(x, z)` at or below `refY + max(0.75, floorThickness)`. */
  resolveTerrainFloorY(x: number, z: number, refY: number): number {
    let bestY = 0
    let matchedBox = false
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (!tb.isFloor || tb.indestructible || tb.collapsed) continue
      if (!tb.carved && tb.collider && !tb.collider.isEnabled()) continue
      const topY = tb.y + tb.h * 0.5
      const reachBelow = tb.carved ? Math.max(0.75, tb.floorThickness ?? 0) : 0.75
      if (topY > refY + reachBelow || topY <= bestY) continue
      const dx = x - tb.x
      const dz = z - tb.z
      const lx = dx * tb.cos - dz * tb.sin
      if (Math.abs(lx) > tb.w * 0.5) continue
      const lz = dx * tb.sin + dz * tb.cos
      if (Math.abs(lz) > tb.d * 0.5) continue
      bestY = topY
      matchedBox = true
    }
    if (!matchedBox && this.externalBaseHeightFn) {
      return this.externalBaseHeightFn(x, z)
    }
    return bestY
  }

  /** Zero-allocation exact CSG-union ground height at `(x, z)` for a given terrain floor level `baseY` (default 0). */
  sampleGroundHeight(x: number, z: number, baseY = 0): number {
    const n = this.groundRecords.length
    if (
      n === 0 ||
      x < this.groundMinX ||
      x > this.groundMaxX ||
      z < this.groundMinZ ||
      z > this.groundMaxZ
    ) {
      if (n === 0 && this.externalCraterHeightFn) return this.externalCraterHeightFn(x, z)
      return baseY
    }
    const rimY = baseY + CRATER_RIM_Y
    const clipY = baseY + CRATER_CLIP_Y
    const capTopY = baseY + 0.28
    let bestY = capTopY
    let foundAny = false
    for (let i = 0; i < n; i++) {
      const rec = this.groundRecords[i]
      if (Math.abs(rec.floorY - baseY) > 0.25) continue
      const rCut = rec.groundRadius
      const dx = x - rec.center.x
      const dz = z - rec.center.z
      const rSq = dx * dx + dz * dz
      let yk: number
      if (rec.mode === 'nova') {
        const { rCap, yCap } = novaCapParams(rCut, rec.maxCraterDepth)
        const skirtLim = Math.min(rCap - 0.08, rCut + 0.72)
        if (rSq >= skirtLim * skirtLim) continue
        const root = Math.sqrt(Math.max(1e-4, rCap * rCap - rSq))
        yk = Math.min(capTopY, yCap - root + rimY)
      } else {
        const skirtLim = rCut + 0.95
        if (rSq >= skirtLim * skirtLim) continue
        const r = Math.sqrt(rSq)
        const ang = Math.atan2(dz, dx)
        const s5 = Math.sin(ang * 5 + rec.seed * 1.7)
        const c9 = Math.cos(ang * 9 - rec.seed * 2.3)
        const rimF = 0.91 + (Math.sin(ang * 3 + rec.seed * 0.8) * 0.032 + s5 * 0.036 + c9 * 0.022)
        const effR = Math.max(0.1, rCut * rimF)
        const frac = r / effR
        const stdMaxD =
          rCut > 6.2 ? Math.min(1.85 + (rCut - 6.2) * 0.42, 2.55) : Math.min(rCut * 0.44, 1.85)
        const maxDepth = rec.maxCraterDepth > 0.15 ? Math.min(stdMaxD, rec.maxCraterDepth) : stdMaxD
        const tFade = Math.max(0, Math.min(1, frac / 0.35))
        const depthFade = tFade * tFade * (3 - 2 * tFade)
        const jag = (s5 * 0.08 + c9 * 0.05) * depthFade
        const depthScale = maxDepth * (1 + jag * 0.5)
        yk = Math.min(capTopY, -(1 - frac * frac) * depthScale + rimY)
      }
      if (!foundAny || yk < bestY) {
        foundAny = true
        bestY = yk
      }
    }
    if (!foundAny || bestY > clipY) return baseY
    return Math.min(rimY, bestY)
  }

  /** Exact CSG-union ground height & upward surface normal at `(x, z)` across all active carved craters on `baseY` (default 0). */
  sampleGroundSurface(
    x: number,
    z: number,
    baseY = 0,
  ): { y: number; nx: number; ny: number; nz: number; inside: boolean } {
    if (
      this.groundRecords.length === 0 ||
      x < this.groundMinX ||
      x > this.groundMaxX ||
      z < this.groundMinZ ||
      z > this.groundMaxZ
    ) {
      if (this.groundRecords.length === 0 && this.externalCraterSurfaceFn) {
        return this.externalCraterSurfaceFn(x, z)
      }
      return { y: baseY, nx: 0, ny: 1, nz: 0, inside: false }
    }
    const ev = evalCraterClusterSurface(x, z, this.groundRecords, this.groundIdxBuf, baseY)
    if (!ev.inside) {
      return { y: baseY, nx: 0, ny: 1, nz: 0, inside: false }
    }
    return { y: ev.physY, nx: ev.nx, ny: ev.ny, nz: ev.nz, inside: true }
  }

  hasPendingFloorSync(): boolean {
    return this.pendingFloorBroadphaseSync
  }

  markBroadphaseSynced() {
    this.pendingFloorBroadphaseSync = false
  }

  /**
   * Analytical floor surface fallback for the same tick after `applyCarve()` mutates floor colliders,
   * before `world.step()` inserts the newly created sub-colliders / crater trimesh into Rapier's broadphase.
   */
  probePendingFloor(
    x: number,
    y: number,
    z: number,
    maxDist: number,
  ): { y: number; toi: number; nx: number; ny: number; nz: number } | null {
    if (!this.pendingFloorBroadphaseSync) return null
    let found = false
    let bestToi = Infinity
    let bestY = 0
    let bestNx = 0
    let bestNy = 1
    let bestNz = 0
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (!tb.isFloor || tb.collapsed || tb.visualOnly || !tb.collider) continue
      if (!tb.carved && !tb.collider.isEnabled()) continue
      const dx = x - tb.x
      const dz = z - tb.z
      const lx = dx * tb.cos - dz * tb.sin
      if (Math.abs(lx) > tb.w * 0.5) continue
      const lz = dx * tb.sin + dz * tb.cos
      if (Math.abs(lz) > tb.d * 0.5) continue
      const topY = tb.y + tb.h * 0.5
      const surf = this.sampleGroundSurface(x, z, topY)
      if (!surf.inside && tb.carved) {
        let onLeaf = false
        for (let li = 0; li < tb.leaves.length; li++) {
          const lf = tb.leaves[li]
          if (lx >= lf.minX && lx <= lf.maxX && lz >= lf.minZ && lz <= lf.maxZ) {
            onLeaf = true
            break
          }
        }
        if (!onLeaf) continue
      }
      if (surf.ny < 0.35) continue
      if (surf.y > y + 0.02) continue
      const dist = y - surf.y
      if (dist > maxDist) continue
      const toi = Math.max(0, dist)
      if (toi < bestToi) {
        found = true
        bestToi = toi
        bestY = surf.y
        bestNx = surf.nx
        bestNy = surf.ny
        bestNz = surf.nz
      }
    }
    if (!found) return null
    this._pendingFloorHit.y = bestY
    this._pendingFloorHit.toi = bestToi
    this._pendingFloorHit.nx = bestNx
    this._pendingFloorHit.ny = bestNy
    this._pendingFloorHit.nz = bestNz
    return this._pendingFloorHit
  }

  getCarveUniforms(): CarveUniforms {
    return this.uniforms
  }

  /** Check whether a smaller blast is already completely contained within an existing larger carve cavity. */
  isSwallowedByExistingCarve(center: Vec, radius: number): boolean {
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i]
      if (rec.radius < radius + 0.5) continue
      const d = rec.center.distanceTo(center)
      if (d + radius * 0.65 <= rec.radius) return true
    }
    return false
  }

  /** Check whether world point (x, y, z) lies inside any structurally collapsed OBB region. */
  isPointCollapsed(x: number, y: number, z: number, pad = 0): boolean {
    const count = this.collapses.length
    if (count === 0 || y <= 0.045) return false
    for (let i = 0; i < count; i++) {
      const c = this.collapses[i]
      const dy = Math.abs(y - c.cy)
      if (dy > c.hy + pad) continue
      const dx = x - c.cx
      const dz = z - c.cz
      const cc = Math.cos(c.yaw)
      const ss = Math.sin(c.yaw)
      const lx = dx * cc - dz * ss
      const lz = dx * ss + dz * cc
      if (Math.abs(lx) <= c.hx + pad && Math.abs(lz) <= c.hz + pad) return true
    }
    return false
  }

  /**
   * Exact CPU parity test for whether world point (x, y, z) lies inside ANY surviving solid architectural volume
   * (non-floor TrackedBox leaf, or un-cratered ground at y <= 0.08) and NOT inside a carved void or collapsed region.
   */
  hasSolidSupportAt(
    x: number,
    y: number,
    z: number,
    pad = 0.06,
    includeVisualOnly = true,
    ignoreDisabled = false,
  ): boolean {
    if (this.isPointCarved(x, y, z, -0.02)) return false
    if (this.isPointCollapsed(x, y, z, 0)) return false
    if (this.externalCraterHeightFn) {
      const th = this.externalCraterHeightFn(x, z)
      if (Math.abs(y - th) <= 0.16) return true
    }
    if (y <= 0.08) {
      if (this.sampleGroundHeight(x, z, 0) >= y - 0.14) return true
    } else {
      for (let i = 0; i < this.boxes.length; i++) {
        const tb = this.boxes[i]
        if (!tb.isFloor || tb.collapsed || tb.leaves.length === 0) continue
        if (!ignoreDisabled && !tb.carved && tb.collider && !tb.collider.isEnabled()) continue
        const topY = tb.y + tb.h * 0.5
        if (topY <= 0.15 || Math.abs(y - topY) > 0.16) continue
        const dx = x - tb.x
        const dz = z - tb.z
        const lx = dx * tb.cos - dz * tb.sin
        if (Math.abs(lx) > tb.w * 0.5 + pad) continue
        const lz = dx * tb.sin + dz * tb.cos
        if (Math.abs(lz) > tb.d * 0.5 + pad) continue
        if (this.sampleGroundHeight(x, z, topY) >= y - 0.14) return true
      }
    }
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (tb.isFloor || tb.collapsed || tb.craterRemoved || tb.leaves.length === 0) continue
      if (!includeVisualOnly && tb.visualOnly) continue
      if (!ignoreDisabled && (tb.streamDisabled || (!tb.carved && tb.collider && !tb.collider.isEnabled()))) continue
      const dy = y - tb.y
      if (Math.abs(dy) > tb.h * 0.5 + pad) continue
      const dx = x - tb.x
      const dz = z - tb.z
      const lx = dx * tb.cos - dz * tb.sin
      if (Math.abs(lx) > tb.w * 0.5 + pad) continue
      const lz = dx * tb.sin + dz * tb.cos
      if (Math.abs(lz) > tb.d * 0.5 + pad) continue
      for (let li = 0; li < tb.leaves.length; li++) {
        const lf = tb.leaves[li]
        if (
          lx >= lf.minX - pad &&
          lx <= lf.maxX + pad &&
          dy >= lf.minY - pad &&
          dy <= lf.maxY + pad &&
          lz >= lf.minZ - pad &&
          lz <= lf.maxZ + pad
        ) {
          return true
        }
      }
    }
    return false
  }

  /** Exact CPU parity test for whether world point (x, y, z) falls inside any active HE/Nova carved void or collapsed structure. */
  isPointCarved(x: number, y: number, z: number, pad = 0): boolean {
    if (y > 0.045 && this.isPointCollapsed(x, y, z, pad)) return true
    const count = this.records.length
    if (count === 0) return false
    for (let i = 0; i < count; i++) {
      const rec = this.records[i]
      if (y < 0.055 && rec.floorY >= 0.15) continue
      const dx = x - rec.center.x
      const dz = z - rec.center.z
      if (rec.floorY >= 0.15 && rec.groundRadius >= 0.45 && y < rec.floorY - 0.005) {
        const cLim = rec.groundRadius + 0.15 + Math.max(0, pad)
        if (dx * dx + dz * dz < cLim * cLim) continue
      }
      const dy = y - rec.center.y
      const distSq = dx * dx + dy * dy + dz * dz
      const onFloor =
        (rec.floorY < 0.15 && y < 0.055) || (rec.floorY >= 0.15 && Math.abs(y - rec.floorY) < 0.16)
      if (rec.mode === 'nova') {
        if (onFloor) {
          if (rec.groundRadius >= 0.45) {
            const r = rec.groundRadius + pad
            if (r > 0 && dx * dx + dz * dz < r * r) return true
          }
          continue
        }
        const r = rec.radius + pad
        if (r > 0 && distSq < r * r) return true
      } else {
        if (onFloor) {
          if (rec.groundRadius >= 0.45) {
            const gEffR = rec.groundRadius * evalHeRimFactor(dx, dz, rec.seed) + pad
            if (gEffR > 0 && dx * dx + dz * dz < gEffR * gEffR) return true
          }
          continue
        }
        const maxR = rec.radius * 1.02 + Math.max(0, pad)
        if (distSq >= maxR * maxR) continue
        const dist = Math.sqrt(distSq)
        const invD = dist > 1e-5 ? 1 / dist : 0
        const dirX = dist > 1e-5 ? dx * invD : 0
        const dirY = dist > 1e-5 ? dy * invD : 1
        const dirZ = dist > 1e-5 ? dz * invD : 0
        const qx = dirX * 3.1 + rec.seed * 1.7
        const qy = dirY * 3.1 + rec.seed * 0.9
        const qz = dirZ * 3.1 - rec.seed * 1.3
        const a = Math.sin(qx * 1.7 + Math.cos(qz * 2.1)) * Math.cos(qy * 1.9 + Math.sin(qx * 1.3))
        const b = Math.sin(qz * 3.8 - qx * 2.9 + rec.seed) * Math.cos(qy * 3.4 + qz * 2.2)
        const jag = a * 0.62 + b * 0.38
        const effR = rec.radius * (0.88 + 0.14 * jag)
        const r = effR + pad
        if (r > 0 && distSq < r * r) return true
      }
    }
    return false
  }

  private buildLeafNode(tb: TrackedBox, leafIdx: number, leaf: LocalBox): LeafNode {
    const hx = (leaf.maxX - leaf.minX) * 0.5
    const hy = (leaf.maxY - leaf.minY) * 0.5
    const hz = (leaf.maxZ - leaf.minZ) * 0.5
    const mx = (leaf.minX + leaf.maxX) * 0.5
    const my = (leaf.minY + leaf.maxY) * 0.5
    const mz = (leaf.minZ + leaf.maxZ) * 0.5
    const wx = tb.x + mx * tb.cos + mz * tb.sin
    const wy = tb.y + my
    const wz = tb.z - mx * tb.sin + mz * tb.cos
    const absCos = Math.abs(tb.cos)
    const absSin = Math.abs(tb.sin)
    const extX = hx * absCos + hz * absSin
    const extZ = hx * absSin + hz * absCos
    return {
      tb,
      leafIdx,
      leaf,
      wx,
      wy,
      wz,
      hx,
      hy,
      hz,
      cos: tb.cos,
      sin: tb.sin,
      aMinX: wx - extX,
      aMaxX: wx + extX,
      aMinY: wy - hy,
      aMaxY: wy + hy,
      aMinZ: wz - extZ,
      aMaxZ: wz + extZ,
    }
  }

  private isLeafGrounded(n: LeafNode, checkCraters: boolean): boolean {
    if (n.tb.indestructible || n.tb.noCollapse) return true
    let floorY = -1
    if (n.aMinY <= 0.22) {
      floorY = 0
    } else {
      for (let i = 0; i < this.boxes.length; i++) {
        const tb = this.boxes[i]
        if (!tb.isFloor || tb.collapsed) continue
        if (!tb.carved && tb.collider && !tb.collider.isEnabled()) continue
        const topY = tb.y + tb.h * 0.5
        if (topY <= 0.15 || Math.abs(n.aMinY - topY) > 0.25) continue
        const dx = n.wx - tb.x
        const dz = n.wz - tb.z
        const lx = dx * tb.cos - dz * tb.sin
        if (Math.abs(lx) > tb.w * 0.5 + 0.2) continue
        const lz = dx * tb.sin + dz * tb.cos
        if (Math.abs(lz) > tb.d * 0.5 + 0.2) continue
        floorY = topY
        break
      }
      if (floorY < 0 && this.externalBaseHeightFn) {
        const th = this.externalBaseHeightFn(n.wx, n.wz)
        if (n.aMinY <= th + 0.65 && n.aMinY >= th - 1.65) floorY = th
      }
    }
    if (floorY < 0) return false
    if (!checkCraters) return true
    if (this.groundRecords.length === 0 && !this.externalCraterHeightFn) return true
    const maxDrop = 0.42
    const checkPt = (sx: number, sz: number): boolean =>
      this.sampleGroundHeight(sx, sz, floorY) >= n.aMinY - maxDrop
    if (checkPt(n.wx, n.wz)) return true
    const sx = n.hx * 0.82
    const sz = n.hz * 0.82
    for (const dx of [-sx, sx]) {
      for (const dz of [-sz, sz]) {
        const px = n.wx + dx * n.cos + dz * n.sin
        const pz = n.wz - dx * n.sin + dz * n.cos
        if (checkPt(px, pz)) return true
      }
    }
    return false
  }

  /**
   * One-time baseline connectivity pass at sector bind time so every genuinely grounded building
   * structure is tracked and any intentionally decorative floating mesh is never falsely collapsed.
   */
  private computeInitialGroundedness() {
    const nodes: LeafNode[] = []
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (tb.isFloor || tb.leaves.length === 0) continue
      nodes.push(this.buildLeafNode(tb, 0, tb.leaves[0]))
    }
    const n = nodes.length
    if (n === 0) return
    const visited = new Uint8Array(n)
    const queue: number[] = []
    for (let i = 0; i < n; i++) {
      if (this.isLeafGrounded(nodes[i], false)) {
        visited[i] = 1
        queue.push(i)
      }
    }
    let head = 0
    while (head < queue.length) {
      const curIdx = queue[head++]
      const cur = nodes[curIdx]
      for (let j = 0; j < n; j++) {
        if (visited[j]) continue
        if (leavesTouch(cur, nodes[j])) {
          visited[j] = 1
          queue.push(j)
        }
      }
    }
    for (let i = 0; i < n; i++) {
      nodes[i].tb.initiallyGrounded = visited[i] === 1
    }
  }

  /**
   * Run structural connectivity BFS across all surviving leaves of initially-grounded structures.
   * Any disconnected upper wall, watchtower top, gantry beam, roof slab, mullion, skylight beam,
   * stacked container, or undermined fragment that lost all paths to solid ground collapses cleanly!
   */
  private evaluateStructuralCollapse(
    mode: CarveMode,
    blastCenter: Vec,
    blastRadius: number,
    recordId: number,
    seed: number,
  ): CollapsedPieceEvent[] {
    const nodes: LeafNode[] = []
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (tb.isFloor || tb.collapsed || tb.craterRemoved || !tb.initiallyGrounded || tb.leaves.length === 0) continue
      if (tb.streamDisabled || (!tb.carved && tb.collider && !tb.collider.isEnabled())) continue
      for (let li = 0; li < tb.leaves.length; li++) {
        const lf = tb.leaves[li]
        if (lf.maxX - lf.minX < 0.05 || lf.maxY - lf.minY < 0.05 || lf.maxZ - lf.minZ < 0.05) continue
        nodes.push(this.buildLeafNode(tb, li, lf))
      }
    }
    const n = nodes.length
    if (n === 0) return []

    const visited = new Uint8Array(n)
    const queue: number[] = []
    for (let i = 0; i < n; i++) {
      if (this.isLeafGrounded(nodes[i], true)) {
        visited[i] = 1
        queue.push(i)
      }
    }

    let remainingUnvisited = n - queue.length
    if (remainingUnvisited === 0) return []

    if (n <= 64) {
      let head = 0
      while (head < queue.length && remainingUnvisited > 0) {
        const curIdx = queue[head++]
        const cur = nodes[curIdx]
        for (let j = 0; j < n; j++) {
          if (visited[j]) continue
          if (leavesTouch(cur, nodes[j])) {
            visited[j] = 1
            queue.push(j)
            if (--remainingUnvisited === 0) break
          }
        }
      }
    } else {
      const INV_CELL = 0.2 // 5.0m spatial hash cells
      const PAD = 0.1
      const grid = this.collapseGrid
      const pool = this.collapseBucketPool
      const used = this.collapseUsedBuckets

      for (let i = 0; i < n; i++) {
        if (visited[i]) continue
        const nd = nodes[i]
        const minCx = Math.floor(nd.aMinX * INV_CELL)
        const maxCx = Math.floor(nd.aMaxX * INV_CELL)
        const minCz = Math.floor(nd.aMinZ * INV_CELL)
        const maxCz = Math.floor(nd.aMaxZ * INV_CELL)
        for (let cx = minCx; cx <= maxCx; cx++) {
          const xBits = (cx + 4096) << 13
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = xBits | ((cz + 4096) & 0x1fff)
            let bucket = grid.get(key)
            if (!bucket) {
              bucket = pool.length > 0 ? pool.pop()! : []
              grid.set(key, bucket)
              used.push(bucket)
            }
            bucket.push(i)
          }
        }
      }

      if (this.collapseSeenStamp.length < n) {
        this.collapseSeenStamp = new Int32Array(Math.max(n, 256))
        this.collapseStampCounter = 0
      }
      const seenStamp = this.collapseSeenStamp
      let stamp = this.collapseStampCounter

      let head = 0
      while (head < queue.length && remainingUnvisited > 0) {
        const curIdx = queue[head++]
        const cur = nodes[curIdx]
        stamp++
        if (stamp >= 0x7ffffff0) {
          seenStamp.fill(0)
          stamp = 1
        }
        const minCx = Math.floor((cur.aMinX - PAD) * INV_CELL)
        const maxCx = Math.floor((cur.aMaxX + PAD) * INV_CELL)
        const minCz = Math.floor((cur.aMinZ - PAD) * INV_CELL)
        const maxCz = Math.floor((cur.aMaxZ + PAD) * INV_CELL)
        for (let cx = minCx; cx <= maxCx && remainingUnvisited > 0; cx++) {
          const xBits = (cx + 4096) << 13
          for (let cz = minCz; cz <= maxCz && remainingUnvisited > 0; cz++) {
            const bucket = grid.get(xBits | ((cz + 4096) & 0x1fff))
            if (!bucket) continue
            for (let bi = 0; bi < bucket.length; bi++) {
              const j = bucket[bi]
              if (visited[j] || seenStamp[j] === stamp) continue
              seenStamp[j] = stamp
              if (leavesTouch(cur, nodes[j])) {
                visited[j] = 1
                queue.push(j)
                if (--remainingUnvisited === 0) break
              }
            }
          }
        }
      }
      this.collapseStampCounter = stamp

      for (let i = 0; i < used.length; i++) {
        used[i].length = 0
        pool.push(used[i])
      }
      used.length = 0
      grid.clear()
    }

    if (remainingUnvisited === 0) return []

    const collapsedByBox = new Map<TrackedBox, Set<number>>()
    for (let i = 0; i < n; i++) {
      if (visited[i]) continue
      const nd = nodes[i]
      let set = collapsedByBox.get(nd.tb)
      if (!set) {
        set = new Set<number>()
        collapsedByBox.set(nd.tb, set)
      }
      set.add(nd.leafIdx)
    }

    if (collapsedByBox.size === 0) return []

    const events: CollapsedPieceEvent[] = []
    for (const [tb, idxSet] of collapsedByBox) {
      const collapsedLeaves: LocalBox[] = []
      const survivingLeaves: LocalBox[] = []
      for (let li = 0; li < tb.leaves.length; li++) {
        if (idxSet.has(li)) collapsedLeaves.push(tb.leaves[li])
        else survivingLeaves.push(tb.leaves[li])
      }

      const mergedCollapsed = mergeLeaves(collapsedLeaves, true)
      const isWholeBox = survivingLeaves.length === 0
      if (isWholeBox) {
        tb.collapsed = true
        if (tb.attachedObjects) {
          for (const obj of tb.attachedObjects) obj.visible = false
        }
      }
      this.commitBoxLeaves(tb, survivingLeaves)

      // Record visual collapse OBBs so baked static meshes, decals, blood & shadows discard collapsed chunks cleanly!
      // Whenever 100% of a box is gone (`isWholeBox`), cover the entire original box (+ collapsePad) in ONE record
      // so zero carved-edge jag slivers, ribs, latches, or labels can ever remain hovering!
      const recordList = isWholeBox ? [this.fullLocalBox(tb)] : mergedCollapsed
      for (let k = 0; k < recordList.length; k++) {
        const lf = recordList[k]
        const hx = (lf.maxX - lf.minX) * 0.5
        const hy = (lf.maxY - lf.minY) * 0.5
        const hz = (lf.maxZ - lf.minZ) * 0.5
        if (hx < 0.03 || hy < 0.03 || hz < 0.03) continue
        const mx = (lf.minX + lf.maxX) * 0.5
        const my = (lf.minY + lf.maxY) * 0.5
        const mz = (lf.minZ + lf.maxZ) * 0.5
        const cx = tb.x + mx * tb.cos + mz * tb.sin
        const cy = tb.y + my
        const cz = tb.z - mx * tb.sin + mz * tb.cos

        if (this.collapses.length >= MAX_COLLAPSES) {
          this.collapses.shift()
        }
        const extraPad = isWholeBox ? (tb.collapsePad ?? 0) : 0
        this.collapses.push({
          cx,
          cy,
          cz,
          yaw: tb.yaw,
          hx: hx + extraPad,
          hy: hy + (extraPad > 0 ? Math.min(0.08, extraPad) : 0),
          hz: hz + extraPad,
          mode,
          isBase: !!tb.isBase,
        })

        const size = new V(hx * 2, hy * 2, hz * 2)
        const center = new V(cx, cy, cz)
        const volume = size.x * size.y * size.z
        const maxExtent = Math.max(hx, hy, hz)
        const wasVaporized =
          mode === 'nova' && center.distanceTo(blastCenter) <= blastRadius + maxExtent * 0.55
        const material: 'concrete' | 'metal' = tb.structureMaterial ?? 'concrete'
        events.push({ center, size, volume, mode, material, wasVaporized })

        if (!wasVaporized && volume >= 0.25) {
          this.spawnCollapsedPieceRubble(center, size, tb.yaw, material, seed + k * 7.3, recordId)
        }
      }
    }

    return events
  }

  /** Check whether an existing carve record already overlaps `center` within `minDist` (prevents duplicate Breacher Slug micro-carves wasting slots). */
  hasNearbyCarve(center: Vec, minDist = 0.42): boolean {
    const r2 = minDist * minDist
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i]
      if (rec.externalGround) continue
      const dx = rec.center.x - center.x
      const dy = rec.center.y - center.y
      const dz = rec.center.z - center.z
      if (dx * dx + dy * dy + dz * dz <= r2) return true
    }
    return false
  }

  /** True if at least one active, non-floor carvable structure box intersects a sphere of `radius` around `center`. */
  hasCarvableStructureNear(center: Vec, radius: number): boolean {
    const r = Math.max(0.5, radius)
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (tb.isFloor || tb.indestructible || tb.collapsed || tb.craterRemoved) continue
      if (tb.streamDisabled || (!tb.carved && tb.collider && !tb.collider.isEnabled())) continue
      const dx = center.x - tb.x
      const dy = center.y - tb.y
      const dz = center.z - tb.z
      const lx = dx * tb.cos - dz * tb.sin
      const lz = dx * tb.sin + dz * tb.cos
      const cx = Math.max(-tb.w * 0.5, Math.min(tb.w * 0.5, lx))
      const cy = Math.max(-tb.h * 0.5, Math.min(tb.h * 0.5, dy))
      const cz = Math.max(-tb.d * 0.5, Math.min(tb.d * 0.5, lz))
      const ox = lx - cx
      const oy = dy - cy
      const oz = lz - cz
      if (ox * ox + oy * oy + oz * oz <= r * r) return true
    }
    return false
  }

  /**
   * Carve a 3D blast breach ('he') or exact spherical void ('nova') into static geometry & physics!
   * Overlapping ground craters automatically merge into ONE seamless CSG-union sculpted terrain mesh,
   * and any disconnected architectural superstructures lose support and collapse cleanly!
   */
  applyCarve(
    center: Vec,
    radius: number,
    mode: CarveMode,
    opts?: CarveOptions,
  ): {
    wallsBreached: number
    groundCratered: boolean
    groundRadius: number
    floorY: number
    collapsed: CollapsedPieceEvent[]
  } {
    const safeR = Math.max(0.5, radius)
    const seed = (this.seedCounter++ * 1.6180339) % 97.3

    // Resolve target terrain floor (supports both y = 0 valley floor and elevated sandstone plateaus/hills!)
    let targetFloor: TrackedBox | null = null
    let targetFloorY = 0
    let disabledPlateauTopY = -Infinity
    for (let i = 0; i < this.boxes.length; i++) {
      const tb = this.boxes[i]
      if (!tb.isFloor || tb.indestructible) continue
      const topY = tb.y + tb.h * 0.5
      const isDisabled = tb.collapsed || (!tb.carved && !!tb.collider && !tb.collider.isEnabled())
      if (isDisabled) {
        const thick = tb.floorThickness ?? 0
        if (thick > 0.2 && center.y <= topY + 0.75 && center.y >= topY - thick) {
          const dx = center.x - tb.x
          const dz = center.z - tb.z
          const lx = dx * tb.cos - dz * tb.sin
          const lz = dx * tb.sin + dz * tb.cos
          if (Math.abs(lx) <= tb.w * 0.5 && Math.abs(lz) <= tb.d * 0.5) {
            if (topY > disabledPlateauTopY) disabledPlateauTopY = topY
          }
        }
        continue
      }
      const reachBelow = tb.carved ? Math.max(0.75, tb.floorThickness ?? 0) : 0.75
      if (topY > center.y + reachBelow) continue
      const dx = center.x - tb.x
      const dz = center.z - tb.z
      const lx = dx * tb.cos - dz * tb.sin
      const lz = dx * tb.sin + dz * tb.cos
      if (Math.abs(lx) <= tb.w * 0.5 && Math.abs(lz) <= tb.d * 0.5) {
        if (!targetFloor || topY > targetFloorY) {
          targetFloor = tb
          targetFloorY = topY
        }
      }
    }

    const inDisabledPlateauCutout =
      disabledPlateauTopY > -Infinity && (!targetFloor || targetFloorY < disabledPlateauTopY - 0.15)
    const floorY = inDisabledPlateauCutout ? disabledPlateauTopY : targetFloor ? targetFloorY : 0
    const dyFloor = Math.max(0, center.y - floorY)
    let groundRad =
      !opts?.skipGround && !inDisabledPlateauCutout && dyFloor < safeR
        ? Math.sqrt(Math.max(0, safeR * safeR - dyFloor * dyFloor)) * (mode === 'nova' ? 1.0 : 0.78)
        : 0
    let maxCraterDepth = 0

    if (!inDisabledPlateauCutout && targetFloor && (floorY > 0.15 || (targetFloor.cliffRimMargin ?? 0) > 0)) {
      const margin = targetFloor.cliffRimMargin ?? 1.35
      let distToEdge: number
      if (targetFloor.floorBounds) {
        const b = targetFloor.floorBounds
        distToEdge = Math.min(
          center.x - b.minX,
          b.maxX - center.x,
          center.z - b.minZ,
          b.maxZ - center.z,
        )
      } else {
        const dx = center.x - targetFloor.x
        const dz = center.z - targetFloor.z
        const lx = dx * targetFloor.cos - dz * targetFloor.sin
        const lz = dx * targetFloor.sin + dz * targetFloor.cos
        distToEdge = Math.min(targetFloor.w * 0.5 - Math.abs(lx), targetFloor.d * 0.5 - Math.abs(lz))
      }
      const maxAllowedR = distToEdge - margin
      if (maxAllowedR < 0.55) {
        groundRad = 0
      } else {
        groundRad = Math.min(groundRad, maxAllowedR)
      }
      const thick = targetFloor.floorThickness ?? (floorY > 0.15 ? floorY : 0)
      if (thick > 0.2) {
        maxCraterDepth = Math.max(0.45, thick - 0.65)
      }
    }

    let collidersModified = false
    let recIdx = this.records.length
    const evicted = recIdx >= MAX_CARVES ? this.records.shift() : undefined
    if (evicted) {
      recIdx = this.records.length
      this.recycleOldestCaps()
      this.pruneHeRubbleForRecordIds(evicted.id)
    }
    const extGround = opts?.externalGround && opts.externalGround.groundRadius >= 0.45 ? opts.externalGround : undefined
    const rec: CarveRecord = {
      id: this.nextRecordId++,
      center: center.clone(),
      radius: safeR,
      mode,
      heat: 1.0,
      seed,
      groundRadius: extGround ? extGround.groundRadius : groundRad,
      floorY: extGround ? extGround.floorY : floorY,
      maxCraterDepth,
      externalGround: !!extGround,
    }
    this.records.push(rec)
    this.activateCarveVisuals()

    const affectedWallBoxes: TrackedBox[] = []
    let wallsBreached = 0
    let groundCratered = false

    for (const tb of this.boxes) {
      if (tb.indestructible || tb.collapsed || tb.craterRemoved) continue
      const hitEvicted = !!evicted && tb.carved && this.recordHitsBox(evicted, tb)
      if (!hitEvicted && (tb.streamDisabled || (!tb.carved && tb.collider && !tb.collider.isEnabled()))) continue
      const hitRec = this.recordHitsBox(rec, tb)
      if (!hitEvicted && !hitRec) continue

      if (hitEvicted) {
        this.reconcileBoxLeaves(tb)
      } else {
        const nextLeaves = this.carveBoxLeavesWithRecord(tb, tb.leaves, rec)
        this.commitBoxLeaves(tb, nextLeaves)
      }
      // If carving obliterated 100% of a non-floor box's physics leaves, also visually collapse the box so
      // zero protruding ribs, latches, labels, or jagged skin slivers ever hover in mid-air!
      if (!tb.isFloor && tb.leaves.length === 0 && !tb.collapsed) {
        tb.collapsed = true
        if (tb.attachedObjects) {
          for (const obj of tb.attachedObjects) obj.visible = false
        }
        const extraPad = tb.collapsePad ?? 0
        if (this.collapses.length >= MAX_COLLAPSES) {
          this.collapses.shift()
        }
        this.collapses.push({
          cx: tb.x,
          cy: tb.y,
          cz: tb.z,
          yaw: tb.yaw,
          hx: tb.w * 0.5 + extraPad,
          hy: tb.h * 0.5 + (extraPad > 0 ? Math.min(0.08, extraPad) : 0),
          hz: tb.d * 0.5 + extraPad,
          mode,
          isBase: !!tb.isBase,
        })
      }
      if (!tb.visualOnly) collidersModified = true
      if (hitRec) {
        if (tb.isFloor) {
          groundCratered = true
        } else {
          wallsBreached++
          if (!tb.visualOnly) affectedWallBoxes.push(tb)
        }
      }
    }

    if (!groundCratered && !extGround) rec.groundRadius = 0

    // Rebuild unified CSG-merged ground crater clusters BEFORE structural collapse & rubble placement
    // so crater-undermining checks & rubble seating read the exact new crater surface!
    const internalGroundChanged =
      (groundCratered && !rec.externalGround && rec.groundRadius >= 0.45) ||
      (!!evicted && !evicted.externalGround && evicted.groundRadius >= 0.45)
    if (internalGroundChanged) {
      this.refreshGroundCache()
      this.rebuildUnifiedGroundCraters()
      collidersModified = true
    } else if (extGround) {
      this.reconformGroundRubble()
    }

    // Evaluate structural connectivity across all surviving walls/roofs/columns/beams & collapse floating remnants!
    let collapsed: CollapsedPieceEvent[] = []
    if (wallsBreached > 0 || groundCratered || !!extGround) {
      collapsed = this.evaluateStructuralCollapse(mode, center, safeR, rec.id, seed)
      if (collapsed.length > 0) collidersModified = true
    }

    // Sync carved spheres + collapsed structural OBBs to GPU DataTexture
    this.syncUniforms()

    // Prune any previously wall-mounted breach rebar whose concrete anchor was carved or collapsed,
    // AND prune any stale interior cross-section caps tied to collapsed/obliterated boxes!
    this.pruneDetachedWallRubble()
    this.pruneStaleCaps()

    if (affectedWallBoxes.length > 0) {
      const survivingCapBoxes = affectedWallBoxes.filter((b) => !b.collapsed && b.leaves.length > 0)
      if (survivingCapBoxes.length > 0) {
        if (survivingCapBoxes.length > MAX_CAP_BOXES) {
          survivingCapBoxes.sort((a, b) => b.w * b.h * b.d - a.w * a.h * a.d)
        }
        this.activateInteriorCap(recIdx, rec, survivingCapBoxes.slice(0, MAX_CAP_BOXES))
      }
    }

    if (mode === 'nova') {
      if (this.vaporizeRubbleInSphere(center, safeR + 0.35)) {
        collidersModified = true
      }
    } else {
      if (affectedWallBoxes.length > 0) {
        this.spawnHeBreachRubble(center, safeR, affectedWallBoxes, seed, rec.id, rec.floorY)
      }
      if ((groundCratered || !!extGround) && rec.groundRadius >= 0.45 && (opts?.heavyRubble || safeR >= 4.2)) {
        this.spawnHeCraterRubble(center, rec.groundRadius, seed, rec.id, !!opts?.mega, rec.floorY)
      }
    }

    if (collidersModified) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }

    return { wallsBreached, groundCratered, groundRadius: rec.groundRadius, floorY: rec.floorY, collapsed }
  }

  private commitBoxLeaves(tb: TrackedBox, nextLeaves: LocalBox[]) {
    if (!tb.carved) {
      tb.carved = true
      if (tb.collider) {
        tb.collider.setCollisionGroups(0)
        tb.collider.setSolverGroups(0)
        tb.collider.setEnabled(false)
      }
    } else {
      for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
      tb.subColliders.length = 0
    }
    tb.leaves = nextLeaves
    if (nextLeaves.length === 0 && tb.attachedObjects) {
      for (const obj of tb.attachedObjects) obj.visible = false
    }
    if (tb.visualOnly || !tb.collider) return
    if (tb.isFloor) this.pendingFloorBroadphaseSync = true
    _tmpQuat.setFromAxisAngle(_up, tb.yaw)
    for (const leaf of nextLeaves) {
      const hx = (leaf.maxX - leaf.minX) * 0.5
      const hy = (leaf.maxY - leaf.minY) * 0.5
      const hz = (leaf.maxZ - leaf.minZ) * 0.5
      if (hx < 0.03 || hy < 0.03 || hz < 0.03) continue
      const mx = (leaf.minX + leaf.maxX) * 0.5
      const my = (leaf.minY + leaf.maxY) * 0.5
      const mz = (leaf.minZ + leaf.maxZ) * 0.5
      const wx = tb.x + mx * tb.cos + mz * tb.sin
      const wy = tb.y + my
      const wz = tb.z - mx * tb.sin + mz * tb.cos
      const col = this.world.createCollider(
        R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(wx, wy, wz).setRotation(_tmpQuat),
      )
      if (tb.streamDisabled) {
        col.setCollisionGroups(0)
        col.setSolverGroups(0)
        col.setEnabled(false)
      }
      tb.subColliders.push(col)
    }
  }

  /** Drop collapsed or 0-leaf boxes from all active CavityCapSlots so no phantom brown shells hover in mid-air! */
  private pruneStaleCaps() {
    for (const c of this.caps) {
      if (!c.active) continue
      const surviving = c.boxes.filter((b) => !b.collapsed && !b.craterRemoved && b.leaves.length > 0)
      if (surviving.length === 0) {
        c.active = false
        c.recordIdx = -1
        c.boxes.length = 0
        c.mesh.visible = false
        c.capUniforms.uSelfIdx.value = -1
        c.capUniforms.uBoxCount.value = 0
      } else if (surviving.length !== c.boxes.length) {
        c.boxes = surviving
        const u = c.capUniforms
        const n = Math.min(MAX_CAP_BOXES, surviving.length)
        u.uBoxCount.value = n
        for (let i = 0; i < n; i++) {
          const b = surviving[i]
          u.uBoxPosYaw.value[i].set(b.x, b.y, b.z, b.yaw)
          u.uBoxHalf.value[i].set(b.w * 0.5, b.h * 0.5, b.d * 0.5, 1)
        }
      }
    }
  }

  private activateInteriorCap(recIdx: number, rec: CarveRecord, boxes: readonly TrackedBox[]) {
    let slot = this.caps.find((c) => !c.active)
    if (!slot) {
      slot = this.caps[0]
      for (let i = 1; i < this.caps.length; i++) {
        if (this.caps[i].recordIdx < slot.recordIdx) slot = this.caps[i]
      }
    }
    slot.active = true
    slot.recordIdx = recIdx
    const n = Math.min(MAX_CAP_BOXES, boxes.length)
    slot.boxes = boxes.slice(0, n)
    // Position & scale real mesh transform so Three.js PBR shadow reception & BackSide normals work natively!
    slot.mesh.position.copy(rec.center)
    slot.mesh.scale.setScalar(rec.radius)
    const u = slot.capUniforms
    u.uCenter.value.copy(rec.center)
    u.uRadius.value = rec.radius
    u.uMode.value = rec.mode === 'nova' ? 2 : 1
    u.uHeat.value = rec.heat
    u.uSeed.value = rec.seed
    u.uSelfIdx.value = recIdx
    u.uBoxCount.value = n
    for (let i = 0; i < n; i++) {
      const b = boxes[i]
      u.uBoxPosYaw.value[i].set(b.x, b.y, b.z, b.yaw)
      u.uBoxHalf.value[i].set(b.w * 0.5, b.h * 0.5, b.d * 0.5, 1)
    }
    slot.mesh.visible = true
  }

  private clearUnifiedCraterPatches() {
    for (const p of this.craterPatches) {
      this.root.remove(p.mesh)
      p.mesh.geometry.dispose()
      this.world.removeCollider(p.collider, true)
    }
    this.craterPatches.length = 0
  }

  /**
   * Group all ground-touching craters into connected overlapping clusters and synthesize ONE unified
   * CSG-union sculpted terrain mesh + Rapier trimesh per cluster (zero intersecting saucer edges!).
   */
  private rebuildUnifiedGroundCraters() {
    const existingByKey = new Map<string, UnifiedCraterPatch>()
    for (let i = 0; i < this.craterPatches.length; i++) {
      const p = this.craterPatches[i]
      existingByKey.set(p.key, p)
    }

    const nextPatches: UnifiedCraterPatch[] = []
    const groundIndices: number[] = []
    for (let i = 0; i < this.records.length; i++) {
      if (!this.records[i].externalGround && this.records[i].groundRadius >= 0.45) groundIndices.push(i)
    }

    if (groundIndices.length > 0) {
      // Connected-component clustering so overlapping/nearby craters share one seamless CSG terrain patch
      const visited = new Uint8Array(groundIndices.length)
      const clusterIds: number[] = []
      for (let s = 0; s < groundIndices.length; s++) {
        if (visited[s]) continue
        const cluster: number[] = []
        const stack = [s]
        visited[s] = 1
        while (stack.length > 0) {
          const curPos = stack.pop()!
          const curIdx = groundIndices[curPos]
          cluster.push(curIdx)
          const a = this.records[curIdx]
          for (let j = 0; j < groundIndices.length; j++) {
            if (visited[j]) continue
            const b = this.records[groundIndices[j]]
            if (Math.abs(a.floorY - b.floorY) > 0.15) continue
            const d = Math.hypot(a.center.x - b.center.x, a.center.z - b.center.z)
            if (d <= a.groundRadius + b.groundRadius + 1.2) {
              visited[j] = 1
              stack.push(j)
            }
          }
        }

        clusterIds.length = 0
        for (let i = 0; i < cluster.length; i++) {
          clusterIds.push(this.records[cluster[i]].id)
        }
        clusterIds.sort((a, b) => a - b)
        const key = clusterIds.join(',')

        const reused = existingByKey.get(key)
        if (reused) {
          existingByKey.delete(key)
          nextPatches.push(reused)
          continue
        }

        const built = buildUnifiedClusterGeometry(this.records, cluster)
        if (!built) continue
        const mesh = new T.Mesh(built.geo, this.unifiedCraterMat)
        // Analytic desert-rim shadow handles rim self-occlusion without skirt artifacts; buildings still cast real shadows in!
        mesh.castShadow = false
        mesh.receiveShadow = true
        this.root.add(mesh)
        const collider = this.world.createCollider(R.ColliderDesc.trimesh(built.vertices, built.indices))
        this.pendingFloorBroadphaseSync = true
        nextPatches.push({ mesh, collider, key })
      }
    }

    for (const stale of existingByKey.values()) {
      this.root.remove(stale.mesh)
      stale.mesh.geometry.dispose()
      this.world.removeCollider(stale.collider, true)
    }

    this.craterPatches = nextPatches
    this.reconformGroundRubble()
  }

  private removeRubbleNode(node: T.Object3D) {
    node.traverse((o) => {
      const meta = o.userData.groundConform as GroundConformMeta | undefined
      if (meta?.collider) {
        this.world.removeCollider(meta.collider, true)
        const idx = this.rubbleColliders.indexOf(meta.collider)
        if (idx >= 0) this.rubbleColliders.splice(idx, 1)
        meta.collider = undefined
      }
      if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared) o.geometry.dispose()
    })
    node.parent?.remove(node)
  }

  private clearCollapseRubble() {
    for (let i = this.heRubbleGroup.children.length - 1; i >= 0; i--) {
      const ch = this.heRubbleGroup.children[i]
      if (ch.userData.collapseRubble) {
        this.removeRubbleNode(ch)
      }
    }
    for (const c of this.rubbleColliders) this.world.removeCollider(c, true)
    this.rubbleColliders.length = 0
  }

  private makeRubbleBox(
    parent: T.Object3D,
    mat: T.Material,
    w: number,
    h: number,
    d: number,
    castShadow = false,
  ): T.Mesh {
    const m = new T.Mesh(this.rubbleBoxGeo, mat)
    m.scale.set(w, h, d)
    m.castShadow = castShadow
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  private makeRubbleRod(parent: T.Object3D, mat: T.Material, radius: number, length: number): T.Mesh {
    const m = new T.Mesh(this.rubbleRodGeo, mat)
    m.scale.set(radius, length, radius)
    m.castShadow = false
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  private seatOnGround(
    obj: T.Object3D,
    x: number,
    z: number,
    sink: number,
    baseRot: T.Euler,
    collider?: R.Collider,
    halfExtents?: Vec,
    baseY = 0,
  ) {
    const s = this.sampleGroundSurface(x, z, baseY)
    let seatY = s.y
    const footR = halfExtents
      ? Math.max(halfExtents.x, halfExtents.z) * 0.72
      : Math.max(obj.scale.x, obj.scale.z) * 0.36
    if (footR >= 0.4) {
      // Sample 4 surrounding footprint points on curved crater slopes so wide slabs embed solidly with zero hovering corners!
      const yA = this.sampleGroundHeight(x + footR, z, baseY)
      const yB = this.sampleGroundHeight(x - footR, z, baseY)
      const yC = this.sampleGroundHeight(x, z + footR, baseY)
      const yD = this.sampleGroundHeight(x, z - footR, baseY)
      const minCorner = Math.min(yA, yB, yC, yD)
      seatY = halfExtents
        ? Math.min(seatY, minCorner)
        : Math.min(seatY, (yA + yB + yC + yD) * 0.125 + minCorner * 0.5)
    }
    obj.position.set(x, seatY - sink, z)
    _surfNorm.set(s.nx, s.ny, s.nz).normalize()
    _slopeQuat.setFromUnitVectors(_up, _surfNorm)
    _rotQuat.setFromEuler(baseRot)
    obj.quaternion.copy(_slopeQuat).multiply(_rotQuat)
    const meta: GroundConformMeta = { x, z, sink, baseRot: baseRot.clone(), collider, halfExtents, baseY }
    obj.userData.groundConform = meta
    if (collider) {
      collider.setTranslation({ x: obj.position.x, y: obj.position.y, z: obj.position.z })
      collider.setRotation({
        x: obj.quaternion.x,
        y: obj.quaternion.y,
        z: obj.quaternion.z,
        w: obj.quaternion.w,
      })
    }
  }

  private isInsideEpicenterClear(x: number, z: number): boolean {
    if (!this.epicenterClearPos || this.epicenterClearRadius <= 0) return false
    const dx = x - this.epicenterClearPos.x
    const dz = z - this.epicenterClearPos.z
    return dx * dx + dz * dz < this.epicenterClearRadius * this.epicenterClearRadius
  }

  /** Re-project all ground-seated rubble chunks & collapsed slabs onto the current merged crater surface! */
  private reconformGroundRubble() {
    for (let i = this.heRubbleGroup.children.length - 1; i >= 0; i--) {
      const cluster = this.heRubbleGroup.children[i]
      for (let j = cluster.children.length - 1; j >= 0; j--) {
        const piece = cluster.children[j]
        const meta = piece.userData.groundConform as GroundConformMeta | undefined
        if (!meta) continue
        if (this.isInsideEpicenterClear(meta.x, meta.z)) {
          this.removeRubbleNode(piece)
          continue
        }
        this.seatOnGround(
          piece,
          meta.x,
          meta.z,
          meta.sink,
          meta.baseRot,
          meta.collider,
          meta.halfExtents,
          meta.baseY,
        )
      }
      if (cluster.children.length === 0) {
        this.heRubbleGroup.remove(cluster)
      }
    }
  }

  /** Erase any HE rubble chunks, rebar, or collapsed slabs caught inside a Nova vaporization sphere! */
  private vaporizeRubbleInSphere(center: Vec, radius: number): boolean {
    let removedCollider = false
    const rSq = radius * radius
    for (let i = this.heRubbleGroup.children.length - 1; i >= 0; i--) {
      const cluster = this.heRubbleGroup.children[i]
      for (let j = cluster.children.length - 1; j >= 0; j--) {
        const piece = cluster.children[j]
        const dx = piece.position.x - center.x
        const dy = piece.position.y - center.y
        const dz = piece.position.z - center.z
        if (dx * dx + dy * dy + dz * dz <= rSq) {
          const meta = piece.userData.groundConform as GroundConformMeta | undefined
          if (meta?.collider) removedCollider = true
          this.removeRubbleNode(piece)
        }
      }
      if (cluster.children.length === 0) {
        this.heRubbleGroup.remove(cluster)
      }
    }
    return removedCollider
  }

  private enforceRubbleBudget() {
    while (this.heRubbleGroup.children.length >= 64) {
      // Evict oldest non-collapse rubble cluster first so major base collapse slabs persist
      const victim =
        this.heRubbleGroup.children.find((ch) => !ch.userData.collapseRubble) ??
        this.heRubbleGroup.children[0]
      if (!victim) break
      this.removeRubbleNode(victim)
    }
  }

  /** Remove any wall-mounted breach rebar whose concrete wall anchor was subsequently carved or collapsed! */
  private pruneDetachedWallRubble() {
    for (let i = this.heRubbleGroup.children.length - 1; i >= 0; i--) {
      const cluster = this.heRubbleGroup.children[i]
      if (!cluster.userData.hasWallAnchors) continue
      for (let j = cluster.children.length - 1; j >= 0; j--) {
        const piece = cluster.children[j]
        const anchor = piece.userData.wallAnchor as Vec | undefined
        if (!anchor) continue
        if (!this.hasSolidSupportAt(anchor.x, anchor.y, anchor.z, 0.06, false)) {
          this.removeRubbleNode(piece)
        }
      }
      if (cluster.children.length === 0) {
        this.heRubbleGroup.remove(cluster)
      }
    }
  }

  /** Spawn grounded concrete/steel rubble pile directly beneath a structurally collapsed roof, wall, beam or tower! */
  private spawnCollapsedPieceRubble(
    center: Vec,
    size: Vec,
    yaw: number,
    material: 'concrete' | 'metal',
    seed: number,
    recordId: number,
  ) {
    this.enforceRubbleBudget()
    const r = random(Math.floor(Math.abs(seed) * 1013) + 521)
    const cluster = group(this.heRubbleGroup)
    cluster.userData.recordId = recordId

    const spread = Math.max(0.65, Math.min(3.4, Math.max(size.x, size.z) * 0.45))
    const slabCount = Math.max(2, Math.min(6, Math.round(Math.cbrt(size.x * size.y * size.z) * 1.4)))
    for (let i = 0; i < slabCount; i++) {
      const a = (i / slabCount) * Math.PI * 2 + (r() - 0.5) * 0.6
      const dist = r() * spread
      const rx = center.x + Math.cos(a) * dist
      const rz = center.z + Math.sin(a) * dist
      if (this.isInsideEpicenterClear(rx, rz)) continue
      const sw = 0.42 + r() * Math.min(1.45, Math.max(0.5, size.x * 0.45))
      const sh = 0.16 + r() * 0.22
      const sd = 0.36 + r() * Math.min(1.25, Math.max(0.45, size.z * 0.45))
      const mat =
        material === 'metal'
          ? i % 2 === 0
            ? this.steelBeamMat
            : this.scorchedMat
          : i % 3 === 0
            ? this.scorchedMat
            : i % 2 === 0
              ? this.rubbleMat
              : this.slabMat
      const piece = this.makeRubbleBox(cluster, mat, sw, sh, sd, false)
      const pieceBaseY = this.resolveTerrainFloorY(rx, rz, center.y)
      this.seatOnGround(
        piece,
        rx,
        rz,
        sh * 0.32,
        new T.Euler((r() - 0.5) * 0.35, yaw + (r() - 0.5) * 1.4, (r() - 0.5) * 0.35),
        undefined,
        undefined,
        pieceBaseY,
      )
    }
    if (material === 'metal' || size.x * size.y * size.z > 4.0) {
      const beamLen = Math.min(2.6, Math.max(0.9, Math.max(size.x, size.z) * 0.5))
      const bx = center.x + (r() - 0.5) * spread
      const bz = center.z + (r() - 0.5) * spread
      if (!this.isInsideEpicenterClear(bx, bz)) {
        const beam = this.makeRubbleBox(cluster, this.steelBeamMat, beamLen, 0.14, 0.16, false)
        const beamBaseY = this.resolveTerrainFloorY(bx, bz, center.y)
        this.seatOnGround(
          beam,
          bx,
          bz,
          0.04,
          new T.Euler((r() - 0.5) * 0.35, yaw + r() * 2.4, (r() - 0.5) * 0.35),
          undefined,
          undefined,
          beamBaseY,
        )
      }
    }
    if (cluster.children.length === 0) this.heRubbleGroup.remove(cluster)
  }

  /** Spawn gnarled concrete chunks & bent twisted steel rebar anchored ONLY into real surviving HE-blasted concrete rims! */
  private spawnHeBreachRubble(
    center: Vec,
    radius: number,
    boxes: readonly TrackedBox[],
    seed: number,
    recordId: number,
    baseY = 0,
  ) {
    this.enforceRubbleBudget()
    const r = random(Math.floor(seed * 997) + 131)
    if (boxes.length === 0) return

    const allBaseWalls = boxes.every((b) => b.isBase && !b.isFloor)
    const wallCluster = group(this.heRubbleGroup)
    wallCluster.userData.recordId = recordId
    wallCluster.userData.onBaseWall = allBaseWalls
    wallCluster.userData.hasWallAnchors = true

    const groundCluster = group(this.heRubbleGroup)
    groundCluster.userData.recordId = recordId

    const rodCount = Math.min(8, Math.max(4, Math.round(radius * 1.1)))
    for (let i = 0; i < rodCount; i++) {
      const theta = (i / rodCount) * Math.PI * 2 + (r() - 0.5) * 0.45
      const phi = (r() - 0.35) * 1.15
      const dirX = Math.cos(theta) * Math.cos(phi)
      const dirY = Math.sin(phi)
      const dirZ = Math.sin(theta) * Math.cos(phi)
      // Probe slightly outside the carved breach rim to verify real surviving solid concrete anchor!
      const rimR = radius * (0.94 + r() * 0.14)
      const px = center.x + dirX * rimR
      const py = Math.max(0.24, center.y + dirY * rimR * 0.85)
      const pz = center.z + dirZ * rimR
      const ax = px + dirX * 0.16
      const ay = py + dirY * 0.12
      const az = pz + dirZ * 0.16
      if (!this.isPointCarved(ax, ay, az, 0) && this.hasSolidSupportAt(ax, ay, az, 0.06, false)) {
        const rod = this.makeRubbleRod(wallCluster, this.rebarMat, 0.018, 0.48 + r() * 0.38)
        rod.position.set(px, py, pz)
        rod.rotation.set((r() - 0.5) * 1.3, r() * 3.1, (r() - 0.5) * 1.3)
        rod.userData.wallAnchor = new V(ax, ay, az)
      }
      const rx = center.x + Math.cos(theta) * (radius * (0.45 + r() * 0.65))
      const rz = center.z + Math.sin(theta) * (radius * (0.45 + r() * 0.65))
      if (!this.isInsideEpicenterClear(rx, rz)) {
        const cw = 0.28 + r() * 0.42
        const ch = 0.16 + r() * 0.24
        const cd = 0.24 + r() * 0.36
        const chunk = this.makeRubbleBox(
          groundCluster,
          i % 3 === 0 ? this.scorchedMat : i % 2 === 0 ? this.rubbleMat : this.slabMat,
          cw,
          ch,
          cd,
          false,
        )
        const chunkBaseY = this.resolveTerrainFloorY(rx, rz, Math.max(baseY, center.y))
        this.seatOnGround(
          chunk,
          rx,
          rz,
          ch * 0.22,
          new T.Euler((r() - 0.5) * 0.55, r() * 3.14, (r() - 0.5) * 0.55),
          undefined,
          undefined,
          chunkBaseY,
        )
      }
    }
    if (wallCluster.children.length === 0) this.heRubbleGroup.remove(wallCluster)
    if (groundCluster.children.length === 0) this.heRubbleGroup.remove(groundCluster)
  }

  /**
   * Spawn crater-conforming heavy HE/JDAM blast rubble (fractured concrete slabs, charred masonry boulders,
   * twisted steel girder scraps & protruding bent rebar) seated flush along the exact jagged crater rim & slopes!
   */
  private spawnHeCraterRubble(
    center: Vec,
    groundRadius: number,
    seed: number,
    recordId: number,
    mega: boolean,
    baseY = 0,
  ) {
    this.enforceRubbleBudget()
    const r = random(Math.floor(seed * 1301) + (mega ? 733 : 277))
    const cluster = group(this.heRubbleGroup)
    cluster.userData.recordId = recordId

    // 1. Fractured angled concrete/asphalt slabs along the blasted crater lip & upper bench
    const slabCount = mega ? 6 : 3
    for (let i = 0; i < slabCount; i++) {
      const a = (i / slabCount) * Math.PI * 2 + (r() - 0.5) * 0.48
      const dist = groundRadius * (0.72 + r() * 0.34)
      const sx = center.x + Math.cos(a) * dist
      const sz = center.z + Math.sin(a) * dist
      if (this.isInsideEpicenterClear(sx, sz)) continue
      if (!this.externalCraterSurfaceFn && baseY > 0.15 && Math.abs(this.resolveTerrainFloorY(sx, sz, baseY) - baseY) > 0.35) continue
      const sw = (mega ? 1.45 : 0.95) + r() * (mega ? 1.35 : 0.85)
      const sh = 0.22 + r() * 0.16
      const sd = (mega ? 1.15 : 0.78) + r() * (mega ? 1.05 : 0.72)
      const slab = this.makeRubbleBox(
        cluster,
        i % 3 === 0 ? this.rubbleMat : i % 2 === 0 ? this.slabMat : this.scorchedMat,
        sw,
        sh,
        sd,
        mega,
      )
      this.seatOnGround(
        slab,
        sx,
        sz,
        sh * 0.45 + 0.06,
        new T.Euler((r() - 0.5) * 0.18, a + (r() - 0.5) * 0.6, (r() - 0.5) * 0.18),
        undefined,
        undefined,
        baseY,
      )
    }

    // 2. Scattered masonry rubble chunks & blast-ejecta rocks around the rim & inner slope
    const boulderCount = mega ? 14 : 8
    for (let i = 0; i < boulderCount; i++) {
      const a = (i / boulderCount) * Math.PI * 2 + (r() - 0.5) * 0.36
      const dist = groundRadius * (0.58 + r() * 0.56)
      const bx = center.x + Math.cos(a) * dist
      const bz = center.z + Math.sin(a) * dist
      if (this.isInsideEpicenterClear(bx, bz)) continue
      if (!this.externalCraterSurfaceFn && baseY > 0.15 && Math.abs(this.resolveTerrainFloorY(bx, bz, baseY) - baseY) > 0.35) continue
      const bw = 0.32 + r() * (mega ? 0.64 : 0.45)
      const bh = 0.2 + r() * (mega ? 0.38 : 0.28)
      const bd = 0.28 + r() * (mega ? 0.58 : 0.4)
      const mat = i % 3 === 0 ? this.scorchedMat : i % 2 === 0 ? this.rubbleMat : this.slabMat
      const chunk = this.makeRubbleBox(cluster, mat, bw, bh, bd, false)
      this.seatOnGround(
        chunk,
        bx,
        bz,
        bh * 0.28,
        new T.Euler((r() - 0.5) * 0.65, r() * 3.14, (r() - 0.5) * 0.65),
        undefined,
        undefined,
        baseY,
      )
    }

    // 3. Twisted structural steel girder fragments & bent rebar jutting from the rim rubble
    const beamCount = mega ? 3 : 2
    for (let i = 0; i < beamCount; i++) {
      const a = (i / beamCount) * Math.PI * 2 + r() * 1.4
      const dist = groundRadius * (0.76 + r() * 0.28)
      const gx = center.x + Math.cos(a) * dist
      const gz = center.z + Math.sin(a) * dist
      if (this.isInsideEpicenterClear(gx, gz)) continue
      if (!this.externalCraterSurfaceFn && baseY > 0.15 && Math.abs(this.resolveTerrainFloorY(gx, gz, baseY) - baseY) > 0.35) continue
      const len = (mega ? 2.1 : 1.45) + r() * 1.25
      const beam = this.makeRubbleBox(cluster, this.steelBeamMat, len, 0.16, 0.18, false)
      this.seatOnGround(
        beam,
        gx,
        gz,
        0.04,
        new T.Euler((r() - 0.5) * 0.4, a + 0.6 + (r() - 0.5) * 0.8, (r() - 0.5) * 0.35),
        undefined,
        undefined,
        baseY,
      )
      const rod = this.makeRubbleRod(cluster, this.rebarMat, 0.02, 0.7 + r() * 0.55)
      this.seatOnGround(
        rod,
        gx + (r() - 0.5) * 0.5,
        gz + (r() - 0.5) * 0.5,
        -0.18,
        new T.Euler((r() - 0.5) * 1.1, r() * 3.14, (r() - 0.5) * 1.1),
        undefined,
        undefined,
        baseY,
      )
    }

    if (cluster.children.length === 0) this.heRubbleGroup.remove(cluster)
  }

  /**
   * Populate the bombed-out Ironspire compound with major collapsed concrete roof/wall slabs (solid cover!),
   * snapped steel girders, and rebar tufts seated flush onto the real CSG-merged HE craters while keeping
   * the central bunker-buster crater pit (`r < 3.2m`) cleanly walkable!
   */
  spawnBaseCollapseRubble(center: Vec, impactPoints: readonly Vec[], append = false) {
    if (!append) this.clearCollapseRubble()
    this.epicenterClearPos = center.clone()
    this.epicenterClearRadius = 3.2
    this.reconformGroundRubble()
    const baseY = this.resolveTerrainFloorY(center.x, center.z, center.y)

    const r = random(7187 + impactPoints.length * 97)
    const cluster = group(this.heRubbleGroup)
    cluster.userData.collapseRubble = true

    // 7 major collapsed concrete roof & wall slabs resting heavily embedded across crater rims & inter-crater ridges
    const slabSpecs: readonly [number, number, number, number, number, number][] = [
      // [dx, dz, w, h, d, yaw]
      [-6.8, -3.8, 3.6, 0.58, 2.8, 0.32], // Collapsed Vault roof slab tilted into SW slope
      [7.4, 2.8, 3.5, 0.56, 2.6, -0.44], // Collapsed East Wing roof slab
      [-2.4, -10.8, 4.1, 0.64, 2.9, 0.14], // Collapsed Command Tower deck slab (north lip)
      [5.8, -11.4, 3.8, 0.58, 2.7, -0.36], // Collapsed NE Command Suite wall slab
      [-11.8, 0.6, 3.4, 0.54, 2.5, 0.52], // Shattered Vault facade slab
      [11.2, -4.6, 3.3, 0.52, 2.4, -0.28], // Shattered East Power Wing slab
      [-0.8, 7.6, 3.4, 0.52, 2.3, 0.18], // Collapsed Main Gate / Atrium overhang slab
    ]

    for (let i = 0; i < slabSpecs.length; i++) {
      const [dx, dz, sw, sh, sd, yaw] = slabSpecs[i]
      const sx = center.x + dx
      const sz = center.z + dz
      if (this.isInsideEpicenterClear(sx, sz)) continue
      if (!this.externalCraterSurfaceFn && baseY > 0.15 && Math.abs(this.resolveTerrainFloorY(sx, sz, baseY) - baseY) > 0.35) continue
      const mat = i % 3 === 0 ? this.rubbleMat : i % 2 === 0 ? this.slabMat : this.scorchedMat
      const slab = this.makeRubbleBox(cluster, mat, sw, sh, sd, true)
      const col = this.world.createCollider(R.ColliderDesc.cuboid(sw * 0.5, sh * 0.5, sd * 0.5))
      this.rubbleColliders.push(col)
      const rot = new T.Euler((r() - 0.5) * 0.14, yaw, (r() - 0.5) * 0.14)
      this.seatOnGround(slab, sx, sz, sh * 0.48 + 0.08, rot, col, new V(sw * 0.5, sh * 0.5, sd * 0.5), baseY)

      // Exposed twisted rebar rods & steel beam protruding from each collapsed structural slab
      for (let k = 0; k < 3; k++) {
        const ra = yaw + (k - 1) * 0.75 + (r() - 0.5) * 0.4
        const rx = sx + Math.cos(ra) * (sw * 0.44)
        const rz = sz + Math.sin(ra) * (sd * 0.44)
        if (this.isInsideEpicenterClear(rx, rz)) continue
        const rod = this.makeRubbleRod(cluster, this.rebarMat, 0.024, 0.95 + r() * 0.65)
        this.seatOnGround(rod, rx, rz, -0.22, new T.Euler((r() - 0.5) * 1.0, ra, (r() - 0.5) * 1.0), undefined, undefined, baseY)
      }
    }

    // Twisted structural steel roof girders tumbled around the bombed-out courtyard & crater flanks
    const girderAngles = [0.25, 1.35, 2.45, 3.65, 4.8, 5.75]
    for (let i = 0; i < girderAngles.length; i++) {
      const a = girderAngles[i] + (r() - 0.5) * 0.22
      const dist = 6.2 + r() * 6.8
      const gx = center.x + Math.cos(a) * dist
      const gz = center.z + Math.sin(a) * dist
      if (this.isInsideEpicenterClear(gx, gz)) continue
      if (!this.externalCraterSurfaceFn && baseY > 0.15 && Math.abs(this.resolveTerrainFloorY(gx, gz, baseY) - baseY) > 0.35) continue
      const gl = 3.4 + r() * 2.2
      const girder = this.makeRubbleBox(cluster, this.steelBeamMat, gl, 0.22, 0.24, true)
      this.seatOnGround(
        girder,
        gx,
        gz,
        0.04,
        new T.Euler((r() - 0.5) * 0.32, a + 0.9, (r() - 0.5) * 0.32),
        undefined,
        undefined,
        baseY,
      )
    }

    // Extra crater-lip charred masonry piles scattered across the actual bomb impact perimeters
    for (let p = 0; p < impactPoints.length; p++) {
      const ip = impactPoints[p]
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + r() * 0.6
        const dist = 3.6 + r() * 3.4
        const rx = ip.x + Math.cos(a) * dist
        const rz = ip.z + Math.sin(a) * dist
        if (this.isInsideEpicenterClear(rx, rz)) continue
        if (!this.externalCraterSurfaceFn && baseY > 0.15 && Math.abs(this.resolveTerrainFloorY(rx, rz, baseY) - baseY) > 0.35) continue
        const bw = 0.45 + r() * 0.72
        const bh = 0.24 + r() * 0.38
        const bd = 0.38 + r() * 0.62
        const chunk = this.makeRubbleBox(
          cluster,
          k % 3 === 0 ? this.scorchedMat : k % 2 === 0 ? this.rubbleMat : this.slabMat,
          bw,
          bh,
          bd,
          false,
        )
        this.seatOnGround(
          chunk,
          rx,
          rz,
          bh * 0.28,
          new T.Euler((r() - 0.5) * 0.55, r() * 3.14, (r() - 0.5) * 0.55),
          undefined,
          undefined,
          baseY,
        )
      }
    }

    this.world.propagateModifiedBodyPositionsToColliders()
  }

  private pruneHeRubbleForRecordIds(ids: Set<number> | number) {
    const children = this.heRubbleGroup.children
    for (let i = children.length - 1; i >= 0; i--) {
      const ch = children[i]
      const recId = ch.userData.recordId as number | undefined
      if (recId === undefined) continue
      const match = typeof ids === 'number' ? recId === ids : ids.has(recId)
      if (!match) continue
      this.removeRubbleNode(ch)
    }
  }

  private recycleOldestCaps() {
    for (const c of this.caps) {
      if (!c.active) continue
      c.recordIdx--
      if (c.recordIdx < 0) {
        c.active = false
        c.recordIdx = -1
        c.boxes.length = 0
        c.mesh.visible = false
        c.capUniforms.uSelfIdx.value = -1
        c.capUniforms.uBoxCount.value = 0
      } else {
        c.capUniforms.uSelfIdx.value = c.recordIdx
      }
    }
  }

  private syncUniforms() {
    const count = Math.min(MAX_CARVES, this.records.length)
    const cCount = Math.min(MAX_COLLAPSES, this.collapses.length)
    this.uniforms.uCarveCount.value = count
    this.uniforms.uCollapseCount.value = cCount
    const buf = this.uniforms.dataBuf
    const row1 = DATA_TEX_W * 4
    const row2 = DATA_TEX_W * 8
    const row3 = DATA_TEX_W * 12
    const row4 = DATA_TEX_W * 16

    for (let i = 0; i < count; i++) {
      const r = this.records[i]
      const o0 = i * 4
      buf[o0] = r.center.x
      buf[o0 + 1] = r.center.y
      buf[o0 + 2] = r.center.z
      buf[o0 + 3] = r.radius
      const o1 = row1 + o0
      buf[o1] = r.mode === 'nova' ? 2 : 1
      buf[o1 + 1] = r.heat
      buf[o1 + 2] = r.seed
      buf[o1 + 3] = r.groundRadius
      const o4 = row4 + o0
      buf[o4] = r.floorY
      buf[o4 + 1] = r.maxCraterDepth
      buf[o4 + 2] = 0
      buf[o4 + 3] = 0
    }
    for (let i = count; i < MAX_CARVES; i++) {
      const o0 = i * 4
      buf[o0] = 0
      buf[o0 + 1] = -9999
      buf[o0 + 2] = 0
      buf[o0 + 3] = 0
      const o1 = row1 + o0
      buf[o1] = 0
      buf[o1 + 1] = 0
      buf[o1 + 2] = 0
      buf[o1 + 3] = 0
      const o4 = row4 + o0
      buf[o4] = 0
      buf[o4 + 1] = 0
      buf[o4 + 2] = 0
      buf[o4 + 3] = 0
    }

    for (let i = 0; i < cCount; i++) {
      const c = this.collapses[i]
      const o2 = row2 + i * 4
      buf[o2] = c.cx
      buf[o2 + 1] = c.cy
      buf[o2 + 2] = c.cz
      buf[o2 + 3] = c.yaw
      const o3 = row3 + i * 4
      buf[o3] = c.hx
      buf[o3 + 1] = c.hy
      buf[o3 + 2] = c.hz
      buf[o3 + 3] = c.mode === 'nova' ? 2 : 1
    }
    for (let i = cCount; i < MAX_COLLAPSES; i++) {
      const o2 = row2 + i * 4
      buf[o2] = 0
      buf[o2 + 1] = -9999
      buf[o2 + 2] = 0
      buf[o2 + 3] = 0
      const o3 = row3 + i * 4
      buf[o3] = 0
      buf[o3 + 1] = 0
      buf[o3 + 2] = 0
      buf[o3 + 3] = 0
    }

    this.uniforms.uDestructTex.value.needsUpdate = true
  }

  /** Cool glowing molten obsidian rims & HE breach embers smoothly down to dark volcanic obsidian glass. */
  update(worldDt: number) {
    if (!this.records.length || worldDt <= 0) return
    let dirty = false
    const buf = this.uniforms.dataBuf
    const row1 = DATA_TEX_W * 4
    for (let i = 0; i < this.records.length; i++) {
      const r = this.records[i]
      if (r.heat > 0) {
        const rate = r.mode === 'nova' ? 0.38 : r.radius >= 6.0 ? 0.12 : 0.32
        r.heat = Math.max(0, r.heat - worldDt * rate)
        buf[row1 + i * 4 + 1] = r.heat
        dirty = true
      }
    }
    if (dirty) {
      this.uniforms.uDestructTex.value.needsUpdate = true
      for (const c of this.caps) {
        if (c.active && c.recordIdx >= 0 && c.recordIdx < this.records.length) {
          c.capUniforms.uHeat.value = this.records[c.recordIdx].heat
        }
      }
    }
  }

  /** Restore all carved walls, collapsed structures, ground colliders, caps, unified crater patches & rubble back to pristine state. */
  reset() {
    let dirty = false
    this.pendingFloorBroadphaseSync = false
    this.epicenterClearPos = null
    this.epicenterClearRadius = 0
    for (const tb of this.boxes) {
      tb.craterRemoved = false
      tb.streamDisabled = false
      if (tb.carved || tb.collapsed) {
        for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
        tb.subColliders.length = 0
        tb.carved = false
        tb.collapsed = false
        tb.leaves = [this.fullLocalBox(tb)]
      } else if (tb.leaves.length !== 1) {
        tb.leaves = [this.fullLocalBox(tb)]
      }
      if (tb.collider && !tb.collider.isEnabled()) {
        tb.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
        tb.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
        tb.collider.setEnabled(true)
        dirty = true
      }
      if (tb.attachedObjects) {
        for (const obj of tb.attachedObjects) obj.visible = true
      }
    }
    this.records.length = 0
    this.refreshGroundCache()
    this.collapses.length = 0
    this.syncUniforms()
    this.deactivateCarveVisuals()
    for (const c of this.caps) {
      c.active = false
      c.recordIdx = -1
      c.boxes.length = 0
      c.mesh.visible = false
      c.capUniforms.uSelfIdx.value = -1
      c.capUniforms.uBoxCount.value = 0
    }
    if (this.craterPatches.length > 0) {
      this.clearUnifiedCraterPatches()
      dirty = true
    }
    if (this.rubbleColliders.length > 0) dirty = true
    for (const ch of [...this.heRubbleGroup.children]) {
      this.removeRubbleNode(ch)
    }
    for (const c of this.rubbleColliders) this.world.removeCollider(c, true)
    this.rubbleColliders.length = 0
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Release destruction-owned sub-colliders, crater patches, rubble & cloned materials BEFORE sector dispose. */
  clearBeforeSectorDispose() {
    let dirty = false
    this.pendingFloorBroadphaseSync = false
    this.externalBaseHeightFn = null
    this.externalCraterHeightFn = null
    this.externalCraterSurfaceFn = null
    this.epicenterClearPos = null
    this.epicenterClearRadius = 0
    for (const tb of this.boxes) {
      if (tb.subColliders.length > 0) {
        for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
        tb.subColliders.length = 0
        dirty = true
      }
    }
    this.boxes.length = 0
    this.records.length = 0
    this.refreshGroundCache()
    this.collapses.length = 0
    this.syncUniforms()
    this.deactivateCarveVisuals()
    for (const c of this.caps) {
      c.active = false
      c.recordIdx = -1
      c.boxes.length = 0
      c.mesh.visible = false
      c.capUniforms.uSelfIdx.value = -1
      c.capUniforms.uBoxCount.value = 0
    }
    if (this.craterPatches.length > 0) {
      this.clearUnifiedCraterPatches()
      dirty = true
    }
    if (this.rubbleColliders.length > 0) dirty = true
    for (const ch of [...this.heRubbleGroup.children]) {
      this.removeRubbleNode(ch)
    }
    for (const c of this.rubbleColliders) this.world.removeCollider(c, true)
    this.rubbleColliders.length = 0
    this.sectorBindings.length = 0
    this.destructibleBindings.length = 0
    this.sectorClonedBySrc.clear()
    this.sectorFloorClonedBySrc.clear()
    this.destructibleClonedBySrc.clear()
    for (const m of this.ownedMaterials) m.dispose()
    this.ownedMaterials.length = 0
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  dispose() {
    this.clearBeforeSectorDispose()
    this.collapseGrid.clear()
    this.collapseBucketPool.length = 0
    this.collapseUsedBuckets.length = 0
    this.worldBindings.length = 0
    this.worldClonedBySrc.clear()
    this.worldFloorClonedBySrc.clear()
    for (const m of this.ownedWorldMaterials) m.dispose()
    this.ownedWorldMaterials.length = 0
    for (const c of this.caps) {
      this.root.remove(c.mesh)
      c.mat.dispose()
    }
    this.caps.length = 0
    this.unifiedCraterMat.dispose()
    this.carveDepthMat.dispose()
    this.carveDepthDoubleMat.dispose()
    this.carveDepthMapMat.dispose()
    this.carveDepthDoubleMapMat.dispose()
    this.carveDepthNovaMat.dispose()
    this.depthDummyTex.dispose()
    this.uniforms.uDestructTex.value.dispose()
    this.capSphereGeo.dispose()
    this.rubbleBoxGeo.dispose()
    this.rubbleRodGeo.dispose()
    this.rubbleMat.map?.dispose()
    this.rubbleMat.normalMap?.dispose()
    this.rubbleMat.roughnessMap?.dispose()
    this.rubbleMat.dispose()
    this.slabMat.map?.dispose()
    this.slabMat.normalMap?.dispose()
    this.slabMat.roughnessMap?.dispose()
    this.slabMat.dispose()
    this.scene.remove(this.root)
  }
}
