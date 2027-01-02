# AGENTS.md — OpenSourceOperator (Super Soldier)

Concise engineering & tuning guide for coding agents working in this repository. Keep this file tight and factual; player-facing features and controls live in `README.md`.

## Core Design Invariants (Never Break During Tuning)

1. **Super Soldier Physiology (Vitals Only, Instant Clotting):**
   - Both the player and enemy Super Soldiers clot non-vital wounds instantly with **zero bleedout** and **no generic HP-chip attrition** from limb or outer-torso hits.
   - Instant kills require **head** or **heart-core** hits (scaled by weapon caliber hydrostatic shock grace), except explicit exotic overrides (`VX-07 M-RPG`, `K-50 Cryo`, `M-90 Singularity`, heavy explosives).
   - Preserve weapon-specific trauma: precision rifles (`VX-07 5.56`), `P-42` HV-AP, `Arc Conduit`, and blunt hits wound/kill cleanly **without** blowing limbs off; anti-materiel (`K-50`, `M-90`), CQB buckshot (`<= 8.5m`), and blades sever limbs / decapitate.
2. **100% Self-Contained Single-File Build:**
   - All geometry, PBR textures, GLSL shaders, and Web Audio DSP are procedurally generated. Do **not** add runtime external network/CDN asset dependencies.
   - `npm run build` compiles to a portable single file (`dist/index.html`) via `vite-plugin-singlefile`. Whenever source or `index.html` changes, always sync the playable Pages bundle with `cp dist/* docs/` and verify `OFFLINE=1` tests.
3. **Six Sectors Share One Engine (`Sandbox`):**
   - Sectors 01–06 (`sandbox`, `mission`, `airstrike`, `stronghold`, `frontier`, `openworld`) all run on `src/sandbox.ts`. Changes to shared modules (`sandbox.ts`, `destruction.ts`, `destructibles.ts`, `ragdoll.ts`, `nav.ts`, `stronghold.ts`, `territory.ts`, `hud.ts`, `main.ts`) must preserve exact behavior in Sectors 01–05 unless explicitly requested.

## Hard-Won Physics, Destruction & Streaming Invariants

- **Rapier3D (`@dimforge/rapier3d-compat@0.19.3`) — NEVER step with `dt = 0` mid-tick:**
  - Calling `world.timestep = 0; world.step()` mid-tick to refresh broadphase blows up Rapier's contact/joint penetration stabilization and launches awake ragdolls sky-high across the map.
  - Instead, call `world.propagateModifiedBodyPositionsToColliders()`, mark modified terrain chunks `pendingBroadphaseSync`, route same-tick raycasts through `TerrainChunkManager.castRayPending` / `castRayAndGetNormalPending`, ground player/bot capsules via `samplePendingColliderY`, and clear pending state via `markBroadphaseSynced()` right after the normal end-of-tick `world.step()`.
- **Terrain Heightfields & Chunk Eviction (`src/world/terrainChunks.ts`):**
  - `ColliderDesc.heightfield` uses **column-major** indexing: `heights[ix * (nrows + 1) + iz]` (`ix` along X, `iz` along Z).
  - Always pass `wakeUp = false` to `world.removeCollider(ch.collider, false)` so rebuilding or evicting a `128m × 128m` chunk never wakes distant sleeping corpses or drops them into the void. Wake local blast ragdolls via `Sandbox.wakeDynamicBodiesNear(center, radius)` and freeze evicted-chunk ragdolls via `Ragdoll.forceSleep()`.
  - Keep active physics heightfields capped at `MAX_ACTIVE_HEIGHTFIELDS = 16`, prioritizing the `3×3` ring around the player plus hydrated base corners and hydrated squad coordinates.
- **CSG Destruction & Multi-Base Cell Streaming (`src/destruction.ts`, `src/destructibles.ts`, `src/world/cellStreamer.ts`):**
  - Global shader/physics budgets are `MAX_CARVES = 96` and `MAX_COLLAPSES = 64`. Open-world terrain craters live per chunk on `TerrainChunkManager` and pass `externalGround` to `applyCarve` — **always** exclude `rec.externalGround` from `rebuildUnifiedGroundCraters` and `purgedHadGround` so duplicate CSG patches/trimeshes are never spawned.
  - Pass uncratered `sampleTerrainHeight(x, z)` as `externalGround.floorY` so overlapping blasts on a base apron still match the pad's `slabGroup` (`padY + 0.02`) shader plane.
  - Keep `TrackedBox.streamDisabled` synced via `syncZoneColliderStreaming` so dehydrated bases disable carved sub-colliders, never falsely collapse carved upper roofs on distant blasts, and never leak enabled colliders on `MAX_CARVES` eviction.
  - Protected Minor POI meshes (`crashed_pod`, salvage crates, interactive consoles, relay/mortar cores) and all HLOD proxies must carry `userData.noCarve = true`; structural Minor POIs (`watchtower`, `roadblock`, `supply_cache`) and upright Corridor Landmark masonry/decks/barriers register `carvableBoxes` with `streamZoneId` synced via `syncZoneColliderStreaming`; base apron slabs carry `userData.carveFloorOnly = true`.
  - In `DestructibleSystem.syncAfterStructuralBlast`, always skip hidden/dehydrated panes, fixtures, and barriers (`!visible`), and maintain exact `activeSeeThroughGlassCount` accounting across streaming and reset.
- **Save/Load Hygiene (`src/world/worldSave.ts`):**
  - Validate and clamp all loaded `localStorage` data defensively (enums, `NaN`/`Infinity`, coordinate/crater bounds, repair `targetOwner` strictly `'friendly' | 'hostile'`, clamp `duration` before `elapsed <= duration`).

## Tuning Hot-Spots (Where to Look First)

| Area to Tune | Primary Files |
| --- | --- |
| Weapons, recoil, calibers, alternate ammo (`B`) | `src/weapons.ts`, `src/sandbox.ts`, `src/view.ts` |
| Grenades, strike drones, Nova delivery (`G`/`T`) | `src/grenades.ts`, `src/airstrike.ts`, `src/sandbox.ts` |
| Classes, movement, Overdrive, Exo-Glide, Drop-Pod | `src/archetypes.ts`, `src/sandbox.ts` |
| Enemy AI, Threat Tiers, squad tactics & QRF | `src/ai.ts`, `src/reinforcements.ts`, `src/nav.ts` |
| Locomotion, anatomy hitboxes, ragdolls & gore | `src/locomotion.ts`, `src/anatomy.ts`, `src/ragdoll.ts`, `src/gore.ts` |
| Sector 06 terrain, 9 bases, perks, POIs, A-Life | `src/world/terrainField.ts`, `src/world/worldDirector.ts`, `src/world/baseTemplates.ts`, `src/world/baseRepair.ts` |
| HUD, `Esc` sliders, Tactical Map, input/pointer lock | `src/hud.ts`, `src/tacticalMap.ts`, `src/main.ts`, `index.html`, `src/style.css` |
| Procedural Web Audio DSP & 3D spatial sound | `src/audioDsp.ts`, `src/audio.ts` |

## Build, Test & Formatting Workflow

- **Type-check, build & sync portable Pages bundle:**
  ```bash
  npx tsc --noEmit && npm run build && cp dist/* docs/
  ```
- **Fast iteration tests (Playwright — 11 spec files, 86 tests in `tests/`):**
  ```bash
  npx playwright test tests/openworld.spec.ts --workers=1
  OFFLINE=1 npx playwright test tests/openworld.spec.ts --workers=1
  ```
- **Full regression suite:** `npx playwright test --workers=2` (set `CHROMIUM_PATH` if Chromium is not at `/usr/bin/chromium`). Note: browser pointer-lock E2E tests (`tests/game.spec.ts`, `tests/mission.spec.ts`) can occasionally contend under parallel workers; re-run any timing failure sequentially with `--workers=1` to confirm before calling it a regression.
- **Formatting:** Prettier (`npm run format`) uses `semi: false`, `singleQuote: true`, `printWidth: 110`. Match surrounding style and avoid formatting untouched lines.
- **PR hygiene:** Keep diffs scoped, leave PRs open for human review (never merge or deploy unless explicitly asked), and keep `docs/index.html` in sync whenever runtime code changes.
