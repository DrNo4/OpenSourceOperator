# Super Soldier — Dustfall Sandbox

A single-player **Super Soldier** combat mechanics lab built on Dustfall Range (desktop keyboard and mouse). No levels or missions yet — designed to tune Bullet Time, locational vital-shot lethality, instant-clotting resilience, Soldier of Fortune–style gore/dismemberment, caliber aim grace, and playable Super Soldier classes.

## Core Super Soldier Mechanics

- **Instant-Clot Resilience (Vitals Only):** Both you and every enemy are Super Soldiers. Non-vital hits (arms, legs, outer torso) burst blood that **clots instantly**, leaving dark sealed wounds and brief stagger — with **zero bleedout** and no HP-chip attrition.
- **Instant Vital Kills & Caliber Aim Grace:** Hitting an enemy's **head** or **center-mass heart/sternum core** drops them immediately. Higher-caliber weapons (like the `.50 BMG K-50 Kodiak`) create a wider hydrostatic shock cavity, giving visibly larger aim grace around the heart core and over-penetrating arms.
- **Weapon-Specific Body Destruction, Dismemberment & Physics Ragdoll:** Limbs, heads, and torsos are modular anatomical hitboxes whose trauma scales faithfully to each weapon's ballistics and physics rather than exploding indiscriminately on every shot:
  - **Precision Rifles, Experimental HV-AP Pistol, Bio-Electric & Blunt Trauma** *(VX-07 5.56mm, P-42 Lancet 4.2mm HV-AP, Arc Conduit, Titan Shock Fist, thrown props)*: Kill cleanly on head or heart-core hits with flush entry wounds (and razor-tiny through-and-through pinholes on the P-42) and intact 11-bone ragdolls — limb hits wound, clot, stagger, and fracture without blowing limbs or heads completely off.
  - **Anti-Materiel & Hypersonic Cannons** *(K-50 .50 BMG, M-90 Railgun)*: 1-shot limb dismemberment, explosive cranial destruction, catastrophic chest rupture, and Level IV armor penetration.
  - **Range-Dependent Buckshot** *(SG-12 12-Gauge)*: Concentrated close-quarters blasts (`<= 8.5m`) shred limbs, pop heads, and rupture chests; distant or single stray pellets wound and kill cleanly without dismembering.
  - **Directed Thermal & Blade Weapons** *(X-4 Phaser, Rift Monoblade, Phantom Katana, Solaris Lightsaber)*: The X-4 Phaser melts armor and kills heads/chests cleanly with charred scorch wounds (only searing through a limb under sustained concentrated beam exposure), while blades and the Solaris Lightsaber perform clean decapitations and limb cleaves.
  - Dismembered Super Soldiers refuse to die — missing their weapon arm they draw a backup left-arm sidearm (or berserk-charge if both arms are gone); missing legs they limp or brace low and keep shooting until you hit their vitals. Once a vital shot drops them, a biomechanical 11-body Rapier3D physics ragdoll takes over seamlessly in real time or Bullet Time — carrying live sprint/locomotion momentum into realistic collapses with gimbal-lock-free swing-twist joint cones, decaying dying muscle tone (and brief bio-electric tetanus convulsions on Arc kills), role-weighted armor mass, rounded torso/pack & tactical boot colliders, corpse-vs-corpse stacking, bone-targeted post-mortem impacts, surface-aware 3D wall/floor impact thuds with dust plumes and blood smears, and weapon-faithful collapse physics (5.56mm dead-weight knee crumples vs. grounded `.50 BMG` off-center knockdowns, hypersonic Railgun wall slams, thermal slumps, and directional blade cleaves).
- **Live Combat Toggle (`H` or HUD Pill) & Realistic Soldier Locomotion / Fireteam AI:** Press **`H`** at any time during play to switch soldiers between **PASSIVE** and **ENGAGING** without pausing. Under live combat, every soldier moves, kneels, aims, reloads, and fights as part of a coordinated tactical fireteam:
  - **Biomechanical Locomotion & Grounded Kneeling IK:** Decoupled lower-body vs. upper-body facing (legs orient into sprint/flank travel while torso and head track targets), smooth acceleration/deceleration inertia, distance-driven non-skating strides with synced bootstep audio & sand dust puffs, analytical 2-bone leg IK so kneeling/crouching boots stay planted on the sand, articulated elbows/forearms across low-ready, sprint-carry, shouldered aim, reload, and overhand grenade wind-up stances, plus lateral corner-leaning around shipping containers and crates.
  - **Fireteam Tactics, Navigation & Suppression:** A 42×42 elevation-aware tactical navigation grid routes soldiers smoothly around containers, barriers, thrown props, teammates, and up the stairs to the elevated platform. Soldiers manage per-role magazines (kneeling or ducking behind cover to reload), track Last Known Position (no wall-hack staring), flinch and duck when near-miss rounds crack past them, sprint away from live grenades, react when squadmates drop nearby, and execute **fix-and-flank** coordination across all 6 classes (Riflemen, Recon Scouts, Heavy Breachers, Field Medics, Designated Marksmen, and Assault Grenadiers).
- **Modern PBR Visuals, HDR Post-Processing & Dynamic Battlefield VFX:**
  - Physically-based `MeshStandardMaterial` / `MeshPhysicalMaterial` rendering across Dustfall Range, weapons, armor, and soldiers with procedurally generated albedo, Sobel tangent-space normal maps, and roughness maps (wind-rippled desert sand, formwork-seamed concrete, weathered painted shipping containers, brushed gunmetal receivers, stippled polymer grips, polished brass/chrome, and reflective sky-tinted glass).
  - Real-time sky-aligned `PMREM` image-based lighting (`scene.environment` & viewmodel IBL), sunlit drifting desert dust motes (slowing in Bullet Time), wet-to-clotted specular blood pools, pooled persistent bullet-hole/scorch decals, volumetric alpha-faded muzzle smoke & impact dust plumes, dynamic muzzle/explosion `PointLight` flashes, and an HDR dual-pass bloom + ACES Filmic post-processing pipeline with dynamic Bullet Time / blast / suppression color grading and subtle chromatic aberration.
- **3D Spatial Physical-Modeling Tactical Sound Design:** Sample-accurate procedural Web Audio DSP engine (`src/audioDsp.ts` & `src/audio.ts`) with multi-bus transient-preserving mastering (dedicated weapon warmth/punch bus, true soft-clip limiter, dynamic blast ambience/ear ducking), a physically modeled true-stereo Dustfall Range & desert canyon slapback convolution reverb, 3D stereo panning with rear pinna shadowing, air-absorption distance rolloff, and speed-of-sound delay. Every weapon and battlefield cue is physically modeled with round-robin multi-variant banks: Friedlander shockwave & crackling propellant gunshots across all 5 player firearms (including synced dry gunmetal SG-12 pump-action rack and low-ammo mechanical cues) and all 6 enemy classes (from integrally-suppressed Recon carbines to thunderous Marksman DMRs), weapon-specific 3-stage reload foley, ADS cloth/sling handling, dry-fire clicks, surface-aware concrete/sand/steel-deck footsteps & brass shell bounces, brittle ceramic plate shatters & visceral ballistic/cranial impacts, supersonic N-wave bullet whizzes, realistic M67 HE frag detonations with shrapnel & raining debris, military VHF tactical radio squelches, full **SmoothSwing Solaris Lightsaber** physical audio (activator-click + multi-variant SNAP-HISS ignition, magnetic-collapse retraction, seamless true-stereo projector-motor hum with real-time angular-velocity SmoothSwing Doppler & ProffieOS-style swing hum-ducking, moving-microphone comb-filter stereo-sweeping 3-beat/rush/flourish swings, modern cinema blaster/sniper deflections & Perfect Parry harmonic resonance, material-aware flesh/sever/decap/armor plasma cleaves, and surface-aware arc-welder/stone/sand carving burns), Tesla-arc discharges, and a cinematic Bullet Time time-dilation shift + real-time low-pass focus filter.
- **AAA Weapon Handling & Camera Feel:** Critically-damped mouse-look weapon sway & inertia, idle breathing sway (calmed in ADS), tactical sprint carry posture with subtle FOV surge, spring-damped jump/landing camera and viewmodel compression, reciprocating bolts, sliding reload magazines, animated SG-12 pump forend, 3-beat tactical reload choreography, near-miss suppression edge vignette, and micro camera punch.
- **Firefight Feedback & Juice:** Directional crimson hit-indicator arcs around the reticle, nearby grenade proximity warnings, metallic spinning ejected brass casings / red shotgun shells scaled by Bullet Time, subtle impact hitstop and micro camera punch on plate shatters/dismemberments/vital kills, and a **Corpse duration (`4s`–`15 min` / `Always`)** stepped slider in the `Esc` menu to inspect ragdoll battlefields.
- **Bullet Time Reflexes (`E` or Middle Mouse):** Slows world time, physics, enemies, projectiles, and gore sprays while keeping your movement and aim razor-fast. Tactical vital-zone optics highlight enemy heads and heart cores scaled live to your current weapon's caliber vital grace. Vital kills refund Focus.
- **Exotic & Experimental Weapon Sandbox (`5` / `6` / `7` / `8`):**
  - **Slot `5` — M-90 Railgun** *(EM Lance)*: Hypersonic caseless tungsten sabot that punches straight through Heavy Level IV plates and helmets, **skewers multiple lined-up soldiers and mid-air grenades in a single shot** with an ionized cyan corkscrew plasma wake, refunds extra Focus on multi-kills, and launches ragdolls across the range.
  - **Slot `6` — X-4 Phaser** *(Thermal Plasma Beam)*: Rapid-pulse directed plasma beam that rapidly **melts ballistic plates and helmets** in showers of molten slag and leaves **cauterized orange-to-blackened scorch wounds**, smoking seared stumps, and charred severed limbs instead of crimson blood.
  - **Slot `7` — Solaris Lightsaber** *(Universal Plasma Blade)*: Available to any Super Soldier class with machined hero hilt, custom Fresnel GLSL HDR plasma sheath & rounded capsule core, physical ignition extension & holster retraction, volumetric plasma motion-blur ribbon trail, live world cyan illumination, **SmoothSwing** real-time angular Doppler hum, asymmetric 3-hit combo & `Q` lunge sweeps, `R` figure-8 flourish spin, glowing molten wall/container slash scars, **directional anatomical cleave** (aim at an arm, leg, head, or chest to slice that exact part cleanly with thermal cauterization, or slice incoming grenades out of mid-air), and **Right-Click plasma guard** with reactive parry recoil & timed/Bullet-Time **Perfect Deflect** that blasts incoming rounds — including Marksman sniper bolts — straight back along your crosshair while refunding extra Focus.
  - **Slot `8` — P-42 Lancet** *(Experimental HV-AP Pistol)*: High-capacity **60-round** precision handgun firing hyper-velocity **4.2mm tungsten armor-piercing** micro-rounds. Punches cleanly through **any ballistic plate or helmet**, **concrete Jersey barriers, crates, steel barrels, shipping containers, and lined-up soldiers** while leaving only a **tiny entry & exit pinhole** (zero dismemberment or shock grace) — pair with Bullet Time vital optics to surgically drop armored enemies straight through cover.
- **Playable Super Soldier Classes (`C` or Esc Menu):**
  - **Vanguard** *(Tactical Soldier)* — Balanced Bullet Time, crisp optics, Rift Monoblade.
  - **Juggernaut** *(Heavy Breacher)* — +35% caliber vital grace, massive dismemberment/gore force, low recoil, Titan Shock Fist & seismic slam.
  - **Arc-Soldier** *(Bio-Electric Ops)* — Electrified rounds that sear clots and convulse enemies, vital kills arc stun nearby targets, Arc Conduit bolt & nova blast.
  - **Reaper** *(Reflex Assassin)* — Deepest Bullet Time (0.15x), fastest movement/dash, Phantom Katana that cleanly decapitates and reflects enemy rounds.

## Play on another computer

**Offline file:** open `docs/index.html` in Chrome, Chromium, Edge, or Firefox. No Node install is needed.

**From source:** Node 22.12+ is required.

```bash
npm ci
npm run dev
```

Then open the local URL Vite prints and click the range to capture the mouse.

## First playtest

1. Use the **VX-07 Carbine (`1`)** to shoot an enemy's arm, head, or heart core — notice how 5.56mm wounds, fractures, clots, and drops targets cleanly with intact heads and torsos rather than blowing limbs off.
2. Press **`E`** for **Bullet Time** to reveal enemy vital optics, then switch between **`1` (5.56mm VX-07)** and **`2` (.50 Cal K-50 Kodiak)** to watch the heart-core vital-grace halo expand — test limbs, headshots, and upper-chest edge shots with both calibers to feel the leap from precision carbine to anti-materiel dismemberment.
3. Switch to **`3` (SG-12 12-Gauge Shotgun)** and compare close-quarters blasts (shredding limbs, popping heads, and rupturing chests) against long-range stray pellets (wounding and killing cleanly without dismembering).
4. Try the exotic and experimental arsenal on **`5` (M-90 Railgun)** to punch through Heavy Breacher armor and skewer multiple soldiers in one shot, **`6` (X-4 Phaser)** to melt ballistic plates, scorch intact heads/chests, and burn through limbs under sustained beam focus, **`7` (Solaris Lightsaber)** to cleave specific body parts cleanly or hold Right-Click to deflect live enemy fire straight back at them, and **`8` (P-42 Lancet)** to punch tiny high-velocity AP holes straight through concrete barriers, shipping containers, and Heavy Breacher armor to drop targets cleanly on vital hits.
5. Press **`C`** (or press **`Esc`**) to cycle through **Vanguard**, **Juggernaut**, **Arc-Soldier**, and **Reaper**, testing their Bullet Time flavor, gore/impact adaptation, and Slot **`4`** signature kits.
6. Press **`H`** at any time to toggle **Combat ON / OFF** (soldiers start engaging immediately or stand down cleanly), or press **`Esc`** to live-tune **Bullet time scale**, **Vital grace mult**, **Gore intensity**, **Corpse duration**, and **Vital zone optics**.

| Control | Action |
| --- | --- |
| Mouse / arrows | Look |
| WASD / Shift / Space | Move / sprint / jump |
| H | Toggle live soldier combat on / off |
| E / Middle mouse | Toggle Bullet Time |
| 1–8 or wheel | VX-07 / K-50 / SG-12 / Signature / M-90 Railgun / X-4 Phaser / Solaris Lightsaber / P-42 Lancet |
| C | Cycle Super Soldier class |
| Left mouse | Fire / strike / cast |
| Right mouse | Aim down sights / seismic slam or arc nova / blade or saber guard |
| R | Reload firearm |
| Q | Directional dash, or forward melee rush |
| F / Left mouse | Grab or drop a nearby prop / throw a held prop |
| V | First person / third person |
| Esc | Pause, tune or resume |

## Development

Use Node 22.12+ and `npm ci`. Run `npm run dev` for the Vite development server, `npm run build` to type-check and regenerate the portable HTML, `cp dist/* docs/` to refresh the playable copy and static icons, and `npm test` for the browser and simulation tests. Set `CHROMIUM_PATH` if Chromium isn't at `/usr/bin/chromium`. After building, `OFFLINE=1 npm test` exercises the portable file as well as the development simulation. `CAPTURE=1` saves test screenshots.

- `src/sandbox.ts`: Super Soldier 60 Hz dual-timescale simulation, locational ballistics, armor penetration, Bullet Time, and resilient dismembered soldier AI.
- `src/soldier.ts`: six articulated human soldier target classes (Rifleman, Recon, Heavy Breacher, Medic, Marksman, Grenadier) with breakable ballistic plates, detachable headgear, and held weapons.
- `src/anatomy.ts`: exact articulated OBB hitboxes, hydrostatic-shock vital grace math, directional flinch, instant-clot state, and stance drop.
- `src/locomotion.ts`: biomechanical procedural soldier locomotion engine — velocity inertia, decoupled leg/torso/head orientation, distance-driven bipedal gait, analytical 2-bone grounded leg IK for kneeling/crouching, articulated forearm/weapon stances, corner leaning, reload & grenade-throw choreography, and foot-plant event emission.
- `src/nav.ts`: elevation-aware 42×42 Dustfall Range tactical navigation grid with A* pathfinding, sightline-exposure weighting, string-pulling smoothing, stair traversal, and inter-soldier personal-space separation.
- `src/ai.ts`: Fireteam SquadCoordinator (shared LKP, fix-and-flank overwatch/flank role assignment, casualty awareness, medic suppression rally), expanded cover & corner-lean evaluator, magazine/reload state, near-miss suppression, and ballistic grenade arc solver.
- `src/ragdoll.ts`: biomechanical 11-body Rapier3D physics ragdoll with Earth-weight gravity calibration, high-iteration zero-stretch solver islands, rounded torso/pack & compound boot colliders, gimbal-lock-free swing-twist elliptical joint cones, dying neuromuscular tone decay, impact-style momentum profiles (`ballistic`, `railgun`, `thermal`, `electric`, `blade`, `blast`, `blunt`), corpse stacking, 3D multi-bone wall/floor collision detection, bone-targeted post-mortem impulses, and dynamic mid-ragdoll limb detachment.
- `src/gore.ts`: Soldier of Fortune pooled arterial sprays, pulsing stump spurts, gibs/bone/armor chunks, class-matched physics-driven severed limbs, clotted blood pools, and on-body wound seals.
- `src/archetypes.ts`, `src/weapons.ts`: playable Super Soldier classes and firearm caliber definitions.
- `src/main.ts`, `src/view.ts`: input, interpolation, cameras, and first/third-person viewmodels.
- `src/range.ts`, `src/desert.ts`, `src/models.ts`, `src/art.ts`: procedural environment, firearms, articulated humanoids, and materials.
- `src/hud.ts`, `src/style.css`, `src/effects.ts`, `src/audio.ts`, `src/audioDsp.ts`, `src/postfx.ts`: HUD, sandbox tuning controls, physical-modeling DSP sound bank & 3D spatial tactical sound engine with true-stereo desert canyon reverb & Bullet Time filtering, volumetric smoke/decals/lights, and HDR bloom + ACES Filmic post-processing.
