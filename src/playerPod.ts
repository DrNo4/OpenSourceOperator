import * as T from 'three'
import { V, type Vec } from './art'
import type { Effects } from './effects'
import { orbitalDropPod } from './models'

export type PlayerPodPhase = 'inactive' | 'descending' | 'post_land'

/**
 * Dedicated 3D Aegis Mk-IV Two-Stage Orbital Drop Pod for Player Insertion & Clone Respawn:
 * - Zero Rapier bodies/colliders allocated (leak-free across sector cycles & save/load).
 * - Renders molten-amber GLSL re-entry bow-shock plasma during high-altitude plunge, snaps out
 *   4 hydraulic landing legs & ignites electric-cyan Mach-diamond retro-thrusters during braking,
 *   then blows clamshell doors, boosts the reusable upper capsule back to orbit, projects the
 *   anchored hard-light barricade, and dissolves via Aegis IP-Denial Omnimatter Reclamation!
 */
export class PlayerDropPod {
  private pod: ReturnType<typeof orbitalDropPod>
  phase: PlayerPodPhase = 'inactive'
  landPos = new V()
  yaw = 0
  private postTimer = 0
  private boostBackFired = false
  private shieldDeployFired = false
  private reclaimFired = false
  private sparkAccum = 0

  constructor(parent: T.Object3D) {
    this.pod = orbitalDropPod(0)
    this.pod.root.name = 'playerOrbitalDropPod'
    this.pod.root.visible = false
    this.pod.root.traverse((o) => {
      o.userData.noCarve = true
    })
    parent.add(this.pod.root)
  }

  get visible(): boolean {
    return this.pod.root.visible
  }

  beginDescent(landGroundPos: Vec, yaw: number, startAlt: number) {
    this.phase = 'descending'
    this.landPos.copy(landGroundPos)
    this.yaw = yaw
    this.postTimer = 0
    this.boostBackFired = false
    this.shieldDeployFired = false
    this.reclaimFired = false
    this.sparkAccum = 0

    const p = this.pod
    p.root.visible = true
    p.root.position.set(landGroundPos.x, landGroundPos.y + startAlt, landGroundPos.z)
    p.root.rotation.set(0, yaw + Math.PI, 0)
    p.plinthGroup.visible = true
    p.plinthGroup.position.set(0, 0, 0)
    p.capsuleGroup.visible = true
    p.capsuleGroup.position.set(0, 0, 0)
    p.doorLeftPivot.rotation.y = 0
    p.doorRightPivot.rotation.y = 0
    p.pylonLeft.rotation.z = 1.48
    p.pylonRight.rotation.z = -1.48
    p.shieldMesh.visible = false
    p.plinthGlow.visible = false
    p.cabinGlow.visible = false
    p.reentryShield.visible = true
    p.retroGroup.visible = false
    p.heatShieldMat.emissiveIntensity = 1.2
    p.naniteUniforms.uDissolve.value = 0
    p.naniteUniforms.uBaseY.value = landGroundPos.y
    for (const leg of p.legs) {
      leg.hipPivot.rotation.z = -1.28
      leg.footPivot.rotation.z = 0
    }
  }

  /** Sync 3D pod pose, bow-shock plasma, landing legs & retro-thrusters during descent (`t` in 0..1). */
  updateDescent(t: number, altitude: number, time: number, fx?: Effects) {
    if (this.phase !== 'descending') return
    const p = this.pod
    p.root.position.set(this.landPos.x, this.landPos.y + altitude, this.landPos.z)
    p.naniteUniforms.uTime.value = time

    // 0..0.72: Supersonic atmospheric plasma re-entry; 0.72..1.0: legs snap out & retro-thrusters burn!
    const bowIntensity = t < 0.68 ? 1.0 : Math.max(0, 1 - (t - 0.68) / 0.16)
    p.reentryShield.visible = bowIntensity > 0.02
    if (p.reentryShield.visible) {
      p.reentryMat.uniforms.uTime.value = time
      p.reentryMat.uniforms.uIntensity.value = bowIntensity
    }

    const legDeploy = t < 0.62 ? 0 : Math.min(1, (t - 0.62) / 0.2)
    const hipAng = T.MathUtils.lerp(-1.28, -0.34, legDeploy)
    const footAng = T.MathUtils.lerp(0, 0.34, legDeploy)
    for (const leg of p.legs) {
      leg.hipPivot.rotation.z = hipAng
      leg.footPivot.rotation.z = footAng
    }

    const retroOn = t >= 0.66
    p.retroGroup.visible = retroOn
    if (retroOn) {
      const burn = Math.sin(Math.min(1, (t - 0.66) / 0.34) * Math.PI)
      const thrust = 0.45 + burn * 0.85
      p.thrusterMat.uniforms.uTime.value = time
      p.thrusterMat.uniforms.uThrottle.value = thrust
      p.retroGroup.scale.set(1, 0.75 + thrust * 0.75, 1)
    }

    p.heatShieldMat.emissiveIntensity = 1.65 + Math.sin(time * 18) * 0.25

    // Trailing ionized plasma / dust sparks during plunge
    if (fx && altitude > 2) {
      this.sparkAccum += 1 / 60
      if (this.sparkAccum >= 0.07) {
        this.sparkAccum = 0
        fx.burst(
          new V(this.landPos.x, this.landPos.y + altitude + 1.2, this.landPos.z),
          retroOn ? 0x52f4ff : 0xff9a38,
          3,
          4.5,
        )
      }
    }
  }

  /** Lock anchored plinth at LZ, blow clamshell doors & begin upper-capsule orbital boost-back! */
  onTouchdown(landGroundPos: Vec, fx?: Effects) {
    this.phase = 'post_land'
    this.landPos.copy(landGroundPos)
    this.postTimer = 0
    this.boostBackFired = false
    this.shieldDeployFired = false
    this.reclaimFired = false
    this.sparkAccum = 0

    const p = this.pod
    p.root.visible = true
    p.root.position.set(landGroundPos.x, landGroundPos.y, landGroundPos.z)
    p.capsuleGroup.position.set(0, 0, 0)
    p.capsuleGroup.visible = true
    p.reentryShield.visible = false
    p.retroGroup.visible = false
    p.cabinGlow.visible = true
    p.heatShieldMat.emissiveIntensity = 2.2
    p.naniteUniforms.uBaseY.value = landGroundPos.y
    p.naniteUniforms.uDissolve.value = 0
    for (const leg of p.legs) {
      leg.hipPivot.rotation.z = -0.34
      leg.footPivot.rotation.z = 0.34
    }

    if (fx) {
      fx.audio.dropPodSlam(landGroundPos)
      fx.audio.dropPodHatch(landGroundPos)
      fx.burst(new V(landGroundPos.x, landGroundPos.y + 0.5, landGroundPos.z), 0x4cf4ff, 26, 9.5)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        fx.smoke(
          new V(landGroundPos.x + Math.cos(a) * 1.1, landGroundPos.y + 0.25, landGroundPos.z + Math.sin(a) * 1.1),
          new V(Math.cos(a) * 4.8, 1.35, Math.sin(a) * 4.8),
          { color: 0xcab08a, size: 1.05, grow: 2.3, life: 0.95, opacity: 0.44 },
        )
      }
    }
  }

  /** Advance post-touchdown capsule boost-back, hard-light cover plinth & IP-Denial Omnimatter dissolve. */
  updatePostLand(dt: number, time: number, fx?: Effects) {
    if (this.phase !== 'post_land') return
    this.postTimer += dt
    const t = this.postTimer
    const p = this.pod
    p.naniteUniforms.uTime.value = time
    p.heatShieldMat.emissiveIntensity = Math.max(0, 2.2 * (1 - t / 4.5))

    // 0.0..0.9s: Clamshell doors open wide; 0.9..1.25s: Doors snap shut for boost-back
    if (t < 0.9) {
      const open = Math.min(1, t / 0.24)
      p.doorLeftPivot.rotation.y = -open * 1.48
      p.doorRightPivot.rotation.y = open * 1.48
    } else if (t < 1.25) {
      const close = Math.min(1, (t - 0.9) / 0.3)
      p.doorLeftPivot.rotation.y = -(1 - close) * 1.48
      p.doorRightPivot.rotation.y = (1 - close) * 1.48
      p.cabinGlow.visible = close < 0.5
    } else if (t < 4.2) {
      // Upper flight capsule ignites cyan Mach-diamond thrusters & boosts straight back to orbit!
      if (!this.boostBackFired) {
        this.boostBackFired = true
        p.cabinGlow.visible = false
        p.retroGroup.visible = true
        fx?.audio.dropPodBoostBack(this.landPos)
      }
      const bt = t - 1.25
      const liftY = bt * bt * 24.0
      p.capsuleGroup.position.y = liftY
      p.thrusterMat.uniforms.uTime.value = time
      p.thrusterMat.uniforms.uThrottle.value = 1.25
      p.retroGroup.scale.set(1, 1.55, 1)
      const retract = Math.min(1, bt / 0.55)
      for (const leg of p.legs) {
        leg.hipPivot.rotation.z = T.MathUtils.lerp(-0.34, -1.28, retract)
        leg.footPivot.rotation.z = T.MathUtils.lerp(0.34, 0, retract)
      }
      if (liftY > 175) {
        p.capsuleGroup.visible = false
        p.retroGroup.visible = false
      }
    } else {
      p.capsuleGroup.visible = false
      p.retroGroup.visible = false
    }

    // 1.75..11.2s: Plinth projector pylons swing upright & project Aegis Hard-Light Cover Shield!
    if (t >= 1.75 && t < 11.2) {
      const dep = Math.min(1, (t - 1.75) / 0.45)
      p.pylonLeft.rotation.z = T.MathUtils.lerp(1.48, 0, dep)
      p.pylonRight.rotation.z = T.MathUtils.lerp(-1.48, 0, dep)
      if (dep > 0.72) {
        if (!this.shieldDeployFired) {
          this.shieldDeployFired = true
          p.shieldMesh.visible = true
          p.plinthGlow.visible = true
          fx?.audio.dropPodShieldDeploy(this.landPos)
        }
        p.shieldMat.uniforms.uTime.value = time
        p.shieldMat.uniforms.uDeploy.value = Math.min(1, (t - 2.05) / 0.35)
        p.shieldMat.uniforms.uOpacity.value = 1.0
        p.shieldMat.uniforms.uImpactFlash.value = 0
      }
    }

    // 11.2..13.2s: Aegis IP-Denial Omnimatter Reclamation dissolve!
    if (t >= 11.2) {
      if (!this.reclaimFired) {
        this.reclaimFired = true
        p.shieldMesh.visible = false
        p.plinthGlow.visible = false
        fx?.audio.dropPodReclaim(this.landPos)
      }
      const d = Math.min(1, (t - 11.2) / 1.9)
      p.naniteUniforms.uDissolve.value = d
      this.sparkAccum += dt
      if (fx && this.sparkAccum >= 0.14) {
        this.sparkAccum = 0
        fx.burst(new V(this.landPos.x, this.landPos.y + 0.35, this.landPos.z), 0x4cf4ff, 5, 4.4)
      }
      if (d >= 1) {
        this.clear()
      }
    }
  }

  clear() {
    this.phase = 'inactive'
    this.postTimer = 0
    this.pod.root.visible = false
    this.pod.reentryShield.visible = false
    this.pod.retroGroup.visible = false
    this.pod.shieldMesh.visible = false
    this.pod.plinthGlow.visible = false
    this.pod.cabinGlow.visible = false
  }

  dispose() {
    this.clear()
    for (const m of this.pod.ownedMaterials) m.dispose()
    this.pod.root.parent?.remove(this.pod.root)
  }
}
