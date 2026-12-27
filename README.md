# Super Soldier — Dustfall Sandbox & Blackglass Level Test

A single-player **Super Soldier** combat mechanics lab and mission test simulator built on Dustfall Range & Sector 02 Blackglass Compound (desktop keyboard and mouse). Tune Bullet Time, locational vital-shot lethality, instant-clotting resilience, Soldier of Fortune–style gore/dismemberment, caliber aim grace, and playable Super Soldier classes in Dustfall Sandbox — then toggle straight into the **Blackglass Compound Level Test** to play an open-world-style infiltration contract.

## Sector 02 — Blackglass Compound (Level Test Simulator)

Switch freely between **Dustfall Range (Sandbox)** and **Blackglass Compound (Level Test)** at any time via the **`M`** key, the top-right HUD pill, the **`Esc` menu** sector selector, or by walking up to the glowing **Sector Dispatch Console** (`F`) on the range tarmac shoulder:

- **Multi-Route Desert Research Compound (`64m × 64m`):** Approach from a south staging ridge and choose your infiltration route — assault the front security gate, slip through the west cargo dock & side airlock into the Bio-Containment Lab, or use the east stairs / your `3.0m` Super Soldier jump + dash to scale the elevated upper terrace and breach through see-through destructible observation glass.
- **Data Extraction & Virus Upload (Bio-Containment Lab):** Break into the glass-walled lab housing animated bio-containment pods, press **`F`** at the Mainframe Terminal to jack in, and hold inside the `10.5m` lab uplink tether for `12s` (pauses without losing progress if you leave) while fighting off the breaching QRF security response.
- **High-Value Target — Lead Director (`Dr. Kestrel`):** Stationed in the elevated Upper Command Suite behind panoramic destructible glass with a dedicated bodyguard detail. Features a distinct slate-white armored lab-director coat, gold **`HVT · DIRECTOR`** HUD marker, concealed chest sub-vest, unarmored head, and defensive cover behavior.
- **Stealth Patrol, Reflex Window & Exfiltration:** Guards patrol and scan vision cones with weapon-noise awareness (melee/blades stay quiet; loud firearms, shattered glass, and blasts alert nearby squads). Getting spotted triggers a `1.6s` Reflex Window (`! SPOTTED`) slowed naturally by Bullet Time before the facility alarm sounds. Complete both objectives in either order, then dash to the lit green Extraction Helipad for a contract debrief (`GHOST` / `SURGICAL` / `ASSAULT`). All Super Soldier sandbox tuning sliders, classes, and weapons stay live inside the level test.

## Core Super Soldier Mechanics

- **Instant-Clot Resilience (Vitals Only):** Both you and every enemy are Super Soldiers. Non-vital hits (arms, legs, outer torso) burst blood that **clots instantly**, leaving dark sealed wounds and brief stagger — with **zero bleedout** and no HP-chip attrition.
- **Instant Vital Kills & Caliber Aim Grace:** Hitting an enemy's **head** or **center-mass heart/sternum core** drops them immediately. Higher-caliber weapons (like the `.50 BMG K-50 Kodiak`) create a wider hydrostatic shock cavity, giving visibly larger aim grace around the heart core and over-penetrating arms.
- **Weapon-Specific Body Destruction, Dismemberment & Physics Ragdoll:** Limbs, heads, and torsos are modular anatomical hitboxes whose trauma scales faithfully to each weapon's ballistics and physics rather than exploding indiscriminately on every shot:
  - **Precision Rifles, Experimental HV-AP Pistol, Bio-Electric & Blunt Trauma** *(VX-07 5.56mm, P-42 Lancet 4.2mm HV-AP, Arc Conduit, Titan Shock Fist, thrown props)*: Kill cleanly on head or heart-core hits with flush entry wounds (and razor-tiny through-and-through pinholes on the P-42) and intact 11-bone ragdolls — limb hits wound, clot, stagger, and fracture without blowing limbs or heads completely off.
  - **Anti-Materiel & Hypersonic Cannons** *(K-50 .50 BMG, M-90 Railgun)*: 1-shot limb dismemberment, explosive cranial destruction, catastrophic chest rupture, and Level IV armor penetration.
  - **Range-Dependent Buckshot** *(SG-12 12-Gauge)*: Concentrated close-quarters blasts (`<= 8.5m`) shred limbs, pop heads, and rupture chests; distant or single stray pellets wound and kill cleanly without dismembering.
  - **Directed Thermal & Blade Weapons** *(X-4 Phaser, Phantom Katana, Solaris Lightsaber)*: The X-4 Phaser melts armor and kills heads/chests cleanly with charred scorch wounds (only searing through a limb under sustained concentrated beam exposure), while the Phantom Katana and Solaris Lightsaber perform clean decapitations and limb cleaves.
  - Dismembered Super Soldiers refuse to die — missing their weapon arm they draw a backup left-arm sidearm (or berserk-charge if both arms are gone); missing legs they limp or brace low and keep shooting until you hit their vitals. Once a vital shot drops them, a biomechanical 11-body Rapier3D physics ragdoll takes over seamlessly in real time or Bullet Time — carrying live sprint/locomotion momentum into realistic collapses with gimbal-lock-free swing-twist joint cones, decaying dying muscle tone (and brief bio-electric tetanus convulsions on Arc kills), role-weighted armor mass, rounded torso/pack & tactical boot colliders, corpse-vs-corpse stacking, bone-targeted post-mortem impacts, surface-aware 3D wall/floor impact thuds with dust plumes and blood smears, and weapon-faithful collapse physics (5.56mm dead-weight knee crumples vs. grounded `.50 BMG` off-center knockdowns, hypersonic Railgun wall slams, thermal slumps, and directional blade cleaves).
- **Live Combat Toggle (`H` or HUD Pill) & Realistic Soldier Locomotion / Fireteam AI:** Press **`H`** at any time during play to switch soldiers between **PASSIVE** and **ENGAGING** without pausing. Under live combat, every soldier moves, kneels, aims, reloads, and fights as part of a coordinated tactical fireteam:
  - **Biomechanical Locomotion & Grounded Kneeling IK:** Decoupled lower-body vs. upper-body facing (legs orient into sprint/flank travel while torso and head track targets), smooth acceleration/deceleration inertia, distance-driven non-skating strides with synced bootstep audio & sand dust puffs, analytical 2-bone leg IK so kneeling/crouching boots stay planted on the sand, articulated elbows/forearms across low-ready, sprint-carry, shouldered aim, reload, and overhand grenade wind-up stances, plus lateral corner-leaning around shipping containers and crates.
  - **Configurable Fireteam AI (`Standard` / `Advanced` / `Apex`), Navigation & Counter-Tactics:** Switch between classic **Standard**, **Advanced (Smart Squad)**, and **Apex (Spec-Ops)** AI in the `Esc` menu. A 42×42 elevation-aware tactical navigation grid with 2.5D horizon-shadowcasting sightline exposure routes flankers behind containers and outside your view cone, around live grenades, ignited barrels, thrown props, teammates (with anti-collinear spread), and up the stairs to the elevated platform. Soldiers manage per-role magazines with teammate covering fire, track Last Known Position and smoothed ballistic velocity lead (including high-jump arcs), displace immediately when destructible concrete barriers or crates are chewed down, swap tall-cover corners or feint when you hard-scope their peek angle, shoot red fuel barrels beside you for opportunistic traps, adapt with flush grenades and rear flanks after you deflect rounds with a blade, press when you reload, peel back from CQB rushes, and execute crossfire pincers and bounding overwatch across all 6 classes (Riflemen, Recon Scouts, Heavy Breachers, Field Medics, Designated Marksmen, and Assault Grenadiers).
- **Modern PBR Visuals, HDR Post-Processing & Dynamic Battlefield VFX:**
  - Physically-based `MeshStandardMaterial` / `MeshPhysicalMaterial` rendering across Dustfall Range, weapons, armor, and soldiers with procedurally generated albedo, Sobel tangent-space normal maps, and roughness maps (wind-rippled desert sand, formwork-seamed concrete, weathered painted shipping containers, brushed gunmetal receivers, stippled polymer grips, polished brass/chrome, and reflective sky-tinted glass).
  - Real-time sky-aligned `PMREM` image-based lighting (`scene.environment` & viewmodel IBL), sunlit drifting desert dust motes (slowing in Bullet Time), wet-to-clotted specular blood pools, pooled persistent bullet-hole/scorch decals, volumetric alpha-faded muzzle smoke & impact dust plumes, dynamic muzzle/explosion `PointLight` flashes, and an HDR dual-pass bloom + ACES Filmic post-processing pipeline with dynamic Bullet Time / blast / suppression color grading and subtle chromatic aberration.
- **3D Spatial Physical-Modeling Tactical Sound Design:** Sample-accurate procedural Web Audio DSP engine (`src/audioDsp.ts` & `src/audio.ts`) with multi-bus transient-preserving mastering (dedicated weapon warmth/punch bus, true soft-clip limiter, dynamic blast ambience/ear ducking), a physically modeled true-stereo Dustfall Range & desert canyon slapback convolution reverb, 3D stereo panning with rear pinna shadowing, air-absorption distance rolloff, and speed-of-sound delay. Every weapon and battlefield cue is physically modeled with round-robin multi-variant banks: Friedlander shockwave & crackling propellant gunshots across all 5 player firearms (including synced dry gunmetal SG-12 pump-action rack and low-ammo mechanical cues) and all 6 enemy classes (from integrally-suppressed Recon carbines to thunderous Marksman DMRs), weapon-specific 3-stage reload foley, ADS cloth/sling handling, dry-fire clicks, surface-aware concrete/sand/steel-deck footsteps & brass shell bounces, brittle ceramic plate shatters & visceral ballistic/cranial impacts, supersonic N-wave bullet whizzes, realistic M67 HE frag detonations with shrapnel & raining debris, military VHF tactical radio squelches, full **SmoothSwing Solaris Lightsaber** physical audio (activator-click + multi-variant SNAP-HISS ignition, magnetic-collapse retraction, seamless true-stereo projector-motor hum with real-time angular-velocity SmoothSwing Doppler & ProffieOS-style swing hum-ducking, moving-microphone comb-filter stereo-sweeping 3-beat/rush/flourish swings, modern cinema blaster/sniper deflections & Perfect Parry harmonic resonance, material-aware flesh/sever/decap/armor plasma cleaves, and surface-aware arc-welder/stone/sand carving burns), Tesla-arc discharges, and a cinematic Bullet Time time-dilation shift + real-time low-pass focus filter.
- **AAA Weapon Handling & Camera Feel:** Critically-damped mouse-look weapon sway & inertia, idle breathing sway (calmed in ADS), tactical sprint carry posture with subtle FOV surge, spring-damped jump/landing camera and viewmodel compression, reciprocating bolts, sliding reload magazines, animated SG-12 pump forend, 3-beat tactical reload choreography, near-miss suppression edge vignette, and micro camera punch.
- **Firefight Feedback & Juice:** Directional crimson hit-indicator arcs around the reticle, nearby grenade proximity warnings, metallic spinning ejected brass casings / red shotgun shells scaled by Bullet Time, subtle impact hitstop and micro camera punch on plate shatters/dismemberments/vital kills, plus **Corpse duration (`4s`–`15 min` / `Always`)** and **Respawn time (`0.5s`–`1 min`)** stepped sliders in the `Esc` menu to tune battlefield persistence and pacing.
- **Bullet Time Reflexes (`E` or Middle Mouse):** Slows world time, physics, enemies, projectiles, and gore sprays while keeping your movement and aim razor-fast. Tactical vital-zone optics highlight enemy heads and heart cores scaled live to your current weapon's caliber vital grace. Vital kills refund Focus.
- **Stacked Weapon-Type Arsenal (`1`–`5` or Scroll Wheel):** Weapons are organized into typed hotbar stacks open to every Super Soldier class — press a number key to select that weapon group, and tap the same key again to cycle through stacked weapons in that group:
  - **Slot `1` — Rifles**: **VX-07** *(5.56 Carbine)* · **K-50 Kodiak** *(.50 Cal DMR)*
  - **Slot `2` — Sidearms**: **P-42 Lancet** *(Experimental 60-round 4.2mm HV-AP Pistol)* — punches cleanly through **any ballistic plate or helmet**, **concrete Jersey barriers, crates, steel barrels, shipping containers, and lined-up soldiers** while leaving only a **tiny entry & exit pinhole** (zero dismemberment or shock grace).
  - **Slot `3` — Shotguns**: **SG-12 Shredder** *(12-Gauge Buckshot)* — CQB limb shredder (`<= 8.5m`) and clean mid-range spread.
  - **Slot `4` — Melee**: **Solaris Lightsaber** *(Fresnel GLSL plasma blade, SmoothSwing audio, 3-hit combo, `R` flourish, directional anatomical cleave, molten wall slash scars, and Right-Click Perfect Deflect)* · **Phantom Katana** *(razor-fast steel blade that cleanly decapitates and reflects incoming rounds on guard)* · **Titan Shock Fist** *(kinetic hydraulic ram & Right-Click seismic slam)*.
  - **Slot `5` — Exotic**: **M-90 Railgun** *(hypersonic EM sabot that pierces Heavy Level IV plates, helmets, and lined-up squads)* · **X-4 Phaser** *(directed thermal plasma beam that melts armor and cauterizes wounds)* · **Arc Conduit** *(bio-electric orb casting LMB Arc Bolts and RMB Arc Nova blasts)*.
- **Playable Super Soldier Classes (`Esc` Menu):**
  - **Vanguard** *(Tactical Soldier)* — Balanced Bullet Time, crisp vital optics, and versatile all-round handling.
  - **Juggernaut** *(Heavy Breacher)* — +35% caliber vital grace, heavy armor plating, low recoil, and massive impact force.
  - **Arc-Soldier** *(Bio-Electric Ops)* — Electrified rounds that sear clots and convulse enemies, with vital kills arcing to stun nearby targets.
  - **Reaper** *(Reflex Assassin)* — Deepest Bullet Time (0.15x), surgical vital optics, and fastest movement/dash.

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
2. Press **`E`** for **Bullet Time** to reveal enemy vital optics, then tap **`1`** again to swap between **VX-07 (5.56mm)** and **K-50 Kodiak (.50 Cal)** — watch the heart-core vital-grace halo expand and test limbs, headshots, and upper-chest edge shots with both calibers.
3. Switch to **`2` (P-42 Lancet)** to punch tiny high-velocity AP holes straight through concrete barriers, shipping containers, and Heavy Breacher armor, and **`3` (SG-12 12-Gauge Shotgun)** to compare close-quarters dismemberment against long-range pellets.
4. Tap **`4`** to cycle through the **Melee** stack (**Solaris Lightsaber**, **Phantom Katana**, **Titan Shock Fist**), and tap **`5`** to cycle through the **Exotic** stack (**M-90 Railgun**, **X-4 Phaser**, **Arc Conduit**).
5. Press **`H`** at any time to toggle **Combat ON / OFF** (soldiers start engaging immediately or stand down cleanly), or press **`Esc`** to choose your **Soldier class** and live-tune **Jump height (`0.5m`–`12.0m`)**, **Soldier AI (`Standard` / `Advanced` / `Apex`)**, **Bullet time scale**, **Vital grace mult**, **Gore intensity**, **Corpse duration**, **Respawn time**, and **Vital zone optics**.

| Control | Action |
| --- | --- |
| Mouse / arrows | Look |
| WASD / Shift / Space | Move / sprint / jump |
| H | Toggle live soldier combat on / off |
| M | Switch between Dustfall Sandbox & Blackglass Compound Level Test |
| E / Middle mouse | Toggle Bullet Time |
| 1–5 or wheel | Weapon groups (Rifles / Sidearms / Shotguns / Melee / Exotic — tap key to cycle stack) |
| Left mouse | Fire / strike / cast |
| Right mouse | Aim down sights / seismic slam or arc nova / katana or saber guard |
| R | Reload firearm / lightsaber flourish / replay after mission debrief |
| Q | Directional dash, or forward melee rush |
| F / Left mouse | Interact with terminal or grab / drop / throw a nearby prop |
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
- `src/range.ts`, `src/compound.ts`, `src/sector.ts`, `src/mission.ts`, `src/desert.ts`, `src/models.ts`, `src/art.ts`: procedural Dustfall Range & Blackglass Compound sectors, mission state machine & stealth-alert engine, firearms, articulated humanoids, and materials.
- `src/hud.ts`, `src/style.css`, `src/effects.ts`, `src/audio.ts`, `src/audioDsp.ts`, `src/postfx.ts`: HUD, sandbox tuning controls, physical-modeling DSP sound bank & 3D spatial tactical sound engine with true-stereo desert canyon reverb & Bullet Time filtering, volumetric smoke/decals/lights, and HDR bloom + ACES Filmic post-processing.
