import * as T from 'three'

export type PostFXParams = {
  time: number
  bulletTime: number
  damage: number
  lowHealth: number
  suppression: number
  shake: number
  flash: number
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const THRESHOLD_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;

void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(c * clamp(contrib, 0.0, 4.0), 1.0);
}
`

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uDir;
varying vec2 vUv;

void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
  sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}
`

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform float uTime;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uBulletTime;
uniform float uDamage;
uniform float uLowHealth;
uniform float uSuppression;
uniform float uAberration;
varying vec2 vUv;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 centered = vUv - 0.5;
  float dist2 = dot(centered, centered);

  // Subtle dynamic radial chromatic aberration during Bullet Time, blasts, and near-miss suppression
  vec3 hdr;
  if (uAberration > 0.0001) {
    vec2 shift = centered * uAberration * (0.4 + dist2 * 2.4);
    hdr.r = texture2D(tDiffuse, vUv + shift).r;
    hdr.g = texture2D(tDiffuse, vUv).g;
    hdr.b = texture2D(tDiffuse, vUv - shift).b;
  } else {
    hdr = texture2D(tDiffuse, vUv).rgb;
  }

  vec3 bloom = texture2D(tBloom, vUv).rgb;
  hdr += bloom * uBloomStrength;
  hdr *= uExposure;

  // ACES Filmic tone mapping
  vec3 col = acesFilm(hdr);

  // Modern tactical cinema split-tone & micro contrast
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // Subtle cool steel shadow lift & golden desert sunlit highlights
  vec3 shadows = mix(vec3(0.95, 0.99, 1.05), vec3(1.0), smoothstep(0.05, 0.48, luma));
  vec3 highs = mix(vec3(1.0), vec3(1.03, 1.0, 0.95), smoothstep(0.45, 0.95, luma));
  col *= shadows * highs;
  // Gentle S-curve contrast punch
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.16);

  // Bullet Time cool-focus grade (crisp hyper-clarity, slightly muted ambient so glowing vitals & tracers pop)
  if (uBulletTime > 0.001) {
    vec3 btCol = mix(vec3(luma), col, 0.72) * vec3(0.90, 0.99, 1.12);
    col = mix(col, btCol, uBulletTime * 0.55);
  }

  // Adrenaline / low-health & damage edge desaturation
  float stress = clamp(uLowHealth * 0.75 + uDamage * 0.8, 0.0, 1.0);
  if (stress > 0.001) {
    float edge = smoothstep(0.12, 0.62, dist2);
    vec3 desat = mix(col, vec3(luma) * vec3(1.08, 0.84, 0.82), edge * stress * 0.75);
    col = mix(col, desat, 0.85);
  }

  // Cinematic optical vignette + near-miss suppression peripheral tighten
  float vigBase = 0.24 + uBulletTime * 0.16 + uSuppression * 0.34;
  float vig = 1.0 - smoothstep(0.22, 0.92, dist2 * (1.2 + vigBase * 1.4)) * vigBase;
  col *= vig;

  // Ultra-subtle film grain to eliminate gradient banding in desert sky & fog
  float grain = (hash12(vUv * 960.0 + fract(uTime * 17.3) * 100.0) - 0.5) * (0.014 + uBulletTime * 0.01);
  col = clamp(col + grain, 0.0, 1.0);

  // Output sRGB encoding
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}
`

function detectSoftwareRenderer(renderer: T.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const str = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : ''
    return /swiftshader|llvmpipe|software|mesa offscreen/i.test(str)
  } catch {
    return false
  }
}

export class PostFX {
  private quadScene = new T.Scene()
  private quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quadGeo = new T.PlaneGeometry(2, 2)
  private quad: T.Mesh
  private threshMat: T.ShaderMaterial
  private blurMat: T.ShaderMaterial
  private compMat: T.ShaderMaterial
  private sceneTarget!: T.WebGLRenderTarget
  private bloomA!: T.WebGLRenderTarget
  private bloomB!: T.WebGLRenderTarget
  private width = 1
  private height = 1
  private isSoftware = false
  private useHalfFloat = false
  private maxTargetSize = 4096
  private maxFormatSamples = 4

  constructor(private renderer: T.WebGLRenderer) {
    this.refreshCapabilities()

    this.threshMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 1.08 },
        uKnee: { value: 0.42 },
      },
      vertexShader: VERT,
      fragmentShader: THRESHOLD_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.blurMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new T.Vector2(1, 0) },
      },
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.compMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tBloom: { value: null },
        uTime: { value: 0 },
        uExposure: { value: 1.06 },
        uBloomStrength: { value: 0.34 },
        uBulletTime: { value: 0 },
        uDamage: { value: 0 },
        uLowHealth: { value: 0 },
        uSuppression: { value: 0 },
        uAberration: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.quad = new T.Mesh(this.quadGeo, this.compMat)
    this.quad.frustumCulled = false
    this.quadScene.add(this.quad)
    this.allocateTargets(1, 1)
  }

  refreshCapabilities() {
    const gl = this.renderer.getContext()
    if (gl.isContextLost()) return
    this.isSoftware = detectSoftwareRenderer(this.renderer)
    const caps = this.renderer.capabilities
    this.useHalfFloat =
      caps.isWebGL2 &&
      (!!this.renderer.extensions.get('EXT_color_buffer_float') ||
        !!this.renderer.extensions.get('EXT_color_buffer_half_float'))
    const maxTex =
      Number.isFinite(caps.maxTextureSize) && caps.maxTextureSize > 0 ? caps.maxTextureSize : 4096
    let maxRb = maxTex
    try {
      const rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
      if (typeof rb === 'number' && Number.isFinite(rb) && rb > 0) maxRb = rb
    } catch {}
    this.maxTargetSize = Math.max(2, Math.floor(Math.min(maxTex, maxRb)))
    const maxSamples = Number.isFinite(caps.maxSamples) ? Math.max(0, caps.maxSamples) : 0
    let formatSamples = maxSamples
    if (caps.isWebGL2 && typeof (gl as WebGL2RenderingContext).getInternalformatParameter === 'function') {
      try {
        const gl2 = gl as WebGL2RenderingContext
        const internalFormat = this.useHalfFloat ? gl2.RGBA16F : gl2.RGBA8
        const supported = gl2.getInternalformatParameter(gl2.RENDERBUFFER, internalFormat, gl2.SAMPLES)
        if (supported && typeof supported.length === 'number') {
          let best = 0
          for (let i = 0; i < supported.length; i++) {
            const s = supported[i]
            if (Number.isFinite(s) && s > best) best = s
          }
          formatSamples = best
        }
      } catch {}
    }
    this.maxFormatSamples = formatSamples
  }

  getMaxTargetSize(): number {
    return this.maxTargetSize
  }

  private allocateTargets(w: number, h: number) {
    this.sceneTarget?.dispose()
    this.bloomA?.dispose()
    this.bloomB?.dispose()

    const type = this.useHalfFloat ? T.HalfFloatType : T.UnsignedByteType
    const caps = this.renderer.capabilities
    const maxSamples = Number.isFinite(caps.maxSamples) ? caps.maxSamples : 0
    const samples =
      !this.isSoftware && caps.isWebGL2 ? Math.min(4, Math.max(0, maxSamples), this.maxFormatSamples) : 0
    this.sceneTarget = new T.WebGLRenderTarget(w, h, {
      type,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      resolveDepthBuffer: false,
      resolveStencilBuffer: false,
      samples,
    })

    const bw = Math.max(2, Math.floor(w * (this.isSoftware ? 0.18 : 0.35)))
    const bh = Math.max(2, Math.floor(h * (this.isSoftware ? 0.18 : 0.35)))
    const bloomOpts: T.RenderTargetOptions = {
      type,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    }
    this.bloomA = new T.WebGLRenderTarget(bw, bh, bloomOpts)
    this.bloomB = new T.WebGLRenderTarget(bw, bh, bloomOpts)
  }

  resize(cssWidth: number, cssHeight: number, pixelRatio: number, force = false) {
    const safeW = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 1
    const safeH = Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 1
    const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1
    const rawW = safeW * safeRatio
    const rawH = safeH * safeRatio
    const limit = this.maxTargetSize
    const maxRaw = Math.max(rawW, rawH)
    const scale = maxRaw > limit ? limit / maxRaw : 1
    const w = Math.min(limit, Math.max(2, Math.round(rawW * scale)))
    const h = Math.min(limit, Math.max(2, Math.round(rawH * scale)))
    if (!force && w === this.width && h === this.height && this.sceneTarget) return
    this.width = w
    this.height = h
    this.allocateTargets(w, h)
  }

  recreate() {
    this.refreshCapabilities()
    const limit = this.maxTargetSize
    const curW = Math.max(2, this.width)
    const curH = Math.max(2, this.height)
    const maxCur = Math.max(curW, curH)
    const scale = maxCur > limit ? limit / maxCur : 1
    this.width = Math.min(limit, Math.max(2, Math.round(curW * scale)))
    this.height = Math.min(limit, Math.max(2, Math.round(curH * scale)))
    this.allocateTargets(this.width, this.height)
  }

  render(
    worldScene: T.Scene,
    worldCamera: T.Camera,
    viewScene: T.Scene | null,
    viewCamera: T.Camera | null,
    params: PostFXParams,
  ) {
    const r = this.renderer
    const prevAutoClear = r.autoClear
    r.autoClear = false

    // 1. Render world scene + depth-cleared first-person viewmodel into HDR render target
    r.setRenderTarget(this.sceneTarget)
    r.clear(true, true, false)
    r.render(worldScene, worldCamera)
    if (viewScene && viewCamera) {
      r.clearDepth()
      r.render(viewScene, viewCamera)
    }

    // 2. Threshold HDR highlights -> quarter/third-res bloom buffer
    this.threshMat.uniforms.tDiffuse.value = this.sceneTarget.texture
    this.quad.material = this.threshMat
    r.setRenderTarget(this.bloomA)
    r.render(this.quadScene, this.quadCam)

    // 3. Separable Gaussian bloom blur (2 passes on real GPU, 1 pass on software renderer)
    const invW = 1 / this.bloomA.width
    const invH = 1 / this.bloomA.height
    const passes = this.isSoftware ? 1 : 2
    this.quad.material = this.blurMat
    for (let p = 0; p < passes; p++) {
      const spread = 1 + p * 0.9
      this.blurMat.uniforms.tDiffuse.value = this.bloomA.texture
      this.blurMat.uniforms.uDir.value.set(invW * spread, 0)
      r.setRenderTarget(this.bloomB)
      r.render(this.quadScene, this.quadCam)

      this.blurMat.uniforms.tDiffuse.value = this.bloomB.texture
      this.blurMat.uniforms.uDir.value.set(0, invH * spread)
      r.setRenderTarget(this.bloomA)
      r.render(this.quadScene, this.quadCam)
    }

    // 4. Filmic ACES composite + bloom + chromatic aberration + dynamic combat color grading -> screen
    const u = this.compMat.uniforms
    u.tDiffuse.value = this.sceneTarget.texture
    u.tBloom.value = this.bloomA.texture
    u.uTime.value = params.time
    u.uExposure.value = 1.06 + params.flash * 0.16
    u.uBloomStrength.value = 0.34 + params.bulletTime * 0.12 + params.flash * 0.28
    u.uBulletTime.value = params.bulletTime
    u.uDamage.value = Math.min(1, params.damage * 2.2)
    u.uLowHealth.value = params.lowHealth
    u.uSuppression.value = params.suppression
    u.uAberration.value =
      params.bulletTime * 0.0022 + params.shake * 0.0048 + params.suppression * 0.0028 + params.flash * 0.003

    this.quad.material = this.compMat
    r.setRenderTarget(null)
    r.render(this.quadScene, this.quadCam)
    r.autoClear = prevAutoClear
  }

  dispose() {
    this.sceneTarget?.dispose()
    this.bloomA?.dispose()
    this.bloomB?.dispose()
    this.quadGeo.dispose()
    this.threshMat.dispose()
    this.blurMat.dispose()
    this.compMat.dispose()
  }
}
