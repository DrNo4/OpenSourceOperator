import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, cylinder, box, group, metal, polymer, random, surface, type Vec } from './art'

export type CarveMode = 'he' | 'nova'

export type CarvableBoxSpec = {
  collider: R.Collider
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
  leaves: LocalBox[]
  subColliders: R.Collider[]
}

export type CarveRecord = {
  center: Vec
  radius: number
  mode: CarveMode
  heat: number
  seed: number
  groundRadius: number
}

type CavityCapSlot = {
  mesh: T.Mesh
  mat: T.ShaderMaterial
  active: boolean
  recordIdx: number
}

type CraterBowlSlot = {
  mesh: T.Mesh
  mat: T.ShaderMaterial
  collider: R.Collider | null
  active: boolean
  recordIdx: number
}

export type CarveUniforms = {
  uCarveCount: { value: number }
  uCarveSpheres: { value: T.Vector4[] }
  uCarveMeta: { value: T.Vector4[] }
}

const MAX_CARVES = 24
const MAX_CAP_BOXES = 8
const MAX_WALL_LEAVES = 64
const MAX_FLOOR_LEAVES = 160
const DEFAULT_COLLIDER_GROUPS = 0xffffffff >>> 0

const _invQ = new T.Quaternion()
const _tmpQuat = new T.Quaternion()
const _up = new V(0, 1, 0)

function createCarveUniforms(): CarveUniforms {
  const spheres: T.Vector4[] = []
  const meta: T.Vector4[] = []
  for (let i = 0; i < MAX_CARVES; i++) {
    spheres.push(new T.Vector4(0, -9999, 0, 0))
    meta.push(new T.Vector4(0, 0, 0, 0))
  }
  return {
    uCarveCount: { value: 0 },
    uCarveSpheres: { value: spheres },
    uCarveMeta: { value: meta },
  }
}

/**
 * Inject GPU world-space carving (exact Nova spheres + jagged HE breaches + glowing cooling rims)
 * directly into any Three.js MeshStandardMaterial / MeshPhysicalMaterial / MeshBasicMaterial.
 * Chains safely after any existing `onBeforeCompile` hook (e.g. `enhanceWorldSurfaceMaterial`).
 * Zero-iteration fast path when `uCarveCount == 0` so performance is untouched until a blast occurs.
 */
export function injectCarveUniforms(mat: T.Material, uniforms: CarveUniforms, keySuffix = 'carve-v1') {
  if (mat.userData.__osoCarveInjected) return
  mat.userData.__osoCarveInjected = true
  const prevCompile = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey
  mat.customProgramCacheKey = function () {
    const base = prevKey ? prevKey.call(this) : ''
    return `${base}#${keySuffix}`
  }
  mat.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer)
    shader.uniforms.uCarveCount = uniforms.uCarveCount
    shader.uniforms.uCarveSpheres = uniforms.uCarveSpheres
    shader.uniforms.uCarveMeta = uniforms.uCarveMeta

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
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOsoCarveWp;
        uniform int uCarveCount;
        uniform vec4 uCarveSpheres[${MAX_CARVES}];
        uniform vec4 uCarveMeta[${MAX_CARVES}];
        float osoCarveJag(vec3 p, float seed) {
          vec3 q = p * 2.15 + vec3(seed * 1.7, seed * 0.9, -seed * 1.3);
          float a = sin(q.x * 1.7 + cos(q.z * 2.1)) * cos(q.y * 1.9 + sin(q.x * 1.3));
          float b = sin(q.z * 3.8 - q.x * 2.9 + seed) * cos(q.y * 3.4 + q.z * 2.2);
          return a * 0.62 + b * 0.38;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 osoCarveGlow = vec3(0.0);
        if (uCarveCount > 0) {
          for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
            if (ci >= uCarveCount) break;
            vec4 csp = uCarveSpheres[ci];
            vec4 cmt = uCarveMeta[ci];
            float cDist = length(vOsoCarveWp - csp.xyz);
            if (cmt.x > 1.5) {
              // Nova sphere: razor-exact mathematical spherical void + vitrified obsidian rim
              if (cDist < csp.w) discard;
              float rim = 1.0 - smoothstep(csp.w, csp.w + 0.36, cDist);
              if (rim > 0.005) {
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.042, 0.055), rim * 0.92);
                vec3 hotCol = mix(vec3(1.85, 0.52, 0.08), vec3(1.15, 2.55, 3.2), clamp(cmt.y * 1.35 - 0.25, 0.0, 1.0));
                osoCarveGlow += hotCol * (rim * rim * (0.28 + cmt.y * 2.8));
              }
            } else if (cmt.x > 0.5) {
              // High Explosive: jagged concussive demolition edge + charred blast halo
              float jag = osoCarveJag(vOsoCarveWp, cmt.z);
              float effR = csp.w * (0.88 + 0.14 * jag);
              if (vOsoCarveWp.y < 0.08 && csp.y < csp.w) {
                effR = min(effR, cmt.w * (0.94 + 0.1 * jag));
              }
              if (cDist < effR) discard;
              float scorch = 1.0 - smoothstep(effR, effR + 1.05, cDist);
              if (scorch > 0.005) {
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.052, 0.046), scorch * 0.78);
                float edgeBand = 1.0 - smoothstep(effR, effR + 0.28, cDist);
                osoCarveGlow += vec3(2.2, 0.62, 0.12) * edgeBand * cmt.y * 1.85;
              }
            }
          }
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

function buildInteriorCapMaterial(uniforms: CarveUniforms): T.ShaderMaterial {
  const boxPosYaw = Array.from({ length: MAX_CAP_BOXES }, () => new T.Vector4(0, -9999, 0, 0))
  const boxHalf = Array.from({ length: MAX_CAP_BOXES }, () => new T.Vector4(0, 0, 0, 0))
  return new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: {
      uCenter: { value: new V() },
      uRadius: { value: 4.5 },
      uMode: { value: 2 },
      uHeat: { value: 1 },
      uSeed: { value: 1 },
      uSelfIdx: { value: -1 },
      uBoxCount: { value: 0 },
      uBoxPosYaw: { value: boxPosYaw },
      uBoxHalf: { value: boxHalf },
      uCarveCount: uniforms.uCarveCount,
      uCarveSpheres: uniforms.uCarveSpheres,
      uCarveMeta: uniforms.uCarveMeta,
    },
    vertexShader: /* glsl */ `
      uniform vec3 uCenter;
      uniform float uRadius;
      uniform float uMode;
      uniform float uSeed;
      varying vec3 vWp;
      varying vec3 vNorm;
      varying vec3 vViewDir;
      float jagNoise(vec3 p, float seed) {
        vec3 q = p * 2.15 + vec3(seed * 1.7, seed * 0.9, -seed * 1.3);
        float a = sin(q.x * 1.7 + cos(q.z * 2.1)) * cos(q.y * 1.9 + sin(q.x * 1.3));
        float b = sin(q.z * 3.8 - q.x * 2.9 + seed) * cos(q.y * 3.4 + q.z * 2.2);
        return a * 0.62 + b * 0.38;
      }
      void main() {
        vec3 dir = normalize(position);
        float r = uRadius;
        vec3 wp = uCenter + dir * r;
        if (uMode < 1.5) {
          r = uRadius * (0.88 + 0.14 * jagNoise(wp, uSeed));
          wp = uCenter + dir * r;
        }
        vWp = wp;
        // Inward-facing concave normal points toward sphere center!
        vNorm = -dir;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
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
      uniform vec4 uCarveSpheres[${MAX_CARVES}];
      uniform vec4 uCarveMeta[${MAX_CARVES}];
      varying vec3 vWp;
      varying vec3 vNorm;
      varying vec3 vViewDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        if (vWp.y < -0.02) discard;

        // Only draw interior wall cross-section where solid wall/container geometry actually existed!
        bool insideAny = false;
        for (int bi = 0; bi < ${MAX_CAP_BOXES}; bi++) {
          if (bi >= uBoxCount) break;
          vec4 bp = uBoxPosYaw[bi];
          vec4 bh = uBoxHalf[bi];
          vec3 d = vWp - bp.xyz;
          float c = cos(bp.w);
          float s = sin(bp.w);
          float lx = d.x * c - d.z * s;
          float lz = d.x * s + d.z * c;
          if (abs(lx) <= bh.x + 0.02 && abs(d.y) <= bh.y + 0.02 && abs(lz) <= bh.z + 0.02) {
            insideAny = true;
            break;
          }
        }
        if (!insideAny) discard;

        // Discard portions carved away by any OTHER overlapping blast sphere!
        for (int ci = 0; ci < ${MAX_CARVES}; ci++) {
          if (ci >= uCarveCount) break;
          if (ci == uSelfIdx) continue;
          vec4 sp = uCarveSpheres[ci];
          float od = length(vWp - sp.xyz);
          float oRad = uCarveMeta[ci].x > 1.5 ? sp.w : sp.w * 0.88;
          if (od < oRad - 0.02) discard;
        }

        vec3 n = normalize(vNorm);
        vec3 sunDir = normalize(vec3(-0.72, 0.64, 0.29));
        float ndl = max(dot(n, sunDir), 0.0);
        float hemi = n.y * 0.5 + 0.5;
        float ndv = clamp(abs(dot(n, normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 3.0);

        if (uMode > 1.5) {
          // Nova vitrified obsidian cross-section: razor-smooth molten glass cooling to dark obsidian!
          float sheen = pow(max(dot(reflect(-sunDir, n), normalize(vViewDir)), 0.0), 28.0);
          vec3 obsidian = vec3(0.04, 0.055, 0.075) * (0.45 + 0.55 * hemi) + vec3(0.12, 0.16, 0.22) * ndl;
          obsidian += vec3(0.32, 0.55, 0.72) * fresnel * 0.55 + vec3(0.95, 0.92, 0.86) * sheen * 0.75;
          vec3 thermal = mix(vec3(1.6, 0.42, 0.05), vec3(1.1, 2.4, 3.2), clamp(uHeat * 1.4 - 0.3, 0.0, 1.0));
          float band = 0.72 + 0.28 * sin(vWp.y * 5.2 + vWp.x * 3.1 - uHeat * 6.0);
          vec3 col = obsidian + thermal * (uHeat * uHeat * 2.1 * band + 0.06 * fresnel);
          gl_FragColor = vec4(col, 1.0);
        } else {
          // HE jagged shattered concrete & scorched steel cross-section
          float g1 = hash31(floor(vWp * 8.0 + uSeed));
          float g2 = hash31(floor(vWp * 22.0));
          vec3 concrete = mix(vec3(0.16, 0.145, 0.135), vec3(0.42, 0.39, 0.35), g1 * 0.65 + g2 * 0.35);
          vec3 litCol = concrete * (0.35 + 0.65 * ndl + 0.25 * hemi);
          float crackEmber = smoothstep(0.76, 0.96, g1) * uHeat;
          litCol += vec3(2.2, 0.58, 0.1) * crackEmber * 1.8;
          gl_FragColor = vec4(litCol, 1.0);
        }
      }
    `,
  })
}

function buildCraterBowlMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      uMode: { value: 2 },
      uHeat: { value: 1 },
      uRadius: { value: 4.5 },
      uSeed: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vWorldNorm;
      varying vec3 vViewDir;
      void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * wp;
        vWorldNorm = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uMode;
      uniform float uHeat;
      uniform float uRadius;
      uniform float uSeed;
      varying vec3 vLocal;
      varying vec3 vWorldNorm;
      varying vec3 vViewDir;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      void main() {
        vec3 n = normalize(vWorldNorm);
        vec3 sunDir = normalize(vec3(-0.72, 0.64, 0.29));
        float ndl = max(dot(n, sunDir), 0.0);
        float ndv = clamp(abs(dot(n, normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.8);
        float rNorm = clamp(length(vLocal.xz) / max(0.25, uRadius), 0.0, 1.2);

        if (uMode > 1.5) {
          // Smooth vitrified obsidian hemispherical glass bowl melted into desert earth!
          float spec = pow(max(dot(reflect(-sunDir, n), normalize(vViewDir)), 0.0), 36.0);
          vec3 base = mix(vec3(0.032, 0.044, 0.062), vec3(0.085, 0.095, 0.115), smoothstep(0.6, 1.0, rNorm));
          vec3 col = base * (0.45 + 0.85 * ndl) + vec3(0.28, 0.56, 0.78) * fresnel * 0.58 + vec3(1.0, 0.94, 0.88) * spec * 0.85;
          vec3 heatCol = mix(vec3(1.65, 0.44, 0.06), vec3(0.95, 2.35, 3.2), clamp(uHeat * 1.4 - 0.25, 0.0, 1.0));
          float coreGlow = (1.0 - rNorm * 0.55) * uHeat * uHeat * 2.15;
          float rimRing = smoothstep(0.84, 0.99, rNorm) * (1.0 - smoothstep(0.99, 1.08, rNorm));
          col += heatCol * (coreGlow + rimRing * (0.14 + uHeat * 1.6));
          gl_FragColor = vec4(col, 1.0);
        } else {
          // Jagged HE blasted earth & charred rubble crater bowl
          float grain = hash21(floor(vLocal.xz * 5.5 + uSeed));
          float grit = hash21(floor(vLocal.xz * 16.0));
          vec3 charSoil = mix(vec3(0.11, 0.09, 0.075), vec3(0.36, 0.27, 0.19), smoothstep(0.35, 1.05, rNorm));
          charSoil *= 0.8 + 0.35 * (grain * 0.65 + grit * 0.35);
          vec3 col = charSoil * (0.38 + 0.78 * ndl);
          float ember = smoothstep(0.74, 0.96, grain) * (1.0 - rNorm * 0.6) * uHeat;
          col += vec3(2.2, 0.64, 0.1) * ember * 1.9;
          gl_FragColor = vec4(col, 1.0);
        }
      }
    `,
  })
}

function buildCraterBowlGeometry(
  rGround: number,
  depth: number,
  mode: CarveMode,
  seed: number,
): { geo: T.BufferGeometry; vertices: Float32Array; indices: Uint32Array } {
  const radialSegs = mode === 'nova' ? 12 : 10
  const angularSegs = mode === 'nova' ? 28 : 24
  const flange = 0.55
  const totalRings = radialSegs + 1
  const positions: number[] = []
  const indices: number[] = []

  // Center vertex (index 0)
  const centerY = -depth
  positions.push(0, centerY, 0)

  const capR = (rGround * rGround + depth * depth) / Math.max(0.05, 2 * depth)

  for (let ri = 1; ri <= totalRings; ri++) {
    const isFlange = ri === totalRings
    const frac = isFlange ? 1 : ri / radialSegs
    const baseR = isFlange ? rGround + flange : frac * rGround
    for (let ai = 0; ai < angularSegs; ai++) {
      const ang = (ai / angularSegs) * Math.PI * 2
      let rr = baseR
      let y: number
      if (isFlange) {
        // Hidden safety flange tucked slightly below ground so capsule NEVER falls through rim seam!
        y = -0.045
      } else if (mode === 'nova') {
        const under = Math.max(0, capR * capR - rr * rr)
        y = Math.min(-0.015, -depth + capR - Math.sqrt(under))
      } else {
        const jag =
          Math.sin(ang * 5 + seed * 1.7) * 0.08 +
          Math.cos(ang * 9 - seed * 2.3) * 0.05 +
          Math.sin(frac * 8 + ang * 3 + seed) * 0.06
        rr = baseR * (0.94 + 0.1 * Math.sin(ang * 4 + seed))
        const bowlProfile = (1 - frac * frac) * -depth
        const rimLift = frac > 0.84 ? Math.sin(((frac - 0.84) / 0.16) * Math.PI) * 0.14 : 0
        y = bowlProfile + rimLift + jag * depth * 0.35 * (1 - frac * 0.4)
        if (ri === radialSegs) y = -0.02
      }
      positions.push(Math.cos(ang) * rr, y, Math.sin(ang) * rr)
    }
  }

  // Center fan triangles (CCW looking from +Y -> upward-pointing normals!)
  for (let ai = 0; ai < angularSegs; ai++) {
    const next = (ai + 1) % angularSegs
    indices.push(0, 1 + next, 1 + ai)
  }
  // Concentric rings
  for (let ri = 1; ri < totalRings; ri++) {
    const ringA = 1 + (ri - 1) * angularSegs
    const ringB = 1 + ri * angularSegs
    for (let ai = 0; ai < angularSegs; ai++) {
      const next = (ai + 1) % angularSegs
      const a0 = ringA + ai
      const a1 = ringA + next
      const b0 = ringB + ai
      const b1 = ringB + next
      indices.push(a0, a1, b1, a0, b1, b0)
    }
  }

  const vertices = new Float32Array(positions)
  const idxArr = new Uint32Array(indices)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(vertices, 3))
  geo.setIndex(new T.BufferAttribute(idxArr, 1))
  geo.computeVertexNormals()
  return { geo, vertices, indices: idxArr }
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
    const b = queue.pop()!
    if (boxDistSqToPoint(b, lx, ly, lz) >= rSq) {
      out.push(b)
      continue
    }
    if (boxMaxCornerDistSq(b, lx, ly, lz) <= rSq) {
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
  return out
}

function splitFloorBoxXZ(boxes: LocalBox[], lx: number, lz: number, rGround: number): LocalBox[] {
  const rSq = rGround * rGround
  const minCell = Math.max(0.58, Math.min(0.95, rGround * 0.24))
  const out: LocalBox[] = []
  const queue = [...boxes]

  while (queue.length > 0) {
    const b = queue.pop()!
    if (boxDistSqToPointXZ(b, lx, lz) >= rSq) {
      out.push(b)
      continue
    }
    if (boxMaxCornerDistSqXZ(b, lx, lz) <= rSq) {
      continue
    }
    const sx = b.maxX - b.minX
    const sz = b.maxZ - b.minZ
    const maxDim = Math.max(sx, sz)
    if (maxDim <= minCell || out.length + queue.length >= MAX_FLOOR_LEAVES) {
      const mx = (b.minX + b.maxX) * 0.5
      const mz = (b.minZ + b.maxZ) * 0.5
      // Keep leaf if its center sits outside the ground hole (bowl flange seals the inner overlap!)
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
  return out
}

/**
 * First-class Real-Time Environment Destruction & Spherical Vaporization Manager:
 * - High Explosive ('he'): jagged breaches through walls/containers + rubble/rebar rims + blasted ground craters
 * - Nova ('nova'): Forever War razor-clean exact-sphere voids with molten -> obsidian vitrified cross-sections
 *   & concave obsidian hemispherical crater bowls
 * - Physically carves Rapier3D static colliders so bullets, grenades, AI & players pass straight through breaches!
 * - Zero leaks: all cap meshes, bowls, sub-colliders, and rubble props reset cleanly on `reset()` / `dispose()`.
 */
export class WorldDestructionSystem {
  root = new T.Group()
  readonly uniforms: CarveUniforms = createCarveUniforms()
  records: CarveRecord[] = []

  private boxes: TrackedBox[] = []
  private caps: CavityCapSlot[] = []
  private bowls: CraterBowlSlot[] = []
  private heRubbleGroup = new T.Group()
  private ownedMaterials: T.Material[] = []
  private capSphereGeo: T.SphereGeometry
  private rubbleMat = surface(0x58524b, 'stone', 1, 1)
  private scorchedMat = polymer(0x1b1816, 0.92, 0.08)
  private rebarMat = metal(0x613926, 0.66, 0.74, 0.95)
  private seedCounter = 1

  constructor(
    private scene: T.Scene,
    private world: R.World,
  ) {
    this.root.add(this.heRubbleGroup)
    scene.add(this.root)

    this.capSphereGeo = new T.SphereGeometry(1, 28, 20)
    for (let i = 0; i < MAX_CARVES; i++) {
      const mat = buildInteriorCapMaterial(this.uniforms)
      const mesh = new T.Mesh(this.capSphereGeo, mat)
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.castShadow = false
      mesh.receiveShadow = true
      this.root.add(mesh)
      this.caps.push({ mesh, mat, active: false, recordIdx: -1 })
    }
  }

  /** Attach sector static colliders & clone static world mesh materials for live shader carving. */
  bindSector(sectorRoot: T.Object3D, specs: readonly CarvableBoxSpec[]) {
    this.unbindSector()

    // Track static carvable boxes
    for (const sp of specs) {
      this.boxes.push({
        ...sp,
        cos: Math.cos(sp.yaw),
        sin: Math.sin(sp.yaw),
        carved: false,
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

    // Clone ONLY static world materials inside `sectorRoot` so soldiers, props, and viewmodels are NEVER clipped!
    const clonedBySrc = new Map<T.Material, T.Material>()
    const cloneMat = (src: T.Material): T.Material => {
      if (src.userData.__osoCarveInjected) return src
      let cloned = clonedBySrc.get(src)
      if (!cloned) {
        cloned = src.clone()
        // Carry over custom onBeforeCompile / customProgramCacheKey hooks from art.ts / shaders.ts
        cloned.onBeforeCompile = src.onBeforeCompile
        cloned.customProgramCacheKey = src.customProgramCacheKey
        injectCarveUniforms(cloned, this.uniforms)
        clonedBySrc.set(src, cloned)
        this.ownedMaterials.push(cloned)
      }
      return cloned
    }

    sectorRoot.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return
      if (obj.userData.noCarve) return
      const mat = obj.material
      if (Array.isArray(mat)) {
        obj.material = mat.map((m) => (m instanceof T.Material ? cloneMat(m) : m))
      } else if (mat instanceof T.Material) {
        obj.material = cloneMat(mat)
      }
    })
  }

  /** Inject carving uniforms into a shared exterior world material (such as desert ground sand). */
  attachSharedWorldMaterial(mat: T.Material) {
    injectCarveUniforms(mat, this.uniforms)
  }

  /** Purge any carved sub-colliders tied to the Ironspire Base when `craterBase()` swaps intact -> ruins. */
  clearBaseCarvings() {
    let dirty = false
    for (const tb of this.boxes) {
      if (!tb.isBase) continue
      for (const sc of tb.subColliders) {
        this.world.removeCollider(sc, true)
        dirty = true
      }
      tb.subColliders.length = 0
      tb.carved = false
    }
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /**
   * Carve a 3D blast breach ('he') or exact spherical void ('nova') into static geometry & physics!
   * Returns count of walls/structures physically breached + whether ground was cratered.
   */
  applyCarve(
    center: Vec,
    radius: number,
    mode: CarveMode,
  ): { wallsBreached: number; groundCratered: boolean; groundRadius: number } {
    const safeR = Math.max(0.5, radius)
    const seed = (this.seedCounter++ * 1.6180339) % 97.3
    const groundRad =
      center.y < safeR
        ? Math.sqrt(Math.max(0, safeR * safeR - center.y * center.y)) * (mode === 'nova' ? 1.0 : 0.78)
        : 0

    // Record slot (FIFO overwrite if exceeding MAX_CARVES so GPU arrays & scene stay strictly bounded!)
    let recIdx = this.records.length
    if (recIdx >= MAX_CARVES) {
      this.records.shift()
      recIdx = this.records.length
      // Shift caps/bowls indices down and recycle slot 0 if needed
      this.recycleOldestVisuals()
    }
    const rec: CarveRecord = {
      center: center.clone(),
      radius: safeR,
      mode,
      heat: 1.0,
      seed,
      groundRadius: groundRad,
    }
    this.records.push(rec)
    this.syncUniforms()

    const affectedWallBoxes: TrackedBox[] = []
    let wallsBreached = 0
    let groundCratered = false
    let collidersModified = false

    for (const tb of this.boxes) {
      if (tb.indestructible) continue
      // Skip already-disabled uncarved boxes (e.g. swapped-out Ironspire intact base or inactive ruins)
      if (!tb.carved && !tb.collider.isEnabled()) continue

      // Transform sphere center into box local frame
      const dx = center.x - tb.x
      const dy = center.y - tb.y
      const dz = center.z - tb.z
      const lx = dx * tb.cos - dz * tb.sin
      const lz = dx * tb.sin + dz * tb.cos

      if (tb.isFloor) {
        if (groundRad < 0.45) continue
        // Only carve floor slabs near y = 0 that the ground hole actually intersects
        if (Math.abs(tb.y + tb.h * 0.5) > 0.25) continue
        const fullBox: LocalBox = {
          minX: -tb.w * 0.5,
          maxX: tb.w * 0.5,
          minY: -tb.h * 0.5,
          maxY: tb.h * 0.5,
          minZ: -tb.d * 0.5,
          maxZ: tb.d * 0.5,
        }
        if (boxDistSqToPointXZ(fullBox, lx, lz) >= groundRad * groundRad) continue
        const nextLeaves = splitFloorBoxXZ(tb.leaves, lx, lz, groundRad)
        this.commitBoxLeaves(tb, nextLeaves)
        groundCratered = true
        collidersModified = true
        continue
      }

      // Check full OBB intersection first
      const fullBox: LocalBox = {
        minX: -tb.w * 0.5,
        maxX: tb.w * 0.5,
        minY: -tb.h * 0.5,
        maxY: tb.h * 0.5,
        minZ: -tb.d * 0.5,
        maxZ: tb.d * 0.5,
      }
      if (boxDistSqToPoint(fullBox, lx, dy, lz) >= safeR * safeR) continue

      const nextLeaves = splitBox3D(tb.leaves, lx, dy, lz, safeR, mode, seed)
      this.commitBoxLeaves(tb, nextLeaves)
      wallsBreached++
      collidersModified = true
      if (affectedWallBoxes.length < MAX_CAP_BOXES) affectedWallBoxes.push(tb)
    }

    // Spawn concave solid interior wall cross-section cap whenever any wall/container was bitten into!
    if (affectedWallBoxes.length > 0) {
      this.activateInteriorCap(recIdx, rec, affectedWallBoxes)
      if (mode === 'he') {
        this.spawnHeBreachRubble(center, safeR, affectedWallBoxes, seed)
      }
    }

    // Spawn walkable 3D crater bowl (obsidian glass hemisphere for Nova; jagged earth crater for HE!)
    if (groundCratered && groundRad >= 0.55) {
      this.spawnCraterBowl(recIdx, rec)
      collidersModified = true
    }

    if (collidersModified) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }

    return { wallsBreached, groundCratered, groundRadius: groundRad }
  }

  private commitBoxLeaves(tb: TrackedBox, nextLeaves: LocalBox[]) {
    if (!tb.carved) {
      tb.carved = true
      tb.collider.setCollisionGroups(0)
      tb.collider.setSolverGroups(0)
      tb.collider.setEnabled(false)
    } else {
      for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
      tb.subColliders.length = 0
    }
    tb.leaves = nextLeaves
    _tmpQuat.setFromAxisAngle(_up, tb.yaw)
    for (const leaf of nextLeaves) {
      const hx = (leaf.maxX - leaf.minX) * 0.5
      const hy = (leaf.maxY - leaf.minY) * 0.5
      const hz = (leaf.maxZ - leaf.minZ) * 0.5
      if (hx < 0.03 || hy < 0.03 || hz < 0.03) continue
      const mx = (leaf.minX + leaf.maxX) * 0.5
      const my = (leaf.minY + leaf.maxY) * 0.5
      const mz = (leaf.minZ + leaf.maxZ) * 0.5
      // Rotate local offset back to world space (Three.js rotation.y: wx = lx*cos + lz*sin, wz = -lx*sin + lz*cos)
      const wx = tb.x + mx * tb.cos + mz * tb.sin
      const wy = tb.y + my
      const wz = tb.z - mx * tb.sin + mz * tb.cos
      const col = this.world.createCollider(
        R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(wx, wy, wz).setRotation(_tmpQuat),
      )
      tb.subColliders.push(col)
    }
  }

  private activateInteriorCap(recIdx: number, rec: CarveRecord, boxes: readonly TrackedBox[]) {
    let slot = this.caps.find((c) => !c.active)
    if (!slot) slot = this.caps[0]
    slot.active = true
    slot.recordIdx = recIdx
    const u = slot.mat.uniforms
    ;(u.uCenter.value as Vec).copy(rec.center)
    u.uRadius.value = rec.radius
    u.uMode.value = rec.mode === 'nova' ? 2 : 1
    u.uHeat.value = rec.heat
    u.uSeed.value = rec.seed
    u.uSelfIdx.value = recIdx
    u.uBoxCount.value = Math.min(MAX_CAP_BOXES, boxes.length)
    const posYawArr = u.uBoxPosYaw.value as T.Vector4[]
    const halfArr = u.uBoxHalf.value as T.Vector4[]
    for (let i = 0; i < Math.min(MAX_CAP_BOXES, boxes.length); i++) {
      const b = boxes[i]
      posYawArr[i].set(b.x, b.y, b.z, b.yaw)
      halfArr[i].set(b.w * 0.5, b.h * 0.5, b.d * 0.5, 1)
    }
    slot.mesh.visible = true
  }

  private spawnCraterBowl(recIdx: number, rec: CarveRecord) {
    const rG = rec.groundRadius
    const depth = rec.mode === 'nova' ? Math.min(rG * 0.44, 2.25) : Math.min(rG * 0.32, 1.55)
    const { geo, vertices, indices } = buildCraterBowlGeometry(rG, depth, rec.mode, rec.seed)
    const mat = buildCraterBowlMaterial()
    mat.uniforms.uMode.value = rec.mode === 'nova' ? 2 : 1
    mat.uniforms.uHeat.value = rec.heat
    mat.uniforms.uRadius.value = rG
    mat.uniforms.uSeed.value = rec.seed
    const mesh = new T.Mesh(geo, mat)
    mesh.position.set(rec.center.x, 0, rec.center.z)
    mesh.castShadow = false
    mesh.receiveShadow = true
    this.root.add(mesh)

    const collider = this.world.createCollider(
      R.ColliderDesc.trimesh(vertices, indices).setTranslation(rec.center.x, 0, rec.center.z),
    )

    // Keep total crater bowls bounded (matching MAX_CARVES)
    if (this.bowls.length >= MAX_CARVES) {
      const oldest = this.bowls.shift()!
      this.disposeBowlSlot(oldest)
    }
    this.bowls.push({ mesh, mat, collider, active: true, recordIdx: recIdx })
  }

  /** Spawn gnarled concrete chunks & bent twisted steel rebar jutting out of an HE-blasted breach! */
  private spawnHeBreachRubble(center: Vec, radius: number, boxes: readonly TrackedBox[], seed: number) {
    // Cap total HE rubble sub-groups so scene stays strictly bounded
    if (this.heRubbleGroup.children.length >= 16) {
      const old = this.heRubbleGroup.children[0]
      this.heRubbleGroup.remove(old)
      old.traverse((o) => {
        if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared) o.geometry.dispose()
      })
    }
    const r = random(Math.floor(seed * 997) + 131)
    const cluster = group(this.heRubbleGroup)
    const primary = boxes[0]
    if (!primary) return
    const rodCount = Math.min(8, Math.max(4, Math.round(radius * 1.1)))
    for (let i = 0; i < rodCount; i++) {
      const theta = (i / rodCount) * Math.PI * 2 + (r() - 0.5) * 0.45
      const phi = (r() - 0.35) * 1.25
      const dirX = Math.cos(theta) * Math.cos(phi)
      const dirY = Math.sin(phi)
      const dirZ = Math.sin(theta) * Math.cos(phi)
      const px = center.x + dirX * radius * 0.88
      const py = Math.max(0.14, center.y + dirY * radius * 0.72)
      const pz = center.z + dirZ * radius * 0.88
      // Only place rebar/rubble near an actual wall surface
      const dx = px - primary.x
      const dy = py - primary.y
      const dz = pz - primary.z
      const lx = dx * primary.cos - dz * primary.sin
      const lz = dx * primary.sin + dz * primary.cos
      if (
        Math.abs(lx) <= primary.w * 0.55 &&
        Math.abs(dy) <= primary.h * 0.55 &&
        Math.abs(lz) <= primary.d * 0.55
      ) {
        const rod = cylinder(cluster, this.rebarMat, px, py, pz, 0.018, 0.55 + r() * 0.45, 5)
        rod.rotation.set((r() - 0.5) * 1.4, r() * 3.1, (r() - 0.5) * 1.4)
      }
      // Fallen rubble chunks at the base of the breach
      const rx = center.x + Math.cos(theta) * (radius * (0.45 + r() * 0.65))
      const rz = center.z + Math.sin(theta) * (radius * (0.45 + r() * 0.65))
      const chunk = box(
        cluster,
        i % 3 === 0 ? this.scorchedMat : this.rubbleMat,
        rx,
        0.1 + r() * 0.08,
        rz,
        0.24 + r() * 0.34,
        0.14 + r() * 0.2,
        0.22 + r() * 0.3,
        0.02,
      )
      chunk.rotation.set(r() * 1.3, r() * 3.1, r() * 1.3)
    }
  }

  private recycleOldestVisuals() {
    for (const c of this.caps) {
      if (!c.active) continue
      c.recordIdx--
      if (c.recordIdx < 0) {
        c.active = false
        c.mesh.visible = false
      } else {
        c.mat.uniforms.uSelfIdx.value = c.recordIdx
      }
    }
    for (let i = this.bowls.length - 1; i >= 0; i--) {
      const b = this.bowls[i]
      b.recordIdx--
      if (b.recordIdx < 0) {
        this.disposeBowlSlot(b)
        this.bowls.splice(i, 1)
      }
    }
  }

  private disposeBowlSlot(slot: CraterBowlSlot) {
    this.root.remove(slot.mesh)
    slot.mesh.geometry.dispose()
    slot.mat.dispose()
    if (slot.collider) {
      this.world.removeCollider(slot.collider, true)
      slot.collider = null
    }
    slot.active = false
  }

  private syncUniforms() {
    const count = Math.min(MAX_CARVES, this.records.length)
    this.uniforms.uCarveCount.value = count
    const spArr = this.uniforms.uCarveSpheres.value
    const mtArr = this.uniforms.uCarveMeta.value
    for (let i = 0; i < count; i++) {
      const r = this.records[i]
      spArr[i].set(r.center.x, r.center.y, r.center.z, r.radius)
      mtArr[i].set(r.mode === 'nova' ? 2 : 1, r.heat, r.seed, r.groundRadius)
    }
    for (let i = count; i < MAX_CARVES; i++) {
      spArr[i].set(0, -9999, 0, 0)
      mtArr[i].set(0, 0, 0, 0)
    }
  }

  /** Cool glowing molten obsidian rims & HE breach embers smoothly over time. */
  update(worldDt: number) {
    if (!this.records.length || worldDt <= 0) return
    let dirty = false
    for (let i = 0; i < this.records.length; i++) {
      const r = this.records[i]
      if (r.heat > 0) {
        const rate = r.mode === 'nova' ? 0.135 : 0.24
        r.heat = Math.max(0, r.heat - worldDt * rate)
        this.uniforms.uCarveMeta.value[i].y = r.heat
        dirty = true
      }
    }
    if (dirty) {
      for (const c of this.caps) {
        if (c.active && c.recordIdx >= 0 && c.recordIdx < this.records.length) {
          c.mat.uniforms.uHeat.value = this.records[c.recordIdx].heat
        }
      }
      for (const b of this.bowls) {
        if (b.active && b.recordIdx >= 0 && b.recordIdx < this.records.length) {
          b.mat.uniforms.uHeat.value = this.records[b.recordIdx].heat
        }
      }
    }
  }

  /** Restore all carved walls, ground colliders, caps, bowls & rubble back to pristine state (zero leaks!). */
  reset() {
    let dirty = false
    for (const tb of this.boxes) {
      if (tb.carved) {
        for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
        tb.subColliders.length = 0
        tb.carved = false
        tb.leaves = [
          {
            minX: -tb.w * 0.5,
            maxX: tb.w * 0.5,
            minY: -tb.h * 0.5,
            maxY: tb.h * 0.5,
            minZ: -tb.d * 0.5,
            maxZ: tb.d * 0.5,
          },
        ]
        tb.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
        tb.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
        tb.collider.setEnabled(true)
        dirty = true
      }
    }
    this.records.length = 0
    this.syncUniforms()
    for (const c of this.caps) {
      c.active = false
      c.recordIdx = -1
      c.mesh.visible = false
    }
    for (const b of this.bowls) {
      this.disposeBowlSlot(b)
      dirty = true
    }
    this.bowls.length = 0
    for (const ch of [...this.heRubbleGroup.children]) {
      this.heRubbleGroup.remove(ch)
      ch.traverse((o) => {
        if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared) o.geometry.dispose()
      })
    }
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  /**
   * Release all destruction-owned sub-colliders, crater bowls, rubble & cloned materials
   * BEFORE the sector disposes its own original Rapier colliders (prevents touching freed colliders!).
   */
  clearBeforeSectorDispose() {
    let dirty = false
    for (const tb of this.boxes) {
      if (tb.subColliders.length > 0) {
        for (const sc of tb.subColliders) this.world.removeCollider(sc, true)
        tb.subColliders.length = 0
        dirty = true
      }
    }
    this.boxes.length = 0
    this.records.length = 0
    this.syncUniforms()
    for (const c of this.caps) {
      c.active = false
      c.recordIdx = -1
      c.mesh.visible = false
    }
    for (const b of this.bowls) {
      this.disposeBowlSlot(b)
      dirty = true
    }
    this.bowls.length = 0
    for (const ch of [...this.heRubbleGroup.children]) {
      this.heRubbleGroup.remove(ch)
      ch.traverse((o) => {
        if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared) o.geometry.dispose()
      })
    }
    for (const m of this.ownedMaterials) m.dispose()
    this.ownedMaterials.length = 0
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  private unbindSector() {
    this.clearBeforeSectorDispose()
  }

  dispose() {
    this.unbindSector()
    for (const c of this.caps) {
      this.root.remove(c.mesh)
      c.mat.dispose()
    }
    this.caps.length = 0
    this.capSphereGeo.dispose()
    this.scene.remove(this.root)
  }
}

// Keep unused scratch quaternion silenced cleanly
void _invQ
