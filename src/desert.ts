import * as T from 'three'
import { bake, group, mesh, random, shadow, surface } from './art'

export function desert(scene: T.Scene) {
  const rand = random(4823)
  const sun = new T.DirectionalLight(0xffe4c7, 3.08)
  sun.position.set(-33, 32, 19)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -33, right: 33, top: 33, bottom: -33, near: 0.5, far: 100 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.022
  sun.shadow.radius = 2
  scene.add(sun, new T.HemisphereLight(0xc9e4ff, 0xffd2be, 1.55))
  scene.fog = new T.FogExp2(0xffe2c4, 0.0103)
  const rock = surface(0xffffff, 'sand', 3, 2)
  rock.vertexColors = true
  const cliffs = group(scene)
  function mesa(x: number, z: number, r: number, height: number) {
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
      0xb56442, 0xd97d51, 0xd68659, 0xc06b49, 0xdd8d5d, 0xd58356, 0xc37551, 0xad583a, 0xd17a50, 0xffad74,
      0xde8759, 0xd88a5f, 0xe79568, 0xc27650, 0xe79c6a, 0xfdb580, 0xfdb580,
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
    mesh(cliffs, flat, rock)
  }
  for (let i = 0; i < 68; i++) {
    const a = i * 2.4,
      d = 49 + rand() * 43
    mesa(Math.cos(a) * d, Math.sin(a) * d, 6 + rand() * 16, 6 + rand() * 22)
  }
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4,
      d = 35 + rand() * 10
    mesa(Math.cos(a) * d, Math.sin(a) * d, 4 + rand() * 6, 3 + rand() * 7)
  }
  mesa(-27, -25, 9, 16)
  mesa(-23, -24, 5, 13)
  mesa(-20, -21, 4, 10)
  mesa(30, -20, 9, 14)
  mesa(26, -18, 6, 11)
  mesa(22, -16, 4, 8)
  bake(cliffs)
  cliffs.children.forEach((m) => (m.castShadow = false))

  const ground = mesh(scene, new T.PlaneGeometry(190, 190), surface(0xf4bf87, 'sand', 50, 50), 0, -0.018, 0)
  ground.rotation.x = -Math.PI / 2
  ground.castShadow = false
  const detail = group(scene)
  const stone = new T.DodecahedronGeometry(1)
  const bush = new T.ConeGeometry(0.045, 1, 3)
  for (let i = 0; i < 3200; i++) {
    const x = (rand() - 0.5) * 55,
      z = (rand() - 0.5) * 55
    if (Math.abs(x) < 5.6 && z > 1 && z < 18) continue
    const edge = Math.abs(x) > 18 || Math.abs(z) > 19
    const r = edge ? rand() ** 3 * 1.6 + 0.03 : rand() ** 3 * 0.13 + 0.012
    const m = mesh(detail, stone, [0xd9996b, 0xb4734f, 0xd58956, 0xf7c18a][i % 4], x, 0, z)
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
          [0xb09b53, 0xc9a35b, 0x867d41, 0xe4bd75][j % 4],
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
  let skyTarget: T.WebGLCubeRenderTarget | undefined
  // Render the sky into a cubemap (also re-invoked after WebGL context restoration).
  return (renderer: T.WebGLRenderer) => {
    const prevTarget = skyTarget
    const sky = new T.Mesh(
      new T.SphereGeometry(180, 48, 24),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `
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
        float s=max(dot(d,normalize(vec3(-.84,.64,-.68))),0.);
        vec3 col=mix(vec3(1.,.87,.69),vec3(.27,.64,.86),smoothstep(-.06,.38,h));
        col=mix(col,vec3(.045,.29,.57),smoothstep(.24,.95,h));
        vec2 p=d.xz/(h+.04)*1.45;
        float g=cloud(p*vec2(.84,1.6));
        col=mix(col,mix(vec3(.91,.9,.86),vec3(1.),smoothstep(.56,.69,g)),
          smoothstep(.56,.75,g)*smoothstep(.0,.25,h)*.94);
        col+=vec3(1.,.77,.48)*(.29*pow(s,5.)+.6*pow(s,70.)+1.1*pow(s,1200.));
        gl_FragColor=vec4(pow(col,vec3(2.2)),1.);
      }`,
      }),
    )
    const target = new T.WebGLCubeRenderTarget(768, {
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      colorSpace: T.SRGBColorSpace,
      depthBuffer: false,
    })
    const dome = new T.Scene()
    dome.add(sky)
    const camera = new T.CubeCamera(0.1, 220, target)
    camera.update(renderer, dome)
    scene.background = target.texture
    skyTarget = target
    prevTarget?.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
  }
}
