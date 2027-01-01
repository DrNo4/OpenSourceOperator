import * as T from 'three'
import { V, bake, freezeStatic, group, mesh, random, shadow, surface, texture } from './art'
import { enhanceBatchMaterial, isSoftwareRenderMode, SUN_DIRECTION } from './shaders'
import type { SectorId } from './sector'

const SUN_POS = new V(-34, 30, 14)
const SUN_DIR = SUN_DIRECTION.clone()

const MOTE_COUNT = 180
const STONE_COLORS = [0xc48658, 0x9c6040, 0xbd7448, 0xdca774] as const
const BUSH_COLORS = [0x8c7f44, 0xa88a4c, 0x676335, 0xc49f5e] as const

export type DesertOptions = {
  highQualityShadows?: boolean
  maxShadowSize?: number
}

function clampShadowSize(hiRes: boolean, maxDim?: number): number {
  const target = hiRes ? 4096 : 2048
  const limit = Number.isFinite(maxDim) && (maxDim as number) > 0 ? (maxDim as number) : 4096
  const clamped = Math.max(256, Math.min(target, limit))
  return Math.max(256, 1 << Math.floor(Math.log2(clamped)))
}

export function desert(scene: T.Scene, opts: DesertOptions = {}) {
  const rand = random(4823)
  let hiRes = !!opts.highQualityShadows

  // Calibrated late-afternoon golden desert sun key light aligned with Rayleigh/Mie sky & PMREM IBL
  const sun = new T.DirectionalLight(0xffe1b8, 3.75)
  sun.position.copy(SUN_POS)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 4, far: 96 })
  const applyShadowConfig = (shadowSize: number) => {
    const changed = sun.shadow.mapSize.x !== shadowSize || sun.shadow.mapSize.y !== shadowSize
    const effectiveHiRes = shadowSize >= 4096
    sun.shadow.mapSize.set(shadowSize, shadowSize)
    sun.shadow.bias = effectiveHiRes ? -0.00018 : -0.00028
    sun.shadow.normalBias = effectiveHiRes ? 0.02 : 0.028
    sun.shadow.radius = effectiveHiRes ? 2.1 : 2.4
    if (changed && sun.shadow.map) {
      sun.shadow.map.dispose()
      sun.shadow.map = null
    }
  }
  applyShadowConfig(clampShadowSize(hiRes, opts.maxShadowSize))

  const syncShadowMap = (renderer: T.WebGLRenderer, nextHiRes: boolean) => {
    hiRes = nextHiRes
    const caps = renderer.capabilities
    const gl = renderer.getContext()
    const maxTex =
      Number.isFinite(caps.maxTextureSize) && caps.maxTextureSize > 0 ? caps.maxTextureSize : 4096
    let maxRb = maxTex
    try {
      const rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
      if (typeof rb === 'number' && Number.isFinite(rb) && rb > 0) maxRb = rb
    } catch {}
    applyShadowConfig(clampShadowSize(nextHiRes, Math.min(maxTex, maxRb)))
  }

  // Cool azure zenith sky fill + warm terracotta sand ground bounce + crisp canyon counter-rim
  const hemi = new T.HemisphereLight(0x88bfff, 0xc8844c, 0.66)
  const rim = new T.DirectionalLight(0x96c4f5, 0.34)
  rim.position.set(26, 18, -22)

  scene.add(sun, sun.target, hemi, rim)
  scene.fog = new T.FogExp2(0xe2be96, 0.0078)
  scene.environmentIntensity = 0.84

  // Stratified sedimentary canyon sandstone material (world-space bedding planes + desert varnish + ledge dust!)
  const rock = surface(0xffffff, 'strata', 3, 2)
  rock.vertexColors = true
  rock.roughness = 1
  rock.metalness = 0.02
  const cliffs = group(scene)
  cliffs.name = 'desertCliffs'
  const innerCliffs = group(scene)

  function mesa(parent: T.Group, x: number, z: number, r: number, height: number, distant = false) {
    const geo = new T.BufferGeometry()
    const pos: number[] = [],
      colors: number[] = [],
      uv: number[] = [],
      idx: number[] = []
    const count = distant ? 24 : 32
    const phase = rand() * 6.28
    const phase2 = rand() * 6.28
    // Angular craggy sandstone perimeter using ridged harmonics (crisp Monument-Valley cliff facets, never blobs!)
    const contour = Array.from({ length: count }, (_, ci) => {
      const a = (ci * Math.PI * 2) / count
      const ridgeA = 1 - Math.abs(Math.sin(a * 2.5 + phase))
      const ridgeB = 1 - Math.abs(Math.cos(a * 4.5 - phase2))
      return 0.78 + 0.22 * ridgeA + 0.1 * ridgeB + (rand() - 0.5) * 0.08
    })
    // Authentic Monument-Valley tabular butte profile:
    // flared talus scree apron -> stepped erosion benches -> sheer vertical caprock rim -> CRISP FLAT PLATEAU!
    // Indices 0..14 form the terraced cliff wall; indices 15..16 form a separate split-normal flat caprock plateau
    // so sunlight hits a razor-crisp sandstone rim instead of pillow-shaded balloon tops!
    const rings = [
      0, 0.13, 0.23, 0.27, 0.36, 0.45, 0.48, 0.56, 0.68, 0.71, 0.8, 0.88, 0.91, 0.975, 1.0,
      // Split-normal flat tabular plateau top (disconnected ring from cliff wall for crisp rim lighting!)
      1.0, 1.008,
    ]
    const radii = [
      1.74, 1.36, 1.14, 1.06, 1.01, 0.96, 1.0, 0.92, 0.87, 0.9, 0.83, 0.8, 0.84, 0.79, 0.76,
      // Flat plateau rim -> center
      0.76, 0,
    ]
    const palette = [
      0xc98b5d, // Sun-bleached sandy talus scree base blending into desert floor
      0xb66c45,
      0x9a4f32,
      0xc26e46,
      0xa85838,
      0xc97b4f,
      0xb56440,
      0x8e442b,
      0xb6643e,
      0xe09360,
      0xc07046,
      0xae633f,
      0xd18258,
      0x965336,
      0xcf8454,
      0xe8a574,
      0xebb082,
    ]
    const tone = (distant ? 0.9 : 0.86) + 0.22 * rand()
    const capSplitIndex = 15
    rings.forEach((level, j) => {
      const isCap = j >= capSplitIndex
      const color = new T.Color(palette[j]).multiplyScalar(tone)
      // Slightly darken recessed undercut shale shelves for dramatic stepped relief
      const undercut = j === 2 || j === 7 || j === 11 || j === 13 ? 0.82 : 1.0
      color.multiplyScalar(undercut)
      // Keep tabular caprock top crisp and flat (zero dome bulge!)
      const rimFlatten = isCap ? 0.0 : Math.max(0, 1 - Math.max(0, (level - 0.82) / 0.16))
      for (let i = 0; i <= count; i++) {
        const a = (i * Math.PI * 2) / count
        const b = contour[i % count]
        // Crisp vertical columnar jointing & eroded sandstone buttresses along sheer cliffs
        const cliffFactor = Math.sin(Math.min(1, level) * Math.PI)
        const flute =
          (0.068 * (1 - Math.abs(Math.sin(a * 6 + phase))) +
            0.036 * Math.cos(a * 11 - phase2 + level * 1.4)) *
          cliffFactor
        const rr = r * radii[j] * (b + flute)
        const y =
          Math.min(1.01, level) * (height + 3) +
          (Math.sin(a * 2 + phase + level * 1.2) * 0.02 * height + (b - 1) * r * 0.16) * rimFlatten
        const curve = (v: number) => Math.sign(v) * Math.abs(v) ** 0.72
        pos.push(x + curve(Math.cos(a)) * rr, y - 3, z + curve(Math.sin(a)) * rr * 0.84)
        const c = color.clone().multiplyScalar(0.94 + 0.09 * rand())
        colors.push(c.r, c.g, c.b)
        uv.push((i / count) * r * 0.44, y * 0.15)
        const k = pos.length / 3 - 1
        // Do NOT bridge across capSplitIndex so cliff walls and flat caprock keep independent crisp normals!
        if (i && j && j !== capSplitIndex) idx.push(k - count - 2, k - 1, k, k - count - 2, k, k - count - 1)
      }
    })
    geo.setIndex(idx)
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.computeVertexNormals()
    mesh(parent, geo, rock)
  }

  // Midground desert canyon buttes framing all 5 sectors (radial clearance >= 47m at scale 1.0 so talus skirts NEVER intrude!)
  for (let i = 0; i < 68; i++) {
    const a = i * 2.4
    const rawD = 49 + rand() * 43
    const r = 6 + rand() * 16
    const h = 6 + rand() * 23
    const d = Math.max(44 + r * 2.15, rawD)
    mesa(cliffs, Math.cos(a) * d, Math.sin(a) * d, r, h)
  }
  // Towering distant horizon mesa range (blends beautifully into Rayleigh/Mie aerial perspective!)
  for (let i = 0; i < 28; i++) {
    const a = i * 2.399 + 0.4
    const rawD = 104 + rand() * 44
    const r = 16 + rand() * 24
    const h = 18 + rand() * 32
    const d = Math.max(88 + r * 2.15, rawD)
    mesa(cliffs, Math.cos(a) * d, Math.sin(a) * d, r, h, true)
  }
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4,
      d = 35 + rand() * 10
    mesa(innerCliffs, Math.cos(a) * d, Math.sin(a) * d, 4 + rand() * 6, 3 + rand() * 7)
  }
  mesa(innerCliffs, -27, -25, 9, 16)
  mesa(innerCliffs, -23, -24, 5, 13)
  mesa(innerCliffs, -20, -21, 4, 10)
  mesa(innerCliffs, 30, -20, 9, 14)
  mesa(innerCliffs, 26, -18, 6, 11)
  mesa(innerCliffs, 22, -16, 4, 8)
  bake(cliffs)
  bake(innerCliffs)
  cliffs.children.forEach((m) => (m.castShadow = false))
  innerCliffs.children.forEach((m) => (m.castShadow = false))
  freezeStatic(cliffs)
  freezeStatic(innerCliffs)

  const groundMat = surface(0xe2b17c, 'sand', 68, 68)
  // DoubleSide prevents seeing through the desert floor into sky/void from below y = -0.018 inside deep craters
  groundMat.side = T.DoubleSide
  const baseGroundSize = 260
  let activeGroundSize = baseGroundSize
  const ground = mesh(scene, new T.PlaneGeometry(baseGroundSize, baseGroundSize), groundMat, 0, -0.018, 0)
  ground.rotation.x = -Math.PI / 2
  ground.castShadow = false
  ground.userData.carveFloorOnly = true
  freezeStatic(ground)

  // Optional perforated desert plane used when one or more bases are cratered below ground level (identical PBR sand UVs!)
  let craterGround: T.Mesh | null = null
  let craterKey = ''
  function setCraterHoles(holes: readonly { cx: number; cz: number; radius: number }[]): T.Mesh | null {
    if (!holes.length) {
      ground.visible = true
      if (craterGround) craterGround.visible = false
      return null
    }
    let newlyCreated = false
    const gSize = activeGroundSize
    const key =
      `${gSize}:` +
      holes.map((h) => `${h.cx.toFixed(1)},${h.cz.toFixed(1)},${h.radius.toFixed(1)}`).join('|')
    if (!craterGround || craterKey !== key) {
      const half = gSize * 0.5
      const shape = new T.Shape()
      shape.moveTo(-half, -half)
      shape.lineTo(half, -half)
      shape.lineTo(half, half)
      shape.lineTo(-half, half)
      shape.closePath()
      for (const h of holes) {
        const hole = new T.Path()
        // Plane rotated by -PI/2 around X maps local (x, y, 0) -> world (x, 0, -y), so world z = cz => local y = -cz!
        hole.absarc(h.cx, -h.cz, h.radius, 0, Math.PI * 2, true)
        shape.holes.push(hole)
      }
      const geo = new T.ShapeGeometry(shape, 56)
      const pos = geo.attributes.position
      const uv = geo.attributes.uv
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + half) / gSize, (pos.getY(i) + half) / gSize)
      }
      uv.needsUpdate = true
      if (!craterGround) {
        craterGround = new T.Mesh(geo, groundMat)
        craterGround.position.set(0, -0.018, 0)
        craterGround.rotation.x = -Math.PI / 2
        craterGround.castShadow = false
        craterGround.receiveShadow = true
        craterGround.userData.carveFloorOnly = true
        scene.add(craterGround)
        freezeStatic(craterGround)
        newlyCreated = true
      } else {
        craterGround.geometry.dispose()
        craterGround.geometry = geo
      }
      craterKey = key
    }
    ground.visible = false
    craterGround.visible = true
    return newlyCreated ? craterGround : null
  }
  function setCraterHole(active: boolean, cx = 0, cz = -10, radius = 14.5): T.Mesh | null {
    return setCraterHoles(active ? [{ cx, cz, radius }] : [])
  }

  // Eroded desert boulders, pebbles, dry sagebrush & wind-drifted grass tufts
  const detail = group(scene)
  const stone = new T.IcosahedronGeometry(1, 1)
  // Perturb boulder vertices organically for weathered sandstone look
  const sPos = stone.attributes.position
  for (let i = 0; i < sPos.count; i++) {
    const vx = sPos.getX(i),
      vy = sPos.getY(i),
      vz = sPos.getZ(i)
    const warp = 0.82 + 0.24 * Math.sin(vx * 3.7 + vy * 2.1) * Math.cos(vz * 3.3 - vx * 1.9)
    sPos.setXYZ(i, vx * warp, vy * warp * 0.78, vz * warp)
  }
  stone.computeVertexNormals()

  const bush = new T.ConeGeometry(0.036, 1, 4)
  const shadowsGroup = group(detail)
  const stoneDummy = new T.Object3D()
  const leafDummy = new T.Object3D()
  leafDummy.rotation.order = 'YXZ'
  const boulderMatrices: number[] = []
  const boulderColors: number[] = []
  const pebbleMatrices: number[] = []
  const pebbleColors: number[] = []
  const bushMatrices: number[] = []
  const bushColors: number[] = []

  for (let i = 0; i < 3200; i++) {
    const x = (rand() - 0.5) * 55,
      z = (rand() - 0.5) * 55
    if (Math.abs(x) < 5.6 && z > 1 && z < 18) continue
    const edge = Math.abs(x) > 18 || Math.abs(z) > 19
    const r = edge ? rand() ** 3 * 1.6 + 0.03 : rand() ** 3 * 0.13 + 0.012
    const stoneHex = STONE_COLORS[i % 4]
    stoneDummy.position.set(x, r * 0.14, z)
    stoneDummy.scale.set(r * (0.9 + rand() * 0.35), r * (0.58 + rand() * 0.25), r * (0.76 + rand() * 0.32))
    stoneDummy.rotation.set(rand(), rand() * 4, rand())
    stoneDummy.updateMatrix()
    const targetMats = r > 0.25 ? boulderMatrices : pebbleMatrices
    const targetCols = r > 0.25 ? boulderColors : pebbleColors
    const me = stoneDummy.matrix.elements
    for (let k = 0; k < 16; k++) targetMats.push(me[k])
    targetCols.push(stoneHex)
    if (r > 0.42) shadow(shadowsGroup, x, z, r * 2.6, r * 2.2)
    if (i % 14 === 0 || (edge && i % 6 === 0)) {
      const size = 0.18 + rand() * 0.42
      shadow(shadowsGroup, x, z, size * 3.1, size * 2.1)
      for (let j = 0; j < 18; j++) {
        const a = rand() * 6.28
        const rad = size * (0.15 + rand() * 0.38)
        leafDummy.position.set(x + Math.sin(a) * rad, size * 0.24, z + Math.cos(a) * rad)
        leafDummy.scale.set(size * 1.25, size * (0.45 + rand() * 0.95), size * 0.85)
        leafDummy.rotation.set(0.25 + rand() * 1.15, a, 0)
        leafDummy.updateMatrix()
        const le = leafDummy.matrix.elements
        for (let k = 0; k < 16; k++) bushMatrices.push(le[k])
        bushColors.push(BUSH_COLORS[j % 4])
      }
    }
  }
  bake(shadowsGroup)
  const carvableMeshes: T.Mesh[] = [ground]
  // Clone desert detail shadow material so carving desert boulder/bush shadows never clips soldier/prop shadows
  shadowsGroup.traverse((o) => {
    if (o instanceof T.Mesh && o.material instanceof T.Material) {
      const cloned = o.material.clone()
      o.material = cloned
      carvableMeshes.push(o)
    }
  })

  const detailMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.85,
  })
  detailMat.userData.matKind = 'matte'
  enhanceBatchMaterial(detailMat, 'matte')

  const tmpColor = new T.Color()
  const buildInstancedDetail = (
    geo: T.BufferGeometry,
    matrices: number[],
    colors: number[],
    castShadow: boolean,
  ) => {
    const inst = new T.InstancedMesh(geo, detailMat, colors.length)
    const matrixArr = inst.instanceMatrix.array as Float32Array
    matrixArr.set(matrices)
    for (let i = 0; i < colors.length; i++) {
      inst.setColorAt(i, tmpColor.setHex(colors[i]))
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    inst.computeBoundingSphere()
    inst.castShadow = castShadow
    inst.receiveShadow = true
    return inst
  }

  const boulderMesh = buildInstancedDetail(stone, boulderMatrices, boulderColors, true)
  const pebbleMesh = buildInstancedDetail(stone, pebbleMatrices, pebbleColors, false)
  const bushMesh = buildInstancedDetail(bush, bushMatrices, bushColors, false)
  detail.add(boulderMesh, pebbleMesh, bushMesh)
  carvableMeshes.push(boulderMesh, pebbleMesh, bushMesh)
  freezeStatic(detail)

  // Pooled sunlit desert dust motes & ground-hugging blowing sand spindrift (1 InstancedMesh; slows in Bullet Time!)
  const moteTex = texture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255, 240, 208, 0.84)')
    g.addColorStop(0.42, 'rgba(238, 198, 146, 0.36)')
    g.addColorStop(1, 'rgba(230, 185, 130, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
  const moteMat = new T.MeshBasicMaterial({
    map: moteTex,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
  const moteGeo = new T.PlaneGeometry(1, 1)
  const moteMesh = new T.InstancedMesh(moteGeo, moteMat, MOTE_COUNT)
  moteMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  moteMesh.castShadow = moteMesh.receiveShadow = false
  moteMesh.frustumCulled = false
  const moteSeeds = new Float32Array(MOTE_COUNT * 5) // x0, y0, z0, speed, scale
  for (let i = 0; i < MOTE_COUNT; i++) {
    const base = i * 5
    moteSeeds[base] = (rand() - 0.5) * 44
    moteSeeds[base + 1] = 0.28 + rand() * 5.6
    moteSeeds[base + 2] = (rand() - 0.5) * 44
    moteSeeds[base + 3] = 0.55 + rand() * 1.25
    // Delicate sunlit floating dust motes & low sweeping desert sand spindrift wisps
    moteSeeds[base + 4] = i % 5 === 0 ? 0.44 + rand() * 0.52 : 0.042 + rand() * 0.058
  }
  scene.add(moteMesh)

  let moteHalfSpan = 22
  let dynamicSunTrack = false
  let currentShadowHalf = 28
  let moteCenterX = 0
  let moteCenterZ = 0

  function resetSunTarget() {
    sun.position.copy(SUN_POS)
    sun.target.position.set(0, 0, 0)
    sun.target.updateMatrixWorld()
    moteCenterX = 0
    moteCenterZ = 0
  }

  function updateSunFocus(focusX: number, focusZ: number) {
    if (!dynamicSunTrack) return
    if (!Number.isFinite(focusX) || !Number.isFinite(focusZ)) return
    // Snap shadow camera anchor to world-space texel increments so shadows stay razor-sharp with zero swimming!
    const mapSize = Math.max(256, sun.shadow.mapSize.x || 2048)
    const texel = (currentShadowHalf * 2) / mapSize
    const snapX = Math.round(focusX / texel) * texel
    const snapZ = Math.round(focusZ / texel) * texel
    sun.target.position.set(snapX, 0, snapZ)
    sun.position.set(snapX + SUN_POS.x, SUN_POS.y * 1.35, snapZ + SUN_POS.z)
    sun.target.updateMatrixWorld()
    moteCenterX = focusX
    moteCenterZ = focusZ
  }

  function setArenaProfile(mode: SectorId) {
    const isMission = mode !== 'sandbox'
    const isAirstrike = mode === 'airstrike'
    const isStronghold = mode === 'stronghold'
    const isFrontier = mode === 'frontier'
    const isFullOpenWorld = mode === 'openworld'
    const isOpenWorld = isStronghold || isFrontier || isFullOpenWorld
    innerCliffs.visible = !isMission
    detail.visible = !isMission
    setCraterHole(false)
    // Sector 06 replaces the flat desert plane with its own chunked sculpted heightfield terrain!
    ground.visible = !isFullOpenWorld
    dynamicSunTrack = isOpenWorld
    activeGroundSize = isFrontier ? 2460 : isStronghold ? 1640 : isAirstrike ? 520 : baseGroundSize
    const gScale = activeGroundSize / baseGroundSize
    ground.scale.set(gScale, gScale, 1)
    ground.updateMatrix()
    ground.updateMatrixWorld(true)
    const sandRep = isFrontier ? 644 : isStronghold ? 429 : isAirstrike ? 136 : 68
    if (groundMat.map) groundMat.map.repeat.set(sandRep, sandRep)
    if (groundMat.normalMap) groundMat.normalMap.repeat.set(sandRep, sandRep)
    if (groundMat.roughnessMap) groundMat.roughnessMap.repeat.set(sandRep, sandRep)
    if (isFullOpenWorld) {
      // Golden-hour Sector 06 atmosphere: richer warm contrast & crisp distant silhouettes (Sectors 01–05 untouched!)
      sun.color.setHex(0xffd7a3)
      sun.intensity = 3.55
      hemi.color.setHex(0x78b2f6)
      hemi.groundColor.setHex(0x9a5930)
      hemi.intensity = 0.58
      scene.environmentIntensity = 0.74
      if (scene.fog instanceof T.FogExp2) scene.fog.color.setHex(0xd6a97c)
    } else {
      // Restore exact baseline Sectors 01–05 desert lighting & fog
      sun.color.setHex(0xffe1b8)
      sun.intensity = 3.75
      hemi.color.setHex(0x88bfff)
      hemi.groundColor.setHex(0xc8844c)
      hemi.intensity = 0.66
      scene.environmentIntensity = 0.84
      if (scene.fog instanceof T.FogExp2) scene.fog.color.setHex(0xe2be96)
    }

    if (isFullOpenWorld) {
      // Scale distant horizon mesas cleanly beyond the ±640m playable canyon rim (min inner vertex > 650m!)
      // so zero collider-less horizon mesas can ever clip into any base or corridor!
      cliffs.scale.set(14.5, 4.0, 14.5)
      cliffs.updateMatrix()
      cliffs.updateMatrixWorld(true)
      moteHalfSpan = 72
      currentShadowHalf = 78
      if (scene.fog instanceof T.FogExp2) scene.fog.density = 0.00052
      Object.assign(sun.shadow.camera, {
        left: -78,
        right: 78,
        top: 78,
        bottom: -78,
        near: 4,
        far: 260,
      })
      updateSunFocus(0, 420)
    } else if (isFrontier) {
      cliffs.scale.set(4.95, 2.15, 4.95)
      cliffs.updateMatrix()
      cliffs.updateMatrixWorld(true)
      moteHalfSpan = 64
      currentShadowHalf = 70
      if (scene.fog instanceof T.FogExp2) scene.fog.density = 0.00145
      Object.assign(sun.shadow.camera, {
        left: -70,
        right: 70,
        top: 70,
        bottom: -70,
        near: 4,
        far: 220,
      })
      updateSunFocus(0, 140)
    } else if (isStronghold) {
      cliffs.scale.set(3.25, 1.72, 3.25)
      cliffs.updateMatrix()
      cliffs.updateMatrixWorld(true)
      moteHalfSpan = 56
      currentShadowHalf = 64
      if (scene.fog instanceof T.FogExp2) scene.fog.density = 0.0021
      Object.assign(sun.shadow.camera, {
        left: -64,
        right: 64,
        top: 64,
        bottom: -64,
        near: 4,
        far: 195,
      })
      updateSunFocus(0, 48)
    } else if (isAirstrike) {
      cliffs.scale.set(1.88, 1.28, 1.88)
      cliffs.updateMatrix()
      cliffs.updateMatrixWorld(true)
      moteHalfSpan = 48
      currentShadowHalf = 58
      if (scene.fog instanceof T.FogExp2) scene.fog.density = 0.0048
      Object.assign(sun.shadow.camera, {
        left: -58,
        right: 58,
        top: 66,
        bottom: -58,
        near: 4,
        far: 175,
      })
      resetSunTarget()
    } else {
      cliffs.scale.set(1, 1, 1)
      cliffs.updateMatrix()
      cliffs.updateMatrixWorld(true)
      moteHalfSpan = isMission ? 32 : 22
      currentShadowHalf = isMission ? 38 : 28
      if (scene.fog instanceof T.FogExp2) scene.fog.density = isMission ? 0.0074 : 0.0078
      const shadowHalf = currentShadowHalf
      Object.assign(sun.shadow.camera, {
        left: -shadowHalf,
        right: shadowHalf,
        top: shadowHalf,
        bottom: -shadowHalf,
        near: 4,
        far: isMission ? 118 : 96,
      })
      resetSunTarget()
    }
    sun.shadow.camera.updateProjectionMatrix()
  }

  function updateAtmosphere(windTime: number, camQuat?: T.Quaternion) {
    const span = moteHalfSpan * 2
    let r00 = 1,
      r10 = 0,
      r20 = 0,
      r01 = 0,
      r11 = 1,
      r21 = 0,
      r02 = 0,
      r12 = 0,
      r22 = 1
    if (camQuat) {
      const qx = camQuat.x,
        qy = camQuat.y,
        qz = camQuat.z,
        qw = camQuat.w
      const x2 = qx + qx,
        y2 = qy + qy,
        z2 = qz + qz
      const xx = qx * x2,
        xy = qx * y2,
        xz = qx * z2
      const yy = qy * y2,
        yz = qy * z2,
        zz = qz * z2
      const wx = qw * x2,
        wy = qw * y2,
        wz = qw * z2
      r00 = 1 - (yy + zz)
      r10 = xy + wz
      r20 = xz - wy
      r01 = xy - wz
      r11 = 1 - (xx + zz)
      r21 = yz + wx
      r02 = xz + wy
      r12 = yz - wx
      r22 = 1 - (xx + yy)
    }
    const arr = moteMesh.instanceMatrix.array as Float32Array
    for (let i = 0; i < MOTE_COUNT; i++) {
      const base = i * 5
      const spd = moteSeeds[base + 3]
      const isWisp = i % 5 === 0
      const rawX = moteSeeds[base] + windTime * spd * (isWisp ? 2.4 : 0.52)
      const x = moteCenterX + ((((rawX + moteHalfSpan) % span) + span) % span) - moteHalfSpan
      const rawZ = moteSeeds[base + 2] + windTime * spd * (isWisp ? 0.45 : 0.18)
      const z = moteCenterZ + ((((rawZ + moteHalfSpan) % span) + span) % span) - moteHalfSpan
      const yBase = isWisp ? 0.11 + (moteSeeds[base + 1] % 0.24) : moteSeeds[base + 1]
      const y = yBase + Math.sin(windTime * (0.9 + spd * 0.4) + i * 1.7) * (isWisp ? 0.05 : 0.28)
      const sc = moteSeeds[base + 4]
      const sx = isWisp ? sc * 3.1 : sc
      const sy = isWisp ? sc * 0.34 : sc
      const o = i * 16
      arr[o] = r00 * sx
      arr[o + 1] = r10 * sx
      arr[o + 2] = r20 * sx
      arr[o + 3] = 0
      arr[o + 4] = r01 * sy
      arr[o + 5] = r11 * sy
      arr[o + 6] = r21 * sy
      arr[o + 7] = 0
      arr[o + 8] = r02
      arr[o + 9] = r12
      arr[o + 10] = r22
      arr[o + 11] = 0
      arr[o + 12] = x
      arr[o + 13] = y
      arr[o + 14] = z
      arr[o + 15] = 1
    }
    moteMesh.instanceMatrix.needsUpdate = true
  }
  updateAtmosphere(0)

  let skyTarget: T.WebGLCubeRenderTarget | undefined
  let envTarget: T.WebGLRenderTarget | undefined

  // Physically-based Rayleigh + Mie atmospheric desert sky with multi-layered self-shadowed volumetric clouds
  // & HDR solar disc baked into a high-res HDR cubemap + PMREM IBL for photorealistic PBR reflections!
  const bakeSky = (renderer: T.WebGLRenderer, ...extraScenes: T.Scene[]) => {
    const prevSky = skyTarget
    const prevEnv = envTarget
    const sky = new T.Mesh(
      new T.SphereGeometry(180, 64, 32),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: SUN_DIR },
        },
        vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunDir;
          varying vec3 dir;

          float hash(vec2 v) {
            vec3 p = fract(vec3(v.xyx) * 0.1031);
            p += dot(p, p.yzx + 33.33);
            return fract((p.x + p.y) * p.z);
          }

          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          float fbmCloud(vec2 p) {
            float a = 0.52;
            float s = 0.0;
            mat2 rot = mat2(1.62, -1.18, 1.18, 1.62);
            for (int i = 0; i < 6; i++) {
              s += noise(p) * a;
              p = rot * p + vec2(2.3, 1.7);
              a *= 0.49;
            }
            return s;
          }

          float fbmCirrus(vec2 p) {
            float a = 0.55;
            float s = 0.0;
            mat2 rot = mat2(1.75, -0.95, 0.95, 1.75);
            for (int i = 0; i < 4; i++) {
              s += noise(p) * a;
              p = rot * p + vec2(4.1, -1.9);
              a *= 0.48;
            }
            return s;
          }

          void main() {
            vec3 d = normalize(dir);
            float h = max(0.0, d.y);
            float sunCos = max(dot(d, uSunDir), 0.0);

            // Physical Rayleigh + Mie desert atmosphere (optical air-mass curve near horizon!)
            float airMass = 1.0 / (h + 0.115);
            vec3 rayleighZenith = vec3(0.032, 0.175, 0.44);
            vec3 rayleighMid = vec3(0.18, 0.50, 0.80);
            vec3 desertHorizon = vec3(0.95, 0.80, 0.62);

            vec3 col = mix(desertHorizon, rayleighMid, smoothstep(-0.02, 0.30, h));
            col = mix(col, rayleighZenith, smoothstep(0.18, 0.88, h));

            // Dusty desert horizon haze band (strongest near eye level, warmer toward sun azimuth)
            float dustBand = exp(-h * 9.5);
            vec3 dustColor = mix(vec3(0.90, 0.76, 0.60), vec3(1.04, 0.80, 0.52), pow(sunCos, 2.0));
            col = mix(col, dustColor, dustBand * 0.72);

            // Accurate lower-hemisphere desert terrain bounce for physically grounded PMREM IBL!
            if (d.y < 0.0) {
              vec3 desertBounce = mix(vec3(0.66, 0.46, 0.30), vec3(0.42, 0.27, 0.17), 1.0 - smoothstep(-0.55, 0.0, d.y));
              col = mix(desertHorizon * 0.92, desertBounce, 1.0 - smoothstep(-0.22, 0.0, d.y));
            }

            // Henyey-Greenstein Mie forward-scattering golden aureole around the desert sun
            float g = 0.76;
            float mie = (1.0 - g * g) / pow(max(0.05, 1.0 + g * g - 2.0 * g * sunCos), 1.5);
            col += vec3(1.0, 0.76, 0.48) * (0.042 * mie + 0.20 * pow(sunCos, 4.0) + 0.46 * pow(sunCos, 28.0));

            if (d.y > 0.008) {
              // Layer 1: High-altitude silky fibrous cirrus wisps catching golden sunlight
              vec2 cUvHigh = d.xz / (h + 0.16) * vec2(1.4, 2.8) + vec2(3.4, -1.2);
              float cirrus = fbmCirrus(cUvHigh);
              float cirrusMask = smoothstep(0.58, 0.82, cirrus) * smoothstep(0.04, 0.28, h) * 0.38;
              vec3 cirrusCol = mix(vec3(0.92, 0.94, 0.98), vec3(1.08, 0.96, 0.82), pow(sunCos, 2.0));
              col = mix(col, cirrusCol, cirrusMask);

              // Layer 2: Multi-step self-shadowed volumetric desert cumulus clouds!
              vec2 p = d.xz / (h + 0.072) * 1.28;
              vec2 sunStep = uSunDir.xz / max(0.28, uSunDir.y + 0.18) * 0.11;
              float dens = fbmCloud(p * vec2(0.88, 1.38));
              // Directional self-shadow march toward sun for realistic 3D puffy cloud lighting!
              float densSun1 = fbmCloud((p + sunStep * 0.65) * vec2(0.88, 1.38));
              float densSun2 = fbmCloud((p + sunStep * 1.45) * vec2(0.88, 1.38));
              float shadowDepth = clamp((densSun1 * 0.65 + densSun2 * 0.35 - 0.46) * 2.4, 0.0, 1.0);

              float cloudAlpha = smoothstep(0.54, 0.73, dens) * smoothstep(0.015, 0.20, h) * 0.94;
              // Cool lavender-slate underside in shadow vs warm golden-ivory sunlit tops + blazing silver lining!
              vec3 cloudDark = mix(vec3(0.46, 0.53, 0.64), vec3(0.76, 0.72, 0.68), smoothstep(0.0, 0.35, h));
              vec3 cloudBright = vec3(1.04, 0.97, 0.88) + vec3(0.38, 0.24, 0.10) * pow(sunCos, 2.5);
              float litFactor = clamp(1.0 - shadowDepth * 0.78, 0.12, 1.0);
              vec3 cloudCol = mix(cloudDark, cloudBright, litFactor);
              // Powder / silver-lining forward scattering along thin sunlit cloud edges
              float edgeRim = smoothstep(0.50, 0.64, dens) * (1.0 - smoothstep(0.64, 0.78, dens));
              cloudCol += vec3(1.25, 0.96, 0.64) * edgeRim * (0.28 + 0.85 * pow(sunCos, 4.0));
              // Fade clouds gracefully into warm desert horizon haze
              cloudCol = mix(dustColor, cloudCol, smoothstep(0.01, 0.26, h));
              col = mix(col, cloudCol, cloudAlpha);
            }

            // Crisp HDR sun disc & blazing solar corona (drives specular glints & god-rays!)
            float sunDisc = smoothstep(0.99935, 0.99972, sunCos);
            col += vec3(2.2, 1.65, 1.05) * (pow(sunCos, 240.0) * 1.15 + pow(sunCos, 1600.0) * 3.4) +
                   vec3(4.5, 3.8, 2.8) * sunDisc;

            // Clamp optical path energy and convert to linear HDR for WebGLCubeRenderTarget
            float _am = airMass * 0.0;
            gl_FragColor = vec4(pow(max(col + _am, 0.0), vec3(2.2)), 1.0);
          }
        `,
      }),
    )
    const caps = renderer.capabilities
    const gl = renderer.getContext()
    const useHalfFloat =
      caps.isWebGL2 &&
      (renderer.extensions.has('EXT_color_buffer_float') ||
        renderer.extensions.has('EXT_color_buffer_half_float'))
    const skyHiRes = hiRes && !isSoftwareRenderMode()
    const maxCube =
      Number.isFinite(caps.maxCubemapSize) && caps.maxCubemapSize > 0 ? caps.maxCubemapSize : 1024
    const clampedCube = Math.min(skyHiRes ? 1024 : 512, maxCube)
    const cubeRes = Math.max(64, 1 << Math.floor(Math.log2(Math.max(64, clampedCube))))

    const target = new T.WebGLCubeRenderTarget(cubeRes, {
      type: useHalfFloat ? T.HalfFloatType : T.UnsignedByteType,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      colorSpace: T.LinearSRGBColorSpace,
      depthBuffer: false,
    })
    const dome = new T.Scene()
    dome.add(sky)
    const camera = new T.CubeCamera(0.1, 220, target)
    camera.update(renderer, dome)
    scene.background = target.texture

    let env: T.WebGLRenderTarget | undefined
    if (useHalfFloat) {
      const maxTex =
        Number.isFinite(caps.maxTextureSize) && caps.maxTextureSize > 0 ? caps.maxTextureSize : 2048
      let maxRb = maxTex
      try {
        const rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
        if (typeof rb === 'number' && Number.isFinite(rb) && rb > 0) maxRb = rb
      } catch {}
      const maxPmrem = Math.max(16, Math.floor(Math.min(maxTex, maxRb) / 4))
      const pmremSize = Math.max(16, 1 << Math.floor(Math.log2(Math.min(256, maxPmrem))))

      const pmrem = new T.PMREMGenerator(renderer)
      env = pmrem.fromScene(dome, 0, 0.1, 220, { size: pmremSize })
      pmrem.dispose()

      scene.environment = env.texture
      for (const extra of extraScenes) {
        extra.environment = env.texture
      }
    } else {
      scene.environment = null
      for (const extra of extraScenes) {
        extra.environment = null
      }
    }

    skyTarget = target
    envTarget = env
    prevSky?.dispose()
    prevEnv?.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
  }

  return {
    bakeSky,
    updateAtmosphere,
    updateSunFocus,
    setArenaProfile,
    setCraterHole,
    setCraterHoles,
    syncShadowMap,
    groundMat,
    carvableMeshes,
  }
}
