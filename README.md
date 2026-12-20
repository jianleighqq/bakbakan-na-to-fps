# BakbakanNaTo FPS

A fast-paced, wave-based 3D arena first-person shooter running in the browser with **Three.js (WebGL2)**, **Vite**, **procedural WebAudio synthesis**, and **custom GLB weapon models** — zero external runtime network requests.

- **Play it live**: `TODO: https://<your-github-username>.github.io/bakbakan-na-to-fps/`
- **Repository**: `TODO: https://github.com/<your-github-username>/bakbakan-na-to-fps`

---

## Game Overview

- **Genre**: Endless wave-based 3D arena FPS.
- **Objective**: Survive as many waves as possible, build your combo multiplier, and set a new high score.
- **Run Flow**:
  1. Choose a **Primary Weapon** (Slot 1) in the Loadout Terminal; **Pistol** (Slot 2) and **Combat Knife** (Slot 3) are always equipped.
  2. Each wave begins with a **3-second countdown** (`COUNTDOWN` → `PLAYING`).
  3. Enemies spawn in timed batches (capped at **20 active enemies** at once) with progressive health and speed scaling.
  4. Every **5th wave** is a **Boss Wave** featuring a **Titan Grunt** (`boss-grunt`) and escorts.
  5. Eliminating all enemies in a wave awards a wave-clear score bonus (`200 × wave`) before the next countdown begins.
- **Scoring & Combo**: Each kill awards the enemy's base `scoreValue` + `+50` headshot bonus + `+25` knife kill bonus, multiplied by an active combo (`x1` to `x5`, resetting after `4.0 s` without a kill). High score and best wave are saved to `localStorage`.
- **Pickups**: Defeated enemies have a **15% chance** to drop a **Health Pack** (`+25 HP`) or **Ammo Pack** (refills all guns in your loadout). Pickups despawn after `15 s` (blinking in the final `3 s`).
- **Lose Condition**: Reaching `0 HP` transitions to `GAME_OVER`, displaying your after-action debrief with **PLAY AGAIN** and **MAIN MENU**.

---

## Controls

| Action | Input | Notes / Settings Interaction |
| --- | --- | --- |
| Move | `W A S D` / `Arrow Keys` | Normalized diagonal movement |
| Sprint | `Shift` (while moving forward) | Increases speed; shooting/reloading/switching allowed while sprinting (`1.4×` spread) |
| Jump | `Space` | Grounded only; stands up first if crouched with headroom |
| Crouch | `C` or `Ctrl` | Default **Hold**; switchable to **Toggle** in Settings (`0.5×` speed, `0.6×` spread, `0.8×` recoil) |
| Primary Fire / Slash | `Left Mouse Button` | Auto/semi for guns; alternating diagonal slash for Knife |
| ADS / Heavy Stab | `Right Mouse Button` | Zooms & slows guns (overrides sprint); heavy stab for Knife |
| Reload | `R` | Manual reload (auto-reloads on empty mag) |
| Switch Weapon | `Q` / `E`, `1` / `2` / `3`, `Mouse Wheel` | Mouse wheel switching can be toggled in Settings |
| Pause / Resume | `Esc` / Click overlay | Releases/re-locks pointer |
| Dev Debug Tools | `F3`, `F4`, `N`, `T`, `Y` | See [Developer & Debug Tools](#developer-and-debug-tools) |

---

## Weapons

All weapon stats are data-driven in `src/weapons.js`:

| Slot | Weapon | Type | Damage | Fire / Attack Rate | Magazine | Reload Time | Move Speed | Special Behavior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Assault Rifle** | Gun (Auto) | `20` | `10 /s` | `30` | `2.0 s` | `1.00×` | Sustained automatic fire (`0.03` spread, `120` range) |
| 1 | **Shotgun** | Gun (Semi) | `14 × 8` | `1.2 /s` | `6` | `2.4 s` | `0.98×` | 8 pellets per shell (`0.09` spread, `45` range, falloff > 60%) |
| 1 | **Sniper Rifle** | Gun (Semi) | `95` | `0.8 /s` | `5` | `2.8 s` | `0.90×` | `22°` scope zoom on ADS, hides viewmodel (`0.002` spread, `250` range) |
| 2 | **Pistol** | Gun (Semi) | `25` | `5 /s` | `12` | `1.3 s` | `1.02×` | Fast-draw secondary sidearm (`0.015` spread, `80` range) |
| 3 | **Combat Knife** | Melee | `50` / `90` heavy | `1.6 /s` / `0.85 /s` | `∞` | — | `1.30×` | `60°` arc, `2×` backstab bonus, up to 2 targets/swing, wall clink |

- **Spread Modifiers**: Crouching scales spread by `0.6×` (`CROUCH_SPREAD_MULTIPLIER`) and recoil by `0.8×`; sprinting scales spread by `1.4×` (`SPRINT_SPREAD_MULTIPLIER`); jumping and movement add dynamic bloom.

---

## Enemies

All enemy meshes are built procedurally from Three.js primitives (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`) in `src/enemies/enemyModel.js` with tagged `head` (`2×` damage) and `body` hitboxes:

| Enemy | Health | Speed | Damage | Behavior | Navigation |
| --- | --- | --- | --- | --- | --- |
| **Grunt** | `100` | `4.5` | `15` | Melee (`2.0` range, `1.1 s` cooldown) | Walks, drops, and jumps up to `1.65` units |
| **Runner** | `55` | `8.2` | `10` | Fast melee (`1.8` range, `0.75 s` cooldown) | Walks, drops, and jumps up to `2.1` units |
| **Shooter** | `80` | `3.8` | `12` | Ranged (`14` preferred, `24` max, `18 u/s` projectiles) | Flow-field repositioning until clear LOS; aims at player height |
| **Titan Grunt** *(Boss)* | `450` | `3.3` | `28` | Heavy melee (`2.6` range, `1.35 s` cooldown, every 5th wave) | Uses `WALK` and `DROP_DOWN` only (takes ramps, cannot jump) |

---

## Features

- **Gameplay**: 3-slot loadout (`Primary`, `Pistol`, `Knife`), sprinting while firing, hold/toggle crouch with headroom checks, endless wave scaling, 5th-wave boss encounters, health/ammo pickups, and `localStorage` high-score tracking.
- **Weapons**: Hitscan guns with cone spread, ADS & sniper scope, per-slot ammo/cooldown persistence, holster/draw switching, and hit-frame karambit slashes/stabs/backstabs.
- **Enemies & AI**: Multi-layer 3D navigation grid, time-budgeted Dijkstra flow fields (`standard` and `no-jump` boss fields), ballistic jump arcs, obstacle/separation steering, and stuck-detection fallback.
- **Audio**: 100% procedural WebAudio synthesizer (weapon shots, reload steps, spatialized enemy SFX via `PannerNode`, footsteps, low-HP heartbeat, and clock-scheduled adaptive dark sci-fi music).
- **Visual Effects**: `EffectComposer` bloom + vignette/film-grain/low-health shader, pooled `THREE.Points` GPU particle system, pooled tracers/impacts/shell casings, boss-kill slow motion, and animated arena holograms.
- **UI & Settings**: Loadout Terminal with live 3D holographic preview, full HUD with minimap radar and kill feed, After-Action Game Over screen, Pause overlay, and live-applying Settings menu.
- **Performance**: Pooled particles/tracers/impacts/shells/projectiles/DOM damage numbers, shared enemy geometries, cached DOM updates, DPR capped at `2`, and an adaptive FPS safety net (`< 40 FPS` for `4 s` auto-switches to Low preset).

---

## WebGL2 & Graphics Architecture

- **WebGL2 Context**: Initialized via `THREE.WebGLRenderer` with `antialias: true` and `PCFSoftShadowMap` shadows (`2048×2048` directional shadow map covering the `60×60` arena), plus a startup WebGL2/WebGL capability check.
- **Dual-Pass Viewmodel Rendering**: The world scene renders first, then the isolated viewmodel scene clears only the depth buffer (`renderer.clearDepth()`) and renders on top with 3-point lighting so weapons never clip into walls.
- **Post-Processing**: `EffectComposer` runs `RenderPass` → `UnrealBloomPass` (subtle emissive bloom) → custom `ShaderPass` (vignette, subtle film grain, low-HP desaturation/red edge tint) → `OutputPass`, toggleable in Settings.
- **Procedural Textures & Particles**: Arena floor and sky gradient use offscreen `CanvasTexture`s; `src/fx/particles.js` drives up to `900` additive-blended particles in a single `THREE.Points` draw call with `Float32Array` attributes.
- **3D Assets**:
  - All 5 weapon models (`.glb`) were created by the author (`TODO: modeling tool and approximate time spent`).
  - Loaded once via `GLTFLoader`, cloned via `SkeletonUtils.clone` when skinned, auto-normalized to `targetLength`, with automatic fallback to primitive geometry if any `.glb` fails to load.

| File | Weapon | Format | Triangles | File Size |
| --- | --- | --- | --- | --- |
| `public/models/weapons/tactical_carbine.glb` | Assault Rifle | `.glb` | `1,652` | `0.14 MB` |
| `public/models/weapons/shotgun.glb` | Shotgun | `.glb` | `1,452` | `0.12 MB` |
| `public/models/weapons/sniper_rifle.glb` | Sniper Rifle | `.glb` | `2,192` | `0.18 MB` |
| `public/models/weapons/pistol.glb` | Pistol | `.glb` | `876` | `0.07 MB` |
| `public/models/weapons/karambit.glb` | Combat Knife | `.glb` | `799` | `0.09 MB` |

---

## Technical Architecture

```text
BakbakanNaToFPS/
├── .github/workflows/deploy.yml   # GitHub Pages CI/CD
├── docs/screenshots/              # Screenshot placeholders
├── public/
│   ├── favicon.svg                # Cyan sci-fi reticle favicon
│   └── models/weapons/*.glb       # 5 weapon 3D models (0.59 MB total)
├── src/
│   ├── assets/
│   │   ├── modelLoader.js         # GLTFLoader cache & clone disposal
│   │   └── modelPreview.js        # Offscreen PNG thumbnail renderer
│   ├── audio/
│   │   ├── audioManager.js        # WebAudio context, buses, voice cap, 3D listener
│   │   └── sounds.js              # Procedural SFX & generative music
│   ├── enemies/
│   │   ├── enemyTypes.js          # Data-driven enemy definitions
│   │   ├── enemyModel.js          # Shared primitive geometries & animations
│   │   ├── enemy.js               # AI state machine, ballistic jumps, Shooter LOS
│   │   └── enemyManager.js        # Spawning, flow fields, projectile/blood pools
│   ├── fx/
│   │   ├── particles.js           # Pooled THREE.Points GPU particle system
│   │   └── postProcessing.js      # EffectComposer bloom & vignette/grain pass
│   ├── game/
│   │   ├── gameState.js           # Central state machine + onStateChange
│   │   ├── waveManager.js         # Endless waves, countdowns, 5th-wave boss
│   │   ├── score.js               # Score, combo, accuracy, localStorage records
│   │   └── pickups.js             # Health & Ammo drop manager
│   ├── navigation/
│   │   ├── navGrid.js             # Multi-layer 3D grid (WALK, JUMP_UP, DROP_DOWN)
│   │   └── flowField.js           # Time-budgeted double-buffered Dijkstra
│   ├── settings/
│   │   └── settingsStore.js       # Validated settings & localStorage persistence
│   ├── ui/
│   │   ├── terminal.css           # Shared Loadout Terminal CSS design system
│   │   ├── weaponSelect.js        # Loadout Terminal menu
│   │   ├── menuPreview3D.js       # Live holographic 3D weapon preview
│   │   ├── hud.js                 # Full HUD, minimap, kill feed, F3 debug
│   │   ├── pauseMenu.js           # Pause overlay
│   │   ├── gameOver.js            # After-action debrief screen
│   │   ├── damageFeedback.js      # Red vignette & directional hit arc
│   │   └── settings.js            # Live settings modal
│   ├── arena.js                   # 60×60 procedural arena, lighting, colliders
│   ├── collision.js               # Y-first AABB, step-up, ledge assist, ramps
│   ├── input.js                   # Keyboard, pointer lock, mouse wheel, shortcuts
│   ├── player.js                  # FPS controller, crouch, sprint, health/regen
│   ├── viewmodel.js               # Multi-slot GLB viewmodel & animations
│   ├── weaponSystem.js            # 3-slot switching, hitscan, melee, pools
│   ├── weapons.js                 # Data-driven weapon & model configs
│   ├── style.css                  # Application & HUD styles
│   └── main.js                    # Entry point & event wiring
├── index.html
├── vite.config.js
├── package.json
└── LICENSE
```

```mermaid
stateDiagram-v2
    [*] --> MENU
    MENU --> COUNTDOWN: START GAME
    COUNTDOWN --> PLAYING: Countdown finishes
    PLAYING --> COUNTDOWN: Wave cleared
    COUNTDOWN --> PAUSED: Pointer lock lost (Esc)
    PLAYING --> PAUSED: Pointer lock lost (Esc)
    PAUSED --> COUNTDOWN: Click to resume
    PAUSED --> PLAYING: Click to resume
    PAUSED --> MENU: Return to Weapon Menu
    COUNTDOWN --> GAME_OVER: Player HP == 0
    PLAYING --> GAME_OVER: Player HP == 0
    GAME_OVER --> COUNTDOWN: PLAY AGAIN
    GAME_OVER --> MENU: MAIN MENU
```

```mermaid
flowchart LR
    main["main.js"] --> gs["gameState.js"]
    main --> input["input.js"]
    main --> player["player.js"] --> col["collision.js"]
    main --> ws["weaponSystem.js"] --> vm["viewmodel.js"]
    main --> em["enemyManager.js"] --> nav["navGrid.js / flowField.js"]
    main --> wm["waveManager.js"]
    main --> audio["audioManager.js / sounds.js"]
    main --> fx["particles.js / postProcessing.js"]
```

---

## Getting Started

- **Requirements**: Node.js `v22+` (tested on `v24.11.1`) and a modern desktop browser with **WebGL2**, keyboard, mouse, and **Pointer Lock** support (not designed for touch devices).

```bash
git clone <your-repo-url>
cd bakbakan-na-to-fps
npm install
npm run dev
```

To build and preview the production bundle locally:

```bash
npm run build
npm run preview
```

---

## Settings Reference

All settings are stored in `localStorage` under `bakbakan_fps_settings_v1`:

| Setting | Default | Range / Options |
| --- | --- | --- |
| `qualityPreset` | `'medium'` | `'low'`, `'medium'`, `'high'`, `'custom'` |
| `masterVolume` | `0.8` | `0.0 – 1.0` |
| `sfxVolume` | `0.85` | `0.0 – 1.0` |
| `musicVolume` | `0.45` | `0.0 – 1.0` |
| `mouseSensitivity` | `1.0` | `0.2 – 3.0` |
| `adsSensitivity` | `0.55` | `0.15 – 1.0` |
| `fov` | `75` | `60 – 110` |
| `invertY` | `false` | `true` / `false` |
| `toggleCrouch` | `false` | `true` / `false` (Hold vs Toggle) |
| `scrollSwitchWeapons` | `true` | `true` / `false` |
| `showFps` | `false` | `true` / `false` |
| `screenShake` | `'normal'` | `'off'`, `'low'`, `'normal'`, `'high'` |
| `postProcessing` | `true` | `true` / `false` |
| `shadows` | `true` | `true` / `false` |
| `particleDensity` | `'medium'` | `'low'`, `'medium'`, `'high'` |
| `crosshairColor` | `'#f8fafc'` | White, Cyan, Green, Yellow, Red |

---

## Developer & Debug Tools

> These tools are intended for development and testing only.

- `F3`: Toggle the debug overlay (FPS, player position, slot/sprint/spread/fire state, enemy count/HP, active particles/voices, nav node count/flow-field ms/jumping count, crouch state).
- `N` *(while `F3` is active)*: Toggle the 3D navigation grid & enemy path debug visualization.
- `T` / `Y` *(while `F3` is active)*: Spawn `1` random enemy / `5` random enemies.
- `F4` *(while `F3` is active)*: Toggle the live weapon model tuner (`Arrows`/`PageUp`/`PageDown` move, `Shift` + arrows rotate, `+/-` scale, `C` copies JSON config to clipboard & console).
- `F5` *(from Menu, or while `F3` is active in-game)*: Open the lazy-loaded in-game Arena Editor.

---

## Level Design and Arena Editor

Arenas are data-driven JSON layouts validated by `src/levels/levelSchema.js` and registered in `src/levels/index.js` (`defaultLevel.json`, `warehouseLevel.json`, `catwalksLevel.json`, plus custom levels saved to `localStorage`).

### Layout Schema (`version: 1`)
- `arenaSize`: Clamped between `24` and `100` units.
- `theme`: Floor colors (`floorBaseColor`, `floorTileColor`, `floorGridColor`), piece defaults (`wallColor`, `crateColor`, `pillarColor`, `coverColor`, `platformColor`, `trimColor`), `fogColor`/`fogNear`/`fogFar`, sky gradient (`skyTopColor`, `skyMidColor`, `skyBottomColor`), lighting (`ambientColor`, `ambientGroundColor`, `ambientIntensity`, `dirColor`, `dirIntensity`), and `dustColor`.
- `playerSpawns`: Array of `{ position: [x, y, z], yaw }` objects.
- `enemySpawns`: Array of `{ position: [x, y, z], weight }` objects (weighted selection with automatic fallback to safe perimeter spawns).
- `pieces` (capped at `300` pieces and `8` point lights):
  - `box`: `{ type: "box", role, position, size: [w, h, d], rotationY (90° steps), color, materialPreset ("metal" | "concrete" | "neon-trim" | "crate") }`
  - `ramp`: `{ type: "ramp", position, width, length, height, direction ("x+" | "x-" | "z+" | "z-"), color, materialPreset }`
  - `stairs`: `{ type: "stairs", position, width, length, height, steps, direction, color, materialPreset }`
  - `light`: `{ type: "light", position, color, intensity, range, effect ("none" | "pulse" | "blink" | "flicker") }`
  - `decoration`: `{ type: "decoration", kind ("ring" | "strip" | "sign"), position, size, rotationY, scale, color, animated }`

### Editor Controls
- **Camera**: Hold `Right Mouse` + drag to look, `WASD` to fly, `Q`/`E` down/up, `Shift` to boost, `T` to toggle top-down view.
- **Edit & Place**: Pick a tool in the left palette and left-click on the floor to place, or use `Select` to click pieces. `Arrow` keys move (`Shift + Up/Down` changes elevation), `R` rotates `90°`, `M` mirrors across center, `Ctrl+D` duplicates, `Delete` removes, `G` toggles `0.5`-unit grid snap, and `Ctrl+Z` / `Ctrl+Y` undo/redo (up to 60 steps).
- **Test & Save**: `P` launches a live Test Play session (returning to the editor on `Esc` or `Main Menu`), `SAVE CUSTOM` saves to `localStorage` (appearing in the Menu's Arena dropdown), and `EXPORT JSON` / `LOAD JSON` share `.json` files.
- **Tips**: Keep climbable crates `<= 1.4` units high (player jump apex), leave `>= 1.1` units vertical clearance for crouch gaps, and watch the live Validation panel for unreachable nav-grid nodes (highlighted in red).

---

## Performance Notes & Known Issues

- **Performance**: Production bundle builds in ~`0.9 s` (`dist/assets/*.js` ~`815 kB` uncompressed / `214 kB` gzipped, mostly Three.js). Total tracked repository size is `~1.0 MB`.
- **Known Issues / Limitations**:
  - Designed for desktop keyboard + mouse (Pointer Lock API); touch/mobile controls are not supported.
  - `Ctrl+W` (close tab) cannot be prevented by web pages due to browser security rules; use `C` or `Left/Right Ctrl` alone for crouching.
  - `muzzleOffset` and `ejectOffset` in `src/weapons.js` are bounding-box defaults and may need minor hand-tuning via `F3` → `F4` for exact barrel alignment.
  - Re-requesting Pointer Lock immediately after pressing `Esc` can be throttled briefly by Chromium browsers; clicking the pause overlay again resumes cleanly.

---

## Development Process

The 3D weapon `.glb` models were hand-made by the author. The JavaScript/Three.js codebase was developed iteratively with an AI coding agent under the author's direction across incremental steps: project scaffold, player controller and arena, weapon system, enemy AI and player health, wave/score/HUD loop, audio/particles/post-processing/settings polish, collision climbing fix, 3D navigation grid and flow fields, multi-weapon loadout and karambit melee, GLB model integration, sprint-shooting and crouch updates, and Loadout Terminal / Game Over / Pause UI redesigns.

---

## Built With

- **[Three.js](https://threejs.org/)** (`^0.187.0`) — MIT License — WebGL2 3D rendering, `GLTFLoader`, and `EffectComposer` post-processing.
- **[Vite](https://vite.dev/)** (`^8.4.4`) — MIT License — Dev server and production bundler.
- **[@fontsource/orbitron](https://fontsource.org/fonts/orbitron)** (`^5.3.1`) — SIL Open Font License 1.1 — Local techno heading font.
- **[@fontsource/rajdhani](https://fontsource.org/fonts/rajdhani)** (`^5.3.1`) — SIL Open Font License 1.1 — Local condensed UI font.

---

## License

Licensed under the **MIT License** — see [`LICENSE`](LICENSE) (covers both the source code and the weapon `.glb` models).

---

## Author

- **Name**: Jian Leigh L. Brigondo
- **Student ID**: 2024-0414
- **Course & Section**: BSIT - CCC181 - IT3N
