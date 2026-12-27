import * as T from 'three'
import { SUN_DIRECTION } from './shaders'

export type PostFXParams = {
  time: number
  bulletTime: number
  damage: number
  lowHealth: number
  suppression: number
  shake: number
  flash: number
  lensBlood?: number
  lensBloodSeed?: number
  lensBloodSlide?: number
  lensDust?: number
  outdoor?: number
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

// Half-res Ground-Truth Ambient Occlusion (GTAO) + Screen-Space Directional Sun Contact Shadows!
const GTAO_CONTACT_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform vec2 uProjParams; // (tanHalfFov * aspect, tanHalfFov)
uniform float uNear;
uniform float uFar;
uniform vec3 uSunDirView;
varying vec2 vUv;

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(1e-4, uFar + uNear - z * (uFar - uNear));
}

vec3 viewPosFromDepth(vec2 uv, float linZ) {
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3(ndc * uProjParams * linZ, -linZ);
}

float interleavedGradientNoise(vec2 p) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(p, magic.xy)));
}

void main() {
  float rawD = texture2D(tDepth, vUv).r;
  if (rawD >= 0.9997) {
    gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
    return;
  }

  float zC = linearizeDepth(rawD);
  vec3 P = viewPosFromDepth(vUv, zC);

  // Edge-preserving view-space normal reconstruction (minimum depth-delta neighbor avoids silhouette halos!)
  float zL = linearizeDepth(texture2D(tDepth, vUv - vec2(uTexel.x, 0.0)).r);
  float zR = linearizeDepth(texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).r);
  float zD = linearizeDepth(texture2D(tDepth, vUv - vec2(0.0, uTexel.y)).r);
  float zU = linearizeDepth(texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).r);

  vec3 dPdx = abs(zR - zC) < abs(zC - zL)
    ? viewPosFromDepth(vUv + vec2(uTexel.x, 0.0), zR) - P
    : P - viewPosFromDepth(vUv - vec2(uTexel.x, 0.0), zL);
  vec3 dPdy = abs(zU - zC) < abs(zC - zD)
    ? viewPosFromDepth(vUv + vec2(0.0, uTexel.y), zU) - P
    : P - viewPosFromDepth(vUv - vec2(0.0, uTexel.y), zD);
  vec3 N = normalize(cross(dPdx, dPdy));

  // Fade GTAO smoothly in deep distance (>52m) so distant mesas stay clean
  float distFade = 1.0 - smoothstep(34.0, 68.0, zC);
  float ao = 1.0;

  if (distFade > 0.01) {
    float radiusWorld = clamp(0.45 + zC * 0.032, 0.42, 1.45);
    vec2 radiusUv = vec2(radiusWorld / max(0.2, zC * uProjParams.x), radiusWorld / max(0.2, zC * uProjParams.y)) * 0.5;
    radiusUv = clamp(radiusUv, uTexel * 2.5, vec2(0.085));

    float noise = interleavedGradientNoise(gl_FragCoord.xy);
    float baseAng = noise * 3.14159265;
    vec2 unitDir = vec2(cos(baseAng), sin(baseAng));
    float occ = 0.0;

    // 4 directional slices x 3 steps = 12 fast horizon taps with cosine-weighted falloff
    for (int d = 0; d < 4; d++) {
      vec2 dir = unitDir * radiusUv;
      float maxH = 0.0;
      for (int s = 1; s <= 3; s++) {
        float frac = (float(s) - 0.35 + noise * 0.3) / 3.0;
        vec2 suv = vUv + dir * frac;
        if (suv.x <= 0.002 || suv.x >= 0.998 || suv.y <= 0.002 || suv.y >= 0.998) continue;
        float sd = texture2D(tDepth, suv).r;
        if (sd >= 0.9997) continue;
        float sz = linearizeDepth(sd);
        vec3 S = viewPosFromDepth(suv, sz);
        vec3 diff = S - P;
        float dist2 = dot(diff, diff);
        float dist = sqrt(max(dist2, 1e-5));
        float nd = dot(N, diff / dist) - 0.08;
        // Distance attenuation eliminates dark halos behind foreground characters/crates!
        float rangeAtten = 1.0 - smoothstep(radiusWorld * 0.45, radiusWorld * 1.65, dist);
        maxH = max(maxH, max(0.0, nd) * rangeAtten);
      }
      occ += maxH;
      unitDir = vec2(-unitDir.y, unitDir.x);
    }
    ao = clamp(1.0 - (occ * 0.25) * 1.18 * distFade, 0.26, 1.0);
  }

  // Screen-Space Directional Contact Shadows (grounds boots, crates, debris, helmet brims!)
  float contact = 1.0;
  float ndl = dot(N, uSunDirView);
  if (ndl > 0.04 && zC < 44.0) {
    float marchDist = clamp(0.24 + zC * 0.012, 0.22, 0.72);
    float thickness = 0.09 + zC * 0.008;
    float jitter = interleavedGradientNoise(gl_FragCoord.xy + vec2(13.7, 7.1));
    float hit = 0.0;
    for (int i = 1; i <= 5; i++) {
      float t = (float(i) - 0.35 + jitter * 0.35) / 5.0;
      vec3 rayP = P + uSunDirView * (marchDist * t);
      float rayZ = -rayP.z;
      if (rayZ <= uNear) break;
      vec2 rayUv = (rayP.xy / (uProjParams * rayZ)) * 0.5 + 0.5;
      if (rayUv.x <= 0.002 || rayUv.x >= 0.998 || rayUv.y <= 0.002 || rayUv.y >= 0.998) break;
      float sRaw = texture2D(tDepth, rayUv).r;
      if (sRaw >= 0.9997) continue;
      float sZ = linearizeDepth(sRaw);
      float delta = rayZ - sZ;
      if (delta > 0.022 && delta < thickness) {
        hit = max(hit, smoothstep(thickness, 0.02, delta) * (1.0 - t * 0.45));
      }
    }
    float cFade = 1.0 - smoothstep(26.0, 44.0, zC);
    contact = 1.0 - hit * 0.44 * cFade * smoothstep(0.04, 0.22, ndl);
  }

  gl_FragColor = vec4(ao, contact, clamp(zC / uFar, 0.0, 1.0), 1.0);
}
`

// Depth-aware bilateral blur on the half-res GTAO + Contact Shadow buffer (sharp edges, zero noise!)
const AO_BLUR_FRAG = /* glsl */ `
uniform sampler2D tAo;
uniform vec2 uDir;
varying vec2 vUv;

void main() {
  vec4 c0 = texture2D(tAo, vUv);
  float z0 = c0.z;
  vec2 sum = c0.xy * 0.32;
  float wSum = 0.32;

  for (int i = -2; i <= 2; i++) {
    if (i == 0) continue;
    vec4 s = texture2D(tAo, vUv + uDir * float(i) * 1.45);
    float dz = abs(s.z - z0);
    float wDepth = exp(-dz * 180.0);
    float wSpat = (i == -1 || i == 1) ? 0.22 : 0.12;
    float w = wDepth * wSpat;
    sum += s.xy * w;
    wSum += w;
  }
  gl_FragColor = vec4(sum / max(wSum, 1e-4), z0, 1.0);
}
`

// World lighting enhancement pass: applies GTAO, Contact Shadows, Atmospheric Aerial Perspective,
// Volumetric Sun Shafts (God-Rays) & subtle distant Desert Heat Haze before ViewModel renders on top!
const WORLD_ENHANCE_FRAG = /* glsl */ `
uniform sampler2D tWorld;
uniform sampler2D tDepth;
uniform sampler2D tAo;
uniform vec2 uSunScreen;
uniform float uSunVisible;
uniform float uNear;
uniform float uFar;
uniform float uTime;
uniform float uOutdoor;
uniform float uBulletTime;
varying vec2 vUv;

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(1e-4, uFar + uNear - z * (uFar - uNear));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  float rawD = texture2D(tDepth, vUv).r;
  float linZ = rawD >= 0.9997 ? uFar : linearizeDepth(rawD);

  // Subtle realistic desert heat-mirage shimmer over sun-baked terrain (> 24m)
  vec2 sampleUv = vUv;
  if (uOutdoor > 0.1 && rawD < 0.9997 && linZ > 22.0) {
    float hazeAmt = smoothstep(22.0, 72.0, linZ) * smoothstep(0.75, 0.22, vUv.y) * uOutdoor * (1.0 - uBulletTime * 0.65);
    float wave = sin(vUv.y * 85.0 - uTime * 7.5 + sin(vUv.x * 28.0) * 2.0);
    sampleUv.x += wave * 0.00055 * hazeAmt;
    sampleUv.y += cos(vUv.x * 70.0 + uTime * 6.2) * 0.00032 * hazeAmt;
    // Only apply heat distortion if distorted pixel isn't a close foreground object!
    float dCheck = texture2D(tDepth, sampleUv).r;
    if (dCheck < 0.9997 && linearizeDepth(dCheck) < 18.0) sampleUv = vUv;
  }

  vec3 col = texture2D(tWorld, sampleUv).rgb;

  // Apply half-res GTAO + Screen-Space Contact Shadows to world geometry (never sky!)
  if (rawD < 0.9997) {
    vec4 aoData = texture2D(tAo, vUv);
    float ao = aoData.r;
    float contact = aoData.g;
    // Physically grounded warm bounce tint inside AO crevices (avoid muddy black shadows!)
    vec3 aoTint = mix(vec3(0.46, 0.50, 0.58), vec3(1.0), ao);
    col *= aoTint * mix(0.62, 1.0, contact);

    // Depth-based Atmospheric Aerial Perspective (Rayleigh blue lift + warm Mie desert horizon dust)
    float distFactor = 1.0 - exp(-max(0.0, linZ - 14.0) * 0.0072);
    vec2 toSun = vUv - uSunScreen;
    float sunAlign = exp(-dot(toSun, toSun) * 2.8) * max(0.0, uSunVisible);
    vec3 rayleighHaze = vec3(0.64, 0.72, 0.84) * 0.68;
    vec3 desertDust = vec3(0.95, 0.72, 0.48) * 0.72;
    vec3 aerialCol = mix(rayleighHaze, desertDust, clamp(0.55 + sunAlign * 0.45, 0.0, 1.0));
    col = mix(col, aerialCol, distFactor * 0.42 * uOutdoor);
  }

  // Screen-Space Volumetric Sun Shafts / Crepuscular God-Rays when looking toward the afternoon desert sun!
  if (uSunVisible > 0.02 && uOutdoor > 0.05) {
    vec2 dSun = (vUv - uSunScreen) * vec2(1.5, 1.0);
    float radialFalloff = exp(-dot(dSun, dSun) * 2.4);
    if (radialFalloff > 0.004) {
      vec2 rayDelta = (vUv - uSunScreen) * (1.0 / 12.0) * 0.86;
      vec2 uvS = vUv;
      float jitter = hash12(gl_FragCoord.xy + fract(uTime * 11.3) * 19.0);
      uvS -= rayDelta * jitter;
      float illum = 0.0;
      float decay = 1.0;
      for (int i = 0; i < 12; i++) {
        uvS -= rayDelta;
        if (uvS.x < 0.0 || uvS.x > 1.0 || uvS.y < 0.0 || uvS.y > 1.0) break;
        float sd = texture2D(tDepth, uvS).r;
        // Sky pixels pass sun light shafts through gaps in canyon mesas, bunker roofs & container stacks!
        float isSky = step(0.9994, sd);
        illum += isSky * decay;
        decay *= 0.88;
      }
      float shafts = (illum / 12.0) * radialFalloff * uSunVisible * uOutdoor;
      col += vec3(1.15, 0.82, 0.46) * shafts * 0.24;
    }
  }

  gl_FragColor = vec4(col, 1.0);
}
`

const THRESHOLD_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;

void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // Prevent NaN/Inf fireflies from blowing out the bloom pyramid
  c = mix(c, vec3(0.0), isnan(c));
  c = clamp(c, vec3(0.0), vec3(16.0));
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(c * clamp(contrib, 0.0, 4.0), 1.0);
}
`

// Dual-Kawase 5-tap downsample (wide organic optical bloom, zero blocky Gaussian ringing!)
const KAWASE_DOWN_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uHalfTexel;
varying vec2 vUv;

void main() {
  vec2 h = uHalfTexel;
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;
  sum += texture2D(tDiffuse, vUv - h).rgb;
  sum += texture2D(tDiffuse, vUv + h).rgb;
  sum += texture2D(tDiffuse, vUv + vec2(h.x, -h.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2(-h.x, h.y)).rgb;
  gl_FragColor = vec4(sum * 0.125, 1.0);
}
`

// Dual-Kawase 8-tap tent upsample + additive blend with higher-res mip
const KAWASE_UP_FRAG = /* glsl */ `
uniform sampler2D tLow;
uniform sampler2D tHigh;
uniform vec2 uHalfTexel;
uniform float uBlend;
varying vec2 vUv;

void main() {
  vec2 h = uHalfTexel;
  vec3 sum = texture2D(tLow, vUv + vec2(-h.x * 2.0, 0.0)).rgb;
  sum += texture2D(tLow, vUv + vec2(-h.x, h.y)).rgb * 2.0;
  sum += texture2D(tLow, vUv + vec2(0.0, h.y * 2.0)).rgb;
  sum += texture2D(tLow, vUv + vec2(h.x, h.y)).rgb * 2.0;
  sum += texture2D(tLow, vUv + vec2(h.x * 2.0, 0.0)).rgb;
  sum += texture2D(tLow, vUv + vec2(h.x, -h.y)).rgb * 2.0;
  sum += texture2D(tLow, vUv + vec2(0.0, -h.y * 2.0)).rgb;
  sum += texture2D(tLow, vUv + vec2(-h.x, -h.y)).rgb * 2.0;
  vec3 up = sum * (1.0 / 12.0);
  vec3 hi = texture2D(tHigh, vUv).rgb;
  gl_FragColor = vec4(hi + up * uBlend, 1.0);
}
`

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform vec2 uTexel;
uniform float uTime;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uBulletTime;
uniform float uDamage;
uniform float uLowHealth;
uniform float uSuppression;
uniform float uAberration;
uniform float uLensBlood;
uniform float uLensBloodSeed;
uniform float uLensBloodSlide;
uniform float uLensDust;
uniform float uSharpen;
varying vec2 vUv;

// AgX-inspired cinematic filmic curve: preserves rich saturated midtones while rolling intense HDR
// (muzzle flashes, plasma saber, fireballs, sun) gracefully toward natural incandescent white!
vec3 agxFilmic(vec3 val) {
  val = max(val, vec3(0.0));
  // Inset matrix gently desaturates extreme HDR primaries before sigmoidal shoulder
  const mat3 inset = mat3(
    0.85662715, 0.09512124, 0.04825161,
    0.13731897, 0.76124199, 0.10143904,
    0.11189821, 0.07679942, 0.81130237
  );
  const mat3 outset = mat3(
    1.1968790, -0.1173866, -0.0794924,
   -0.1932056,  1.3484003, -0.1551947,
   -0.1456903, -0.1145780,  1.2602683
  );
  vec3 x = inset * val;
  // ACES-like smooth filmic toe + generous AgX highlight shoulder
  x = (x * (2.51 * x + 0.025)) / (x * (2.43 * x + 0.56) + 0.12);
  x = clamp(outset * x, 0.0, 1.0);
  return x;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash21(float n) {
  vec3 p3 = fract(vec3(n) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Procedural photorealistic refractive wet arterial blood splatter strictly framing peripheral visor edges!
void evalLensBlood(vec2 uv, float intensity, float seed, float slide, out float mask, out vec2 refractOff, out float spec, out float rimDark) {
  mask = 0.0;
  refractOff = vec2(0.0);
  spec = 0.0;
  rimDark = 0.0;
  if (intensity <= 0.005) return;

  float aspect = uTexel.y / max(uTexel.x, 1e-5);
  for (int i = 0; i < 20; i++) {
    float fi = float(i) + seed * 23.0;
    vec2 rnd = hash21(fi * 3.17 + 1.9);
    vec2 rnd2 = hash21(fi * 7.31 + 5.3);
    vec2 rnd3 = hash21(fi * 11.7 + 2.1);

    // Strictly peripheral ring (0.43..0.68) so central sight picture & optics stay 100% razor-clear!
    float ang = rnd.x * 6.2831853;
    float rad = 0.43 + rnd.y * 0.25;
    vec2 radialDir = vec2(cos(ang), sin(ang));
    vec2 center = vec2(0.5) + radialDir * vec2(rad, rad * 0.84);

    bool isStreak = (i < 7);
    float dropSize = isStreak
      ? (0.011 + rnd2.x * 0.019) * (0.72 + intensity * 0.42)
      : (0.0045 + rnd2.x * 0.012) * (0.7 + intensity * 0.45);
    // Slow physical downward gravity trickle on glass
    float dropSlide = slide * (0.014 + rnd2.y * 0.042) * (isStreak ? 1.35 : 0.7);
    center.y -= dropSlide;

    vec2 d = uv - center;
    d.x *= aspect;
    float stretch = isStreak ? (1.75 + rnd3.x * 1.35) : (1.05 + rnd3.x * 0.42);
    float maxR = dropSize * stretch * (1.0 + dropSlide * 5.2) * 1.35;
    if (dot(d, d) > maxR * maxR) continue;

    // Directional radial impact streak + subtle downward drip tail
    vec2 dir = normalize(vec2(radialDir.x * aspect, radialDir.y));
    vec2 perp = vec2(-dir.y, dir.x);
    float along = dot(d, dir);
    float across = dot(d, perp);
    // Taper tail behind impact bead for authentic ballistic velocity streak
    float tailTaper = mix(1.0, 0.56, smoothstep(-dropSize * stretch, dropSize * stretch * 0.8, along));
    vec2 sd = vec2(along / stretch, across / max(tailTaper, 0.35));
    // Add slight subtle downward gravity tear below bead
    if (d.y < 0.0) sd.y *= 1.0 / (1.0 + dropSlide * 5.2);

    float theta = atan(sd.y, sd.x);
    float wobble = 1.0 + 0.09 * sin(theta * 2.0 + fi) + 0.07 * cos(theta * 5.0 - fi * 1.9) + 0.05 * sin(theta * 7.0 + fi * 2.3);
    float dist = length(sd) / max(dropSize * wobble, 1e-4);

    if (dist < 1.08) {
      // Crisp physical surface-tension liquid edge (not a mushy blurry blob!)
      float m = smoothstep(1.03, 0.86, dist);
      float dome = sqrt(max(0.0, 1.0 - min(1.0, dist * dist)));
      vec2 normal2 = normalize(sd + vec2(1e-5)) * clamp(dist, 0.0, 1.0);
      mask = max(mask, m);
      refractOff += normal2 * dome * m * 0.0095;
      // Dark optical meniscus rim where curved liquid border traps internal refraction
      float meniscus = smoothstep(0.62, 0.94, dist) * m;
      rimDark = max(rimDark, meniscus);
      // Tight razor-sharp sunlit specular crescent glint on wet blood meniscus!
      float glint = pow(max(0.0, dot(normalize(vec3(normal2 * 0.85, dome + 0.42)), normalize(vec3(-0.55, 0.72, 0.42)))), 68.0);
      spec = max(spec, glint * m * 0.72);
    }
  }
  mask *= clamp(intensity * 1.25, 0.0, 0.92);
  refractOff *= clamp(intensity, 0.0, 1.0);
  spec *= clamp(intensity, 0.0, 1.0);
  rimDark *= clamp(intensity, 0.0, 1.0);
}

void main() {
  vec2 centered = vUv - 0.5;
  float dist2 = dot(centered, centered);

  // Evaluate close-quarters camera visor blood droplets (refraction + crisp meniscus + wet specular absorption)
  float bloodMask;
  vec2 bloodRefract;
  float bloodSpec;
  float bloodRimDark;
  evalLensBlood(vUv, uLensBlood, uLensBloodSeed, uLensBloodSlide, bloodMask, bloodRefract, bloodSpec, bloodRimDark);

  vec2 uvBase = clamp(vUv + bloodRefract, vec2(0.001), vec2(0.999));

  // Subtle dynamic radial chromatic dispersion during Bullet Time, blasts, and near-miss suppression
  vec3 hdr;
  if (uAberration > 0.0001) {
    vec2 shift = centered * uAberration * (0.42 + dist2 * 2.4);
    hdr.r = texture2D(tDiffuse, clamp(uvBase + shift, vec2(0.0), vec2(1.0))).r;
    hdr.g = texture2D(tDiffuse, uvBase).g;
    hdr.b = texture2D(tDiffuse, clamp(uvBase - shift, vec2(0.0), vec2(1.0))).b;
  } else {
    hdr = texture2D(tDiffuse, uvBase).rgb;
  }

  // AMD FidelityFX-style Contrast Adaptive Sharpening (CAS) in HDR linear space before tonemapping
  if (uSharpen > 0.01 && bloodMask < 0.15) {
    vec3 nN = texture2D(tDiffuse, uvBase + vec2(0.0, uTexel.y)).rgb;
    vec3 nS = texture2D(tDiffuse, uvBase - vec2(0.0, uTexel.y)).rgb;
    vec3 nE = texture2D(tDiffuse, uvBase + vec2(uTexel.x, 0.0)).rgb;
    vec3 nW = texture2D(tDiffuse, uvBase - vec2(uTexel.x, 0.0)).rgb;
    vec3 mn = min(hdr, min(min(nN, nS), min(nE, nW)));
    vec3 mx = max(hdr, max(max(nN, nS), max(nE, nW)));
    // Soft contrast-adaptive weight avoids amplifying high-contrast aliasing edges!
    vec3 contrast = mx - mn;
    vec3 sharpMask = clamp(1.0 - contrast * 1.4, 0.0, 1.0) * uSharpen;
    vec3 avg = (nN + nS + nE + nW) * 0.25;
    vec3 sharpened = hdr + (hdr - avg) * sharpMask * 0.52;
    hdr = clamp(sharpened, mn * 0.92, mx * 1.08);
  }

  vec3 bloom = texture2D(tBloom, uvBase).rgb;
  hdr += bloom * uBloomStrength;
  hdr *= uExposure;

  // Apply realistic refractive crimson visor blood tint, dark meniscus border & sunlit wet specular crescent in linear HDR!
  if (bloodMask > 0.005) {
    // Beer-Lambert hemoglobin absorption: deep venous oxblood center + dark refractive surface-tension edge
    vec3 bloodTransmit = mix(vec3(0.36, 0.014, 0.018), vec3(0.032, 0.002, 0.003), clamp(bloodMask * 0.85 + bloodRimDark * 0.45, 0.0, 1.0));
    vec3 refractedBlood = hdr * bloodTransmit + vec3(0.16, 0.006, 0.009) * (1.0 - bloodMask * 0.55);
    refractedBlood *= 1.0 - bloodRimDark * 0.48;
    hdr = mix(hdr, refractedBlood, bloodMask * 0.92);
    hdr += vec3(1.65, 1.38, 1.25) * bloodSpec * 0.92;
  }

  // Blast dust grit film on lens during nearby explosions / airstrikes
  if (uLensDust > 0.01) {
    float grit = smoothstep(0.45, 0.95, hash12(floor(vUv * 260.0)));
    float edgeDust = smoothstep(0.14, 0.68, dist2) * uLensDust;
    hdr = mix(hdr, vec3(0.82, 0.62, 0.42) * 0.9, edgeDust * (0.22 + grit * 0.22));
  }

  // AgX-Filmic cinematic tone mapping
  vec3 col = agxFilmic(hdr);

  // Modern tactical desert cinema split-tone & micro contrast
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 shadows = mix(vec3(0.93, 0.98, 1.06), vec3(1.0), smoothstep(0.04, 0.46, luma));
  vec3 highs = mix(vec3(1.0), vec3(1.04, 1.00, 0.94), smoothstep(0.46, 0.95, luma));
  col *= shadows * highs;
  // Crisp cinematic S-curve micro-contrast
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);

  // Bullet Time hyper-clarity cool-steel focus grade (makes arterial sprays, tracers & vital optics pop!)
  if (uBulletTime > 0.001) {
    vec3 btCol = mix(vec3(luma), col, 0.74) * vec3(0.89, 0.99, 1.13);
    col = mix(col, btCol, uBulletTime * 0.56);
  }

  // Adrenaline / low-health & damage edge desaturation
  float stress = clamp(uLowHealth * 0.75 + uDamage * 0.8, 0.0, 1.0);
  if (stress > 0.001) {
    float edge = smoothstep(0.12, 0.62, dist2);
    vec3 desat = mix(col, vec3(luma) * vec3(1.09, 0.82, 0.80), edge * stress * 0.78);
    col = mix(col, desat, 0.85);
  }

  // Cinematic optical vignette + near-miss suppression peripheral tighten
  float vigBase = 0.22 + uBulletTime * 0.16 + uSuppression * 0.34;
  float vig = 1.0 - smoothstep(0.24, 0.94, dist2 * (1.18 + vigBase * 1.4)) * vigBase;
  col *= vig;

  // Ultra-subtle film grain eliminating gradient banding in desert sky & fog
  float grain = (hash12(vUv * 960.0 + fract(uTime * 17.3) * 100.0) - 0.5) * (0.012 + uBulletTime * 0.01);
  col = clamp(col + grain, 0.0, 1.0);

  // Output sRGB encoding
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}
`

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|softpipe|swrast|software|mesa offscreen|microsoft basic render driver|\bwarp\b/i

export function detectSoftwareRenderer(renderer: T.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const unmasked = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : ''
    const masked = String(gl.getParameter(gl.RENDERER) ?? '')
    return SOFTWARE_RENDERER_RE.test(unmasked) || SOFTWARE_RENDERER_RE.test(masked)
  } catch {
    return false
  }
}

const _sunView = new T.Vector3()
const _sunClip = new T.Vector3()
const _camFwd = new T.Vector3()

export class PostFX {
  private quadScene = new T.Scene()
  private quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quadGeo = new T.PlaneGeometry(2, 2)
  private quad: T.Mesh
  private gtaoMat: T.ShaderMaterial
  private aoBlurMat: T.ShaderMaterial
  private worldEnhanceMat: T.ShaderMaterial
  private threshMat: T.ShaderMaterial
  private kawaseDownMat: T.ShaderMaterial
  private kawaseUpMat: T.ShaderMaterial
  private compMat: T.ShaderMaterial

  private worldTarget: T.WebGLRenderTarget | null = null
  private sceneTarget!: T.WebGLRenderTarget
  private aoA: T.WebGLRenderTarget | null = null
  private aoB: T.WebGLRenderTarget | null = null
  private bloomDown: T.WebGLRenderTarget[] = []
  private bloomUp: T.WebGLRenderTarget[] = []
  private bloomA!: T.WebGLRenderTarget
  private bloomB!: T.WebGLRenderTarget

  private width = 1
  private height = 1
  private isSoftware = false
  private useHalfFloat = false
  private useDepthFx = false
  private hasMultisampledRtt = false
  private maxTargetSize = 4096
  private maxFormatSamples = 4
  private supportedSamples: number[] | null = null

  constructor(private renderer: T.WebGLRenderer) {
    this.refreshCapabilities()

    this.gtaoMat = new T.ShaderMaterial({
      uniforms: {
        tDepth: { value: null },
        uTexel: { value: new T.Vector2(1, 1) },
        uProjParams: { value: new T.Vector2(1, 1) },
        uNear: { value: 0.045 },
        uFar: { value: 280 },
        uSunDirView: { value: new T.Vector3(0, 1, 0) },
      },
      vertexShader: VERT,
      fragmentShader: GTAO_CONTACT_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.aoBlurMat = new T.ShaderMaterial({
      uniforms: {
        tAo: { value: null },
        uDir: { value: new T.Vector2(1, 0) },
      },
      vertexShader: VERT,
      fragmentShader: AO_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.worldEnhanceMat = new T.ShaderMaterial({
      uniforms: {
        tWorld: { value: null },
        tDepth: { value: null },
        tAo: { value: null },
        uSunScreen: { value: new T.Vector2(0.5, 0.5) },
        uSunVisible: { value: 0 },
        uNear: { value: 0.045 },
        uFar: { value: 280 },
        uTime: { value: 0 },
        uOutdoor: { value: 1 },
        uBulletTime: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: WORLD_ENHANCE_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.threshMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 1.02 },
        uKnee: { value: 0.48 },
      },
      vertexShader: VERT,
      fragmentShader: THRESHOLD_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.kawaseDownMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uHalfTexel: { value: new T.Vector2(1, 1) },
      },
      vertexShader: VERT,
      fragmentShader: KAWASE_DOWN_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.kawaseUpMat = new T.ShaderMaterial({
      uniforms: {
        tLow: { value: null },
        tHigh: { value: null },
        uHalfTexel: { value: new T.Vector2(1, 1) },
        uBlend: { value: 0.65 },
      },
      vertexShader: VERT,
      fragmentShader: KAWASE_UP_FRAG,
      depthTest: false,
      depthWrite: false,
    })

    this.compMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tBloom: { value: null },
        uTexel: { value: new T.Vector2(1, 1) },
        uTime: { value: 0 },
        uExposure: { value: 1.08 },
        uBloomStrength: { value: 0.28 },
        uBulletTime: { value: 0 },
        uDamage: { value: 0 },
        uLowHealth: { value: 0 },
        uSuppression: { value: 0 },
        uAberration: { value: 0 },
        uLensBlood: { value: 0 },
        uLensBloodSeed: { value: 0 },
        uLensBloodSlide: { value: 0 },
        uLensDust: { value: 0 },
        uSharpen: { value: 0.58 },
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

  isSoftwareRenderer(): boolean {
    return this.isSoftware
  }

  refreshCapabilities() {
    const gl = this.renderer.getContext()
    if (gl.isContextLost()) return
    this.isSoftware = detectSoftwareRenderer(this.renderer)
    const caps = this.renderer.capabilities
    const hasFloat = this.renderer.extensions.has('EXT_color_buffer_float')
    const hasHalfFloat = this.renderer.extensions.has('EXT_color_buffer_half_float')
    this.useHalfFloat = caps.isWebGL2 && (hasFloat || hasHalfFloat)
    // Full depth-based GTAO + Contact Shadows + Volumetric Sun Shafts enabled on hardware WebGL2 GPUs!
    this.useDepthFx = !this.isSoftware && caps.isWebGL2
    this.hasMultisampledRtt = this.renderer.extensions.has('WEBGL_multisampled_render_to_texture')
    const maxTex =
      Number.isFinite(caps.maxTextureSize) && caps.maxTextureSize > 0 ? caps.maxTextureSize : 4096
    let maxRb = maxTex
    try {
      const rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
      if (typeof rb === 'number' && Number.isFinite(rb) && rb > 0) maxRb = rb
    } catch {}
    this.maxTargetSize = Math.max(2, Math.floor(Math.min(maxTex, maxRb)))
    const maxSamples = Number.isFinite(caps.maxSamples) ? Math.max(0, caps.maxSamples) : 0
    let formatSamples = 0
    let supportedList: number[] | null = null
    if (this.useHalfFloat && !hasFloat) {
      // EXT_color_buffer_half_float without EXT_color_buffer_float cannot safely query RGBA16F MSAA
      formatSamples = 0
      supportedList = [0]
    } else if (
      caps.isWebGL2 &&
      typeof (gl as WebGL2RenderingContext).getInternalformatParameter === 'function'
    ) {
      if (this.useHalfFloat) supportedList = [0]
      try {
        const gl2 = gl as WebGL2RenderingContext
        const internalFormat = this.useHalfFloat ? gl2.RGBA16F : gl2.RGBA8
        const supported = gl2.getInternalformatParameter(gl2.RENDERBUFFER, internalFormat, gl2.SAMPLES)
        if (supported && typeof supported.length === 'number' && supported.length > 0) {
          const vals: number[] = []
          for (let i = 0; i < supported.length; i++) {
            const s = supported[i]
            if (Number.isFinite(s) && s >= 0 && !vals.includes(s)) vals.push(s)
          }
          let depthSupported: ArrayLike<number> | null = null
          try {
            depthSupported = gl2.getInternalformatParameter(
              gl2.RENDERBUFFER,
              gl2.DEPTH_COMPONENT24,
              gl2.SAMPLES,
            )
          } catch {}
          if (depthSupported && typeof depthSupported.length === 'number') {
            const depthSet = new Set<number>()
            for (let i = 0; i < depthSupported.length; i++) {
              const s = depthSupported[i]
              if (Number.isFinite(s) && s >= 0) depthSet.add(s)
            }
            supportedList = vals.filter((s) => depthSet.has(s))
          } else {
            supportedList = vals
          }
          if (this.useHalfFloat && supportedList.length === 0) supportedList = [0]
          let best = 0
          for (let i = 0; i < supportedList.length; i++) {
            if (supportedList[i] > best) best = supportedList[i]
          }
          formatSamples = best
        }
      } catch {
        if (this.useHalfFloat) {
          formatSamples = 0
          supportedList = [0]
        }
      }
    } else if (!this.useHalfFloat) {
      formatSamples = maxSamples
    } else {
      formatSamples = 0
      supportedList = [0]
    }
    this.supportedSamples = supportedList
    this.maxFormatSamples = formatSamples
  }

  getMaxTargetSize(): number {
    return this.maxTargetSize
  }

  private disposeBloomTargets() {
    for (const rt of this.bloomDown) rt.dispose()
    for (const rt of this.bloomUp) rt.dispose()
    this.bloomDown = []
    this.bloomUp = []
  }

  private allocateTargets(w: number, h: number) {
    this.worldTarget?.depthTexture?.dispose()
    this.worldTarget?.dispose()
    this.worldTarget = null
    this.sceneTarget?.dispose()
    this.aoA?.dispose()
    this.aoB?.dispose()
    this.aoA = null
    this.aoB = null
    this.disposeBloomTargets()

    const type = this.useHalfFloat ? T.HalfFloatType : T.UnsignedByteType
    const caps = this.renderer.capabilities
    const maxSamples = Number.isFinite(caps.maxSamples) ? caps.maxSamples : 0
    const sampleCap = !this.isSoftware && caps.isWebGL2 ? Math.min(4, Math.max(0, maxSamples)) : 0
    let samples = 0
    if (sampleCap > 0) {
      if (this.supportedSamples) {
        for (let i = 0; i < this.supportedSamples.length; i++) {
          const s = this.supportedSamples[i]
          if (s <= sampleCap && s > samples) samples = s
        }
      } else {
        samples = Math.min(sampleCap, this.maxFormatSamples)
      }
    }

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

    if (this.useDepthFx) {
      const depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType)
      depthTexture.format = T.DepthFormat
      depthTexture.minFilter = T.NearestFilter
      depthTexture.magFilter = T.NearestFilter
      this.worldTarget = new T.WebGLRenderTarget(w, h, {
        type,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        depthTexture,
        resolveDepthBuffer: true,
        resolveStencilBuffer: false,
        // WEBGL_multisampled_render_to_texture rejects DEPTH_ATTACHMENT on framebufferTexture2DMultisampleEXT.
        samples: this.hasMultisampledRtt ? 0 : samples,
      })

      const aw = Math.max(2, Math.floor(w * 0.5))
      const ah = Math.max(2, Math.floor(h * 0.5))
      const aoOpts: T.RenderTargetOptions = {
        type: T.UnsignedByteType,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      }
      this.aoA = new T.WebGLRenderTarget(aw, ah, aoOpts)
      this.aoB = new T.WebGLRenderTarget(aw, ah, aoOpts)
    }

    // Multi-mip Dual-Kawase HDR bloom pyramid (4 levels on GPU, 2 levels on software renderer)
    const levels = this.isSoftware ? 2 : 4
    const bloomOpts: T.RenderTargetOptions = {
      type,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    }
    let mw = Math.max(2, Math.floor(w * (this.isSoftware ? 0.25 : 0.5)))
    let mh = Math.max(2, Math.floor(h * (this.isSoftware ? 0.25 : 0.5)))
    for (let i = 0; i < levels; i++) {
      this.bloomDown.push(new T.WebGLRenderTarget(mw, mh, bloomOpts))
      if (i < levels - 1) {
        this.bloomUp.push(new T.WebGLRenderTarget(mw, mh, bloomOpts))
      }
      mw = Math.max(2, Math.floor(mw * 0.5))
      mh = Math.max(2, Math.floor(mh * 0.5))
    }
    this.bloomA = this.bloomDown[0]
    this.bloomB = this.bloomUp[0] ?? this.bloomDown[this.bloomDown.length - 1]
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

    const persp = worldCamera instanceof T.PerspectiveCamera ? worldCamera : null

    if (this.useDepthFx && this.worldTarget && this.aoA && this.aoB && persp) {
      // 1. Render world scene into MSAA HDR target with resolved DepthTexture
      r.setRenderTarget(this.worldTarget)
      r.clear(true, true, false)
      r.render(worldScene, worldCamera)

      // Compute projection parameters & sun view-space / screen-space coordinates
      const tanHalfFov = Math.tan(T.MathUtils.degToRad(persp.fov * 0.5))
      const projX = tanHalfFov * persp.aspect
      const projY = tanHalfFov

      _sunView.copy(SUN_DIRECTION).transformDirection(persp.matrixWorldInverse).normalize()
      persp.getWorldDirection(_camFwd)
      const sunDot = _camFwd.dot(SUN_DIRECTION)
      const sunVis = T.MathUtils.smoothstep(sunDot, 0.15, 0.72)
      _sunClip.copy(persp.position).addScaledVector(SUN_DIRECTION, 100).project(persp)
      const sunU = _sunClip.x * 0.5 + 0.5
      const sunV = _sunClip.y * 0.5 + 0.5

      // 2. Half-res GTAO + Screen-Space Sun Contact Shadows
      this.gtaoMat.uniforms.tDepth.value = this.worldTarget.depthTexture
      this.gtaoMat.uniforms.uTexel.value.set(1 / this.aoA.width, 1 / this.aoA.height)
      this.gtaoMat.uniforms.uProjParams.value.set(projX, projY)
      this.gtaoMat.uniforms.uNear.value = persp.near
      this.gtaoMat.uniforms.uFar.value = persp.far
      this.gtaoMat.uniforms.uSunDirView.value.copy(_sunView)
      this.quad.material = this.gtaoMat
      r.setRenderTarget(this.aoA)
      r.render(this.quadScene, this.quadCam)

      // 3. Edge-preserving separable bilateral denoise on AO + Contact Shadow buffer
      this.quad.material = this.aoBlurMat
      this.aoBlurMat.uniforms.tAo.value = this.aoA.texture
      this.aoBlurMat.uniforms.uDir.value.set(1 / this.aoA.width, 0)
      r.setRenderTarget(this.aoB)
      r.render(this.quadScene, this.quadCam)

      this.aoBlurMat.uniforms.tAo.value = this.aoB.texture
      this.aoBlurMat.uniforms.uDir.value.set(0, 1 / this.aoA.height)
      r.setRenderTarget(this.aoA)
      r.render(this.quadScene, this.quadCam)

      // 4. Composite world scene with GTAO + Contact Shadows + Atmospheric Aerial Perspective + Sun God-Rays + Heat Haze
      const wu = this.worldEnhanceMat.uniforms
      wu.tWorld.value = this.worldTarget.texture
      wu.tDepth.value = this.worldTarget.depthTexture
      wu.tAo.value = this.aoA.texture
      wu.uSunScreen.value.set(sunU, sunV)
      wu.uSunVisible.value = sunVis
      wu.uNear.value = persp.near
      wu.uFar.value = persp.far
      wu.uTime.value = params.time
      wu.uOutdoor.value = params.outdoor ?? 1
      wu.uBulletTime.value = params.bulletTime

      this.quad.material = this.worldEnhanceMat
      r.setRenderTarget(this.sceneTarget)
      r.clear(true, false, false)
      r.render(this.quadScene, this.quadCam)

      // 5. Render depth-cleared First-Person ViewModel right on top into MSAA HDR sceneTarget!
      if (viewScene && viewCamera) {
        r.clearDepth()
        r.render(viewScene, viewCamera)
      }
    } else {
      // Lightweight fast path for software rasterizers (SwiftShader): direct render into sceneTarget
      r.setRenderTarget(this.sceneTarget)
      r.clear(true, true, false)
      r.render(worldScene, worldCamera)
      if (viewScene && viewCamera) {
        r.clearDepth()
        r.render(viewScene, viewCamera)
      }
    }

    // 6. Threshold HDR highlights -> top level of Dual-Kawase bloom pyramid
    this.threshMat.uniforms.tDiffuse.value = this.sceneTarget.texture
    this.quad.material = this.threshMat
    r.setRenderTarget(this.bloomDown[0])
    r.render(this.quadScene, this.quadCam)

    // 7. Dual-Kawase Downsample chain
    this.quad.material = this.kawaseDownMat
    for (let i = 1; i < this.bloomDown.length; i++) {
      const src = this.bloomDown[i - 1]
      const dst = this.bloomDown[i]
      this.kawaseDownMat.uniforms.tDiffuse.value = src.texture
      this.kawaseDownMat.uniforms.uHalfTexel.value.set(0.5 / src.width, 0.5 / src.height)
      r.setRenderTarget(dst)
      r.render(this.quadScene, this.quadCam)
    }

    // 8. Dual-Kawase Upsample accumulation chain
    let finalBloomTex = this.bloomDown[0].texture
    if (this.bloomDown.length > 1) {
      this.quad.material = this.kawaseUpMat
      let lowTex = this.bloomDown[this.bloomDown.length - 1].texture
      let lowW = this.bloomDown[this.bloomDown.length - 1].width
      let lowH = this.bloomDown[this.bloomDown.length - 1].height
      for (let i = this.bloomDown.length - 2; i >= 0; i--) {
        const hi = this.bloomDown[i]
        const dst = this.bloomUp[i]
        this.kawaseUpMat.uniforms.tLow.value = lowTex
        this.kawaseUpMat.uniforms.tHigh.value = hi.texture
        this.kawaseUpMat.uniforms.uHalfTexel.value.set(0.5 / lowW, 0.5 / lowH)
        this.kawaseUpMat.uniforms.uBlend.value = i === 0 ? 0.58 : 0.72
        r.setRenderTarget(dst)
        r.render(this.quadScene, this.quadCam)
        lowTex = dst.texture
        lowW = dst.width
        lowH = dst.height
      }
      finalBloomTex = lowTex
    }

    // 9. Final Cinematic Composite: Refractive Lens Blood + CAS Sharpen + Dual-Kawase Bloom + AgX Filmic + Grade -> Screen
    const u = this.compMat.uniforms
    u.tDiffuse.value = this.sceneTarget.texture
    u.tBloom.value = finalBloomTex
    u.uTexel.value.set(1 / this.width, 1 / this.height)
    u.uTime.value = params.time
    u.uExposure.value = 1.07 + params.flash * 0.16
    u.uBloomStrength.value = 0.25 + params.bulletTime * 0.1 + params.flash * 0.24
    u.uBulletTime.value = params.bulletTime
    u.uDamage.value = Math.min(1, params.damage * 2.2)
    u.uLowHealth.value = params.lowHealth
    u.uSuppression.value = params.suppression
    u.uAberration.value =
      params.bulletTime * 0.0022 + params.shake * 0.0048 + params.suppression * 0.0028 + params.flash * 0.003
    u.uLensBlood.value = params.lensBlood ?? 0
    u.uLensBloodSeed.value = params.lensBloodSeed ?? 0
    u.uLensBloodSlide.value = params.lensBloodSlide ?? 0
    u.uLensDust.value = params.lensDust ?? 0
    u.uSharpen.value = this.isSoftware ? 0 : 0.62

    this.quad.material = this.compMat
    r.setRenderTarget(null)
    r.render(this.quadScene, this.quadCam)
    r.autoClear = prevAutoClear
  }

  dispose() {
    this.worldTarget?.depthTexture?.dispose()
    this.worldTarget?.dispose()
    this.sceneTarget?.dispose()
    this.aoA?.dispose()
    this.aoB?.dispose()
    this.disposeBloomTargets()
    this.quadGeo.dispose()
    this.gtaoMat.dispose()
    this.aoBlurMat.dispose()
    this.worldEnhanceMat.dispose()
    this.threshMat.dispose()
    this.kawaseDownMat.dispose()
    this.kawaseUpMat.dispose()
    this.compMat.dispose()
  }
}
