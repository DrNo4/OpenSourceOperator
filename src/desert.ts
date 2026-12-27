import * as T from 'three'
import { V, bake, group, mesh, random, shadow, surface, texture } from './art'
import type { SectorId } from './sector'

const SUN_POS = new V(-34, 30, 14)
const SUN_DIR = SUN_POS.clone().normalize()

const MOTE_COUNT = 140
const _moteDummy = new T.Object3D()

export function desert(scene: T.Scene) {
  const rand = random(4823)

  // Calibrated golden-afternoon desert key light aligned with sky shader sun & PMREM IBL
  const sun = new T.DirectionalLight(0xffdfb4, 3.5)
  sun.position.copy(SUN_POS)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 4, far: 96 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.028
  sun.shadow.radius = 2.4

  // Cool azure zenith sky fill + warm ochre sand bounce + subtle cool rim counter-fill
  const hemi = new T.HemisphereLight(0x9bcaff, 0xc98c58, 0.72)
  const rim = new T.DirectionalLight(0x9bc4f0, 0.36)
  rim.position.set(26, 18, -22)

  scene.add(sun, hemi, rim)
  scene.fog = new T.FogExp2(0xe4c49e, 0.0088)
  scene.environmentIntensity = 0.76

  const rock = surface(0xffffff, 'sand', 3, 2)
  rock.vertexColors = true
  rock.roughness = 1
  rock.metalness = 0.02
  const cliffs = group(scene)
  const innerCliffs = group(scene)
  function mesa(parent: T.Group, x: number, z: number, r: number, height: number) {
    const geo = new T.BufferGeometry()
    const pos: number[] = [],
      colors: number[] = [],
      uv: number[] = [],
      idx: number[] = []
    const count = 20
    const phase = rand() * 6.28
    const contour = Array.from({ length: count }, () => 0.87 + rand() * 0.21)
    const rings = [
      0, 0.19, 0.25, 0.28, 0.42, 0.45, 0.49, 0.67, 0.69, 0.7, 0.83, 0.855, 0.88, 0.95, 0.98, 1, 1,
    ]
    const radii = [
      1.48, 1.14, 1.1, 0.99, 0.96, 0.98, 0.93, 0.88, 0.89, 0.82, 0.8, 0.82, 0.77, 0.75, 0.68, 0.59, 0,
    ]
    const palette = [
      0x9d5236, 0xc46d45, 0xc3774e, 0xa85b3c, 0xc97c51, 0xc07249, 0xad6444, 0x974b30, 0xbc6a44, 0xe89b66,
      0xc9774d, 0xc47b53, 0xd4855b, 0xae6644, 0xd48c5d, 0xeaa371, 0xeaa371,
    ]
    const tone = 0.86 + 0.24 * rand()
    rings.forEach((level, j) => {
      const color = new T.Color(palette[j]).multiplyScalar(tone)
      for (let i = 0; i <= count; i++) {
        const a = (i * Math.PI * 2) / count
        const b = contour[i % count]
        const rr =
          r * radii[j] * (b + 0.045 * Math.sin(a * 6 + level * 8) + 0.05 * Math.sin(a + phase + level * 4))
        const y = level * (height + 3) + Math.sin(a + phase + level * 2) * 0.036 * height + (b - 1) * r * 0.35
        const curve = (v: number) => Math.sign(v) * Math.abs(v) ** 0.68
        pos.push(x + curve(Math.cos(a)) * rr, y - 3, z + curve(Math.sin(a)) * rr * 0.83)
        const c = color.clone().multiplyScalar(0.9 + 0.13 * rand())
        colors.push(c.r, c.g, c.b)
        uv.push((i / count) * r * 0.4, y * 0.13)
        const k = pos.length / 3 - 1
        if (i && j) idx.push(k - count - 2, k - 1, k, k - count - 2, k, k - count - 1)
      }
    })
    geo.setIndex(idx)
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    const flat = geo.toNonIndexed()
    flat.computeVertexNormals()
    mesh(parent, flat, rock)
  }
  for (let i = 0; i < 68; i++) {
    const a = i * 2.4,
      d = 49 + rand() * 43
    mesa(cliffs, Math.cos(a) * d, Math.sin(a) * d, 6 + rand() * 16, 6 + rand() * 22)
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

  const groundMat = surface(0xe2b17c, 'sand', 68, 68)
  const groundSize = 260
  const ground = mesh(scene, new T.PlaneGeometry(groundSize, groundSize), groundMat, 0, -0.018, 0)
  ground.rotation.x = -Math.PI / 2
  ground.castShadow = false

  // Optional perforated desert plane used when a base is cratered below ground level (identical PBR sand UVs!)
  let craterGround: T.Mesh | null = null
  let craterKey = ''
  function setCraterHole(active: boolean, cx = 0, cz = -10, radius = 14.5) {
    if (!active) {
      ground.visible = true
      if (craterGround) craterGround.visible = false
      return
    }
    const key = `${cx.toFixed(1)},${cz.toFixed(1)},${radius.toFixed(1)}`
    if (!craterGround || craterKey !== key) {
      if (craterGround) {
        scene.remove(craterGround)
        craterGround.geometry.dispose()
      }
      const half = groundSize * 0.5
      const shape = new T.Shape()
      shape.moveTo(-half, -half)
      shape.lineTo(half, -half)
      shape.lineTo(half, half)
      shape.lineTo(-half, half)
      shape.closePath()
      const hole = new T.Path()
      // Plane rotated by -PI/2 around X maps local (x, y, 0) -> world (x, 0, -y), so world z = cz => local y = -cz!
      hole.absarc(cx, -cz, radius, 0, Math.PI * 2, true)
      shape.holes.push(hole)
      const geo = new T.ShapeGeometry(shape, 36)
      const pos = geo.attributes.position
      const uv = geo.attributes.uv
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + half) / groundSize, (pos.getY(i) + half) / groundSize)
      }
      uv.needsUpdate = true
      craterGround = new T.Mesh(geo, groundMat)
      craterGround.position.set(0, -0.018, 0)
      craterGround.rotation.x = -Math.PI / 2
      craterGround.castShadow = false
      craterGround.receiveShadow = true
      scene.add(craterGround)
      craterKey = key
    }
    ground.visible = false
    craterGround.visible = true
  }

  const detail = group(scene)
  const stone = new T.DodecahedronGeometry(1)
  const bush = new T.ConeGeometry(0.045, 1, 3)
  for (let i = 0; i < 3200; i++) {
    const x = (rand() - 0.5) * 55,
      z = (rand() - 0.5) * 55
    if (Math.abs(x) < 5.6 && z > 1 && z < 18) continue
    const edge = Math.abs(x) > 18 || Math.abs(z) > 19
    const r = edge ? rand() ** 3 * 1.6 + 0.03 : rand() ** 3 * 0.13 + 0.012
    const m = mesh(detail, stone, [0xc88a5d, 0xa36645, 0xc37b4d, 0xe3af7a][i % 4], x, 0, z)
    m.scale.set(r, r * 0.72, r * 0.83)
    m.rotation.set(rand(), rand() * 4, rand())
    if (i % 14 === 0 || (edge && i % 6 === 0)) {
      const size = 0.18 + rand() * 0.4
      shadow(detail, x, z, size * 3, size * 2)
      for (let j = 0; j < 15; j++) {
        const a = rand() * 6.28
        const leaf = mesh(
          detail,
          bush,
          [0x9d8a48, 0xb59150, 0x766e39, 0xcfa965][j % 4],
          x + Math.sin(a) * size * 0.42,
          size * 0.26,
          z + Math.cos(a) * size * 0.42,
        )
        leaf.scale.set(size * 1.5, size * (0.4 + rand()), size)
        leaf.rotation.order = 'YXZ'
        leaf.rotation.y = a
        leaf.rotation.x = rand() * 1.25
      }
    }
  }
  bake(detail)

  // Pooled sunlit desert dust motes & blowing sand wisps (1 InstancedMesh total; slows in Bullet Time!)
  const moteTex = texture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255, 236, 200, 0.78)')
    g.addColorStop(0.45, 'rgba(238, 198, 146, 0.34)')
    g.addColorStop(1, 'rgba(230, 185, 130, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
  const moteMat = new T.MeshBasicMaterial({
    map: moteTex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const moteGeo = new T.PlaneGeometry(1, 1)
  const moteMesh = new T.InstancedMesh(moteGeo, moteMat, MOTE_COUNT)
  moteMesh.castShadow = moteMesh.receiveShadow = false
  moteMesh.frustumCulled = false
  const moteSeeds = new Float32Array(MOTE_COUNT * 5) // x0, y0, z0, speed, scale
  for (let i = 0; i < MOTE_COUNT; i++) {
    const base = i * 5
    moteSeeds[base] = (rand() - 0.5) * 40
    moteSeeds[base + 1] = 0.35 + rand() * 5.2
    moteSeeds[base + 2] = (rand() - 0.5) * 40
    moteSeeds[base + 3] = 0.55 + rand() * 1.15
    // Delicate floating dust motes & subtle ground-hugging blowing desert sand wisps
    moteSeeds[base + 4] = i % 6 === 0 ? 0.38 + rand() * 0.42 : 0.045 + rand() * 0.06
  }
  scene.add(moteMesh)

  let moteHalfSpan = 20

  function setArenaProfile(mode: SectorId) {
    const isMission = mode !== 'sandbox'
    const isAirstrike = mode === 'airstrike'
    innerCliffs.visible = !isMission
    detail.visible = !isMission
    setCraterHole(false)
    if (isAirstrike) {
      cliffs.scale.set(1.88, 1.28, 1.88)
      moteHalfSpan = 48
      if (scene.fog instanceof T.FogExp2) scene.fog.density = 0.0052
      Object.assign(sun.shadow.camera, {
        left: -58,
        right: 58,
        top: 66,
        bottom: -58,
        near: 4,
        far: 175,
      })
    } else {
      cliffs.scale.set(1, 1, 1)
      moteHalfSpan = isMission ? 32 : 20
      if (scene.fog instanceof T.FogExp2) scene.fog.density = isMission ? 0.0082 : 0.0088
      const shadowHalf = isMission ? 38 : 28
      Object.assign(sun.shadow.camera, {
        left: -shadowHalf,
        right: shadowHalf,
        top: shadowHalf,
        bottom: -shadowHalf,
        near: 4,
        far: isMission ? 118 : 96,
      })
    }
    sun.shadow.camera.updateProjectionMatrix()
  }

  function updateAtmosphere(windTime: number, camQuat?: T.Quaternion) {
    const span = moteHalfSpan * 2
    for (let i = 0; i < MOTE_COUNT; i++) {
      const base = i * 5
      const spd = moteSeeds[base + 3]
      const isWisp = i % 6 === 0
      const rawX = moteSeeds[base] + windTime * spd * (isWisp ? 2.2 : 0.48)
      const x = ((((rawX + moteHalfSpan) % span) + span) % span) - moteHalfSpan
      const rawZ = moteSeeds[base + 2] + windTime * spd * (isWisp ? 0.42 : 0.16)
      const z = ((((rawZ + moteHalfSpan) % span) + span) % span) - moteHalfSpan
      const yBase = isWisp ? 0.12 + (moteSeeds[base + 1] % 0.22) : moteSeeds[base + 1]
      const y = yBase + Math.sin(windTime * (0.9 + spd * 0.4) + i * 1.7) * (isWisp ? 0.05 : 0.28)
      const sc = moteSeeds[base + 4]
      _moteDummy.position.set(x, y, z)
      if (camQuat) _moteDummy.quaternion.copy(camQuat)
      else _moteDummy.rotation.set(0, 0, 0)
      _moteDummy.scale.set(isWisp ? sc * 2.8 : sc, isWisp ? sc * 0.36 : sc, 1)
      _moteDummy.updateMatrix()
      moteMesh.setMatrixAt(i, _moteDummy.matrix)
    }
    moteMesh.instanceMatrix.needsUpdate = true
  }
  updateAtmosphere(0)

  let skyTarget: T.WebGLCubeRenderTarget | undefined
  let envTarget: T.WebGLRenderTarget | undefined

  // Render the physical desert sky into a cubemap & prefilter it via PMREM for real PBR sky IBL!
  const bakeSky = (renderer: T.WebGLRenderer, ...extraScenes: T.Scene[]) => {
    const prevSky = skyTarget
    const prevEnv = envTarget
    const sky = new T.Mesh(
      new T.SphereGeometry(180, 48, 24),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: SUN_DIR },
        },
        vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 dir;
      float hash(vec2 v){vec3 p=fract(vec3(v.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float cloud(vec2 p){
        float a=.52,s=0.;
        for(int i=0;i<7;i++){s+=noise(p)*a;p=mat2(1.6,-1.2,1.2,1.6)*p+2.3;a*=.5;}
        return s;
      }
      void main(){
        vec3 d=normalize(dir);
        float h=max(0.,d.y);
        float s=max(dot(d,uSunDir),0.);
        // Physical desert sky gradient: dusty ochre horizon -> azure mid-sky -> deep cobalt zenith
        vec3 horizon=vec3(.96,.83,.66);
        vec3 midSky=vec3(.24,.58,.84);
        vec3 zenith=vec3(.04,.22,.49);
        vec3 col=mix(horizon,midSky,smoothstep(-.04,.34,h));
        col=mix(col,zenith,smoothstep(.22,.92,h));
        // Warm desert dust ground bounce below horizon (crucial for accurate PMREM lower-hemisphere IBL!)
        if(d.y<0.){
          col=mix(horizon,vec3(.56,.36,.22),smoothstep(0.,-.45,d.y));
        }
        // Subtle Mie scattering band toward the sun
        col+=vec3(1.,.74,.44)*(.26*pow(s,4.)+.48*pow(s,36.));
        // Volumetric-feel backlit desert clouds with silver lining
        if(d.y>0.01){
          vec2 p=d.xz/(h+.055)*1.42;
          float g=cloud(p*vec2(.84,1.6));
          float cMask=smoothstep(.55,.74,g)*smoothstep(0.,.22,h)*.92;
          float cRim=smoothstep(.52,.66,g)*pow(s,3.)*.55;
          vec3 cShadow=mix(vec3(.68,.72,.78),vec3(.88,.84,.78),smoothstep(.0,.4,h));
          vec3 cLit=vec3(1.,.96,.88)+vec3(.35,.22,.08)*pow(s,2.);
          vec3 cCol=mix(cShadow,cLit,smoothstep(.56,.72,g))+vec3(1.,.86,.62)*cRim;
          col=mix(col,cCol,cMask);
        }
        // HDR sun disc & corona for realistic bloom and specular highlights
        col+=vec3(1.8,1.35,.85)*(pow(s,320.)*1.2+pow(s,1600.)*3.2);
        gl_FragColor=vec4(pow(max(col,0.),vec3(2.2)),1.);
      }`,
      }),
    )
    const useHalfFloat =
      renderer.capabilities.isWebGL2 &&
      (!!renderer.extensions.get('EXT_color_buffer_float') ||
        !!renderer.extensions.get('EXT_color_buffer_half_float'))
    const target = new T.WebGLCubeRenderTarget(768, {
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

    const pmrem = new T.PMREMGenerator(renderer)
    pmrem.compileCubemapShader()
    const env = pmrem.fromCubemap(target.texture)
    pmrem.dispose()

    scene.environment = env.texture
    for (const extra of extraScenes) {
      extra.environment = env.texture
    }

    skyTarget = target
    envTarget = env
    prevSky?.dispose()
    prevEnv?.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
  }

  return { bakeSky, updateAtmosphere, setArenaProfile, setCraterHole }
}
