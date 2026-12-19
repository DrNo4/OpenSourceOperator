# OpenSourceOperator — Dustfall Range

A single-player combat lab for desktop keyboard and mouse. No missions or progression yet.

## Play on another computer

**Easiest:** open the hosted build in a desktop browser:

https://drno4.github.io/OpenSourceOperator/

**Offline file:** clone the repo, then open `docs/index.html` in Chrome, Chromium, Edge, or Firefox. No Node install is needed for that file.

```bash
git clone https://github.com/DrNo4/OpenSourceOperator.git
cd OpenSourceOperator
```

**From source:** Node 22.12+ is required.

```bash
git clone https://github.com/DrNo4/OpenSourceOperator.git
cd OpenSourceOperator
npm ci
npm run dev
```

Then open the local URL Vite prints. Click the range to capture the mouse.

## First playtest

1. Start with the passive targets. Walk, sprint and jump; use **V** to compare the same movements through both cameras. Check the FPS counter at your usual window size.
2. Shoot the bots, then shoot a barrel. Walk up to a crate, look at it, press **F** and left-click to throw it. Try the arc blast beside a stack.
3. Switch to the blade, line up a bot about eight meters away and press **Q** to rush and strike. Repeat with a wall in the way.
4. Press **Esc** and enable **Hostile bots**. Try defending with the blade, then switching to the rifle while moving. Enable **Invulnerable** for uninterrupted practice.

| Control | Action |
| --- | --- |
| Mouse / arrows | Look |
| WASD / Shift / Space | Move / sprint / jump |
| 1 / 2 / 3 or wheel | Rifle / arc magic / blade |
| Left mouse | Fire / cast a bolt / slash |
| Right mouse | Aim down sights / radial blast / guard against frontal shots |
| R | Reload rifle |
| Q | Directional dash, or forward rush with a blade strike |
| F / left mouse | Grab or drop a nearby prop / throw a held prop |
| V | First person / third person |
| Esc | Pause, tune or resume |

Settings apply for this session. **Reset range** restores the original targets, props and player while keeping your tuning. **Restore defaults** resets tuning. The armor accent is visible in third person. Try reducing render scale if the FPS counter drops.

## Development

Use Node 22.12+ and `npm ci`. Run `npm run dev` for the Vite development server, `npm run build` to type-check and regenerate the portable HTML, `cp dist/index.html docs/index.html` to refresh the playable copy, and `npm test` for the browser and simulation tests. Set `CHROMIUM_PATH` if Chromium isn't at `/usr/bin/chromium`. After building, `OFFLINE=1 npm test` exercises the portable file as well as the development simulation. `CAPTURE=1` saves test screenshots.

- `src/sandbox.ts`: gameplay defaults, 60 Hz Rapier simulation, damage and bot behavior.
- `src/main.ts`, `src/view.ts`: input, interpolation, cameras and first/third-person animation.
- `src/range.ts`, `src/desert.ts`, `src/models.ts`, `src/art.ts`: procedural environment, equipment, characters and materials.
- `src/hud.ts`, `src/style.css`, `src/effects.ts`: controls, HUD, sound and hit feedback.

The range uses simple local steering for bots, not mission AI or navigation meshes. It is a stylized rendering and interaction baseline, not a benchmark for a future large world. The portable build embeds third-party notices for Three.js, Rapier and the Barlow fonts.
