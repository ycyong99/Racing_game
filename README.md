# 🏎️ Antigravity Apex - High-Fidelity 3D Supercar Racing Game

[![GitHub Repository](https://img.shields.io/badge/GitHub-ycyong99%2FRacing__game-blue?logo=github)](https://github.com/ycyong99/Racing_game)
[![Platform](https://img.shields.io/badge/Platform-Web%20%2F%20HTML5%20%2F%20WebGL-green)](#)
[![Tech Stack](https://img.shields.io/badge/Built%20With-Three.js%20%2F%20Web%20Audio%20API-orange)](#)

> **Antigravity Apex** is a photorealistic, browser-based 3D supercar racing simulator built from scratch to showcase the engineering and creative capabilities of **Google Antigravity**. Built entirely with pure WebGL, Three.js, and procedural Web Audio API synthesis, it features 4 world-class circuits, dynamic times of day, smart multi-car AI pack racing, high-fidelity vehicle physics with automatic reverse, and cockpit telemetry.

---

## ⚡ Quick Play & Live Deployment

### Play Locally
1. Clone or download the repository:
   ```bash
   git clone https://github.com/ycyong99/Racing_game.git
   ```
2. Double-click `launch.bat` (Windows) or open `index.html` directly in **Google Chrome**, **Brave**, or **Microsoft Edge**.

### 🌐 Play on the Web via GitHub Pages
You can host and play this game live on GitHub Pages with zero server setup:
1. On GitHub, navigate to your repository: [https://github.com/ycyong99/Racing_game](https://github.com/ycyong99/Racing_game).
2. Click **Settings** &rarr; **Pages** (under the "Code and automation" sidebar).
3. Under **Branch**, select `main` (or `master`) and folder `/ (root)`.
4. Click **Save**. Within a couple of minutes, your game will be live at:
   ```
   https://ycyong99.github.io/Racing_game/
   ```

---

## 📱 Apex Racer on Android (Install from Chrome)

The game installs as an app straight from Chrome, with no app store and no separate build:

1. On your Android phone, open **https://ycyong99.github.io/Racing_game/** in **Chrome**.
2. Tap **Install app**, either the banner, the in-game **INSTALL APP** button, or Chrome's **⋮** menu → *Install app*.
3. **Apex Racer** appears in your app drawer. It opens full screen, locked to landscape, and works offline.

Updates are automatic: after a new version is pushed to GitHub, the app picks it up the next time it is opened.

### Tilt Controls
Hold the phone sideways like a steering wheel. Choose a mode in **SETUP → Phone Controls**:

| Mode | Steering | Gas / Brake |
| :--- | :--- | :--- |
| **Tilt Steer + Pedals** *(default)* | Rotate the phone like a wheel | On-screen GAS / BRAKE pedals |
| **Full Tilt** | Rotate the phone like a wheel | Tip the top edge away to accelerate, towards you to brake |
| **Buttons Only** | ◀ / ▶ buttons | On-screen pedals |

* The game re-centres the tilt at the start of every race. Hold the phone the way you want to drive when the lights come on. **Re-centre Tilt** does it on demand.
* **Tilt Sensitivity** (50%–200%) and **Invert Steering** are in the same panel, with live STEER and BRAKE / GAS meters to check the sensor.
* Graphics default to the **Mobile** level on phones (no shadows, bloom or real-time streetlights). Try **Medium** or **High** on fast phones.
* Tilt needs the game served over `https://` (GitHub Pages is). It won't work from a downloaded `index.html` file.

---

## 🎮 Driving Controls (Arrow Keys & Automatic Reverse)

| Input Action | Keyboard Key | Gamepad (Xbox / PS) | Touch / Mobile |
| :--- | :--- | :--- | :--- |
| **Forward / Accelerate** | <kbd>↑</kbd> (Up Arrow) / <kbd>W</kbd> | <kbd>RT</kbd> / <kbd>R2</kbd> or <kbd>A</kbd> | GAS Pedal, or tip forward (Full Tilt) |
| **Reverse / Brake (Auto)** | <kbd>↓</kbd> (Down Arrow) / <kbd>S</kbd> | <kbd>LT</kbd> / <kbd>L2</kbd> | BRAKE Pedal, or tip back (Full Tilt) |
| **Steering (Left / Right)**| <kbd>←</kbd> / <kbd>→</kbd> (Left / Right) / <kbd>A</kbd> / <kbd>D</kbd> | Left Analog Thumbstick | Tilt like a wheel, or ◀ / ▶ Buttons |
| **Steering Sensitivity** | <kbd>[</kbd> (Softer) / <kbd>]</kbd> (Sharper) | - | Settings Slider / Presets |
| **Circuit & Time Menu** | <kbd>T</kbd> | - | Top CIRCUIT & TIME Button |
| **Drift / Handbrake** | <kbd>SPACE</kbd> | <kbd>A</kbd> / <kbd>Cross</kbd> | HANDBRAKE Button |
| **Nitrous Oxide (NOS)** | <kbd>L-SHIFT</kbd> or <kbd>N</kbd> | <kbd>X</kbd> / <kbd>Square</kbd> | NITRO Button |
| **Cycle Camera (6 Angles)**| <kbd>C</kbd> | <kbd>Y</kbd> / <kbd>Triangle</kbd> | Top CAM Button |
| **Mute / Unmute Audio** | <kbd>M</kbd> | - | Top AUDIO Button / Drawer |
| **Emergency Track Reset** | <kbd>R</kbd> | <kbd>Back / View</kbd> | UI Reset |
| **Race Settings** | <kbd>ESC</kbd> or <kbd>TAB</kbd> | <kbd>Start / Menu</kbd> | Top SETUP Button |

> **Seamless Automatic Reverse:** Holding <kbd>↓</kbd> (Down Arrow) decelerates forward motion, then **automatically engages reverse and backs up**. Tapping <kbd>↑</kbd> (Up Arrow) while reversing brakes reverse motion and automatically resumes driving forward. No manual gear shift or <kbd>R</kbd> key required!

---

## 🏁 4 World-Class Race Circuits

Antigravity Apex features 4 completely distinct procedural circuits with custom road geometry, elevation changes, and themed scenic landmarks:

1. **🏔️ Alpine Apex GP (2.5 KM)**
   * Grand Prix circuit featuring high-speed straights, sweeping banked curves, 36m mountain elevation climb, instanced 3D pine forests, grass/rock/snow slope-blended terrain, an illuminated mountain tunnel, and distant snow-capped Alpine peaks.
2. **🏜️ Akina Canyon Touge (2.8 KM)**
   * Technical mountain drift pass carving through stratified red sandstone cliffs, scanned boulders and canyon outcrops, scrub bushes and dry grass, rapid downhill S-curves, and distant flat-topped desert mesas.
3. **🌃 Neo Tokyo Expressway (3.2 KM)**
   * High-speed urban coastal highway featuring a 700m flat-out straight, detailed X-braced dual-pylon suspension bridge with vertical hangers and necklace lights over rippling Tokyo Bay water, concrete box-girder viaducts, varied architectural skyscraper towers with lit night windows and rooftop details (LED parapet crowns, helipads, HVAC, spires), and a 360° distant skyline with Mt. Fuji on the horizon.
4. **🌉 Marina Bay Street Circuit (4.8 KM)**
   * Walled-in street circuit modelled on Singapore's Grand Prix layout (traced from real circuit data): 90-degree city corners, catch fences the whole lap, an arched river bridge and the Fullerton-style hairpin, Marina Bay and the Singapore River, a three-tower hotel with a sky deck, a giant observation wheel, twin spiky theatre domes, a floating grandstand, garden "supertrees", pit building and grandstands, rain trees and a dense city skyline. Floodlit for night racing.

---

## ☀️ Dynamic Lighting & Weather Presets

Toggle lighting and atmospheric conditions at any time (<kbd>T</kbd> key):

* **☀️ Noon (Midday)**: Overhead sun, clear blue atmospheric sky, crisp shadows, calibrated dielectric PBR road textures with zero glare, and maximum visibility.
* **🌅 Dusk (Sunset)**: Golden hour horizon, burning amber-orange atmospheric haze, long cinematic shadows, and highway streetlamps.
* **🌙 Night (Midnight)**: Midnight moonlit sky, glowing car matrix LED projector headlights, illuminated neon city billboards, and sodium streetlights.
* **🌧️ Rainy Night**: Falling dynamic rain particle simulation, wet road puddles with specular reflections, and lens water droplets.
* **⚡ Cyber Twilight**: Synthwave twilight sky with glowing cyan and magenta illumination.

---

## 👥 Multi-Car AI Pack Racing & Starting Grid

* **Selectable Grid Size**: Choose between **4, 6, 8 (Default), or 10 Racers** in the Circuit or Settings menus.
* **Staggered 2-by-2 Starting Grid**: Cars line up in authentic 2-by-2 formation down the starting straight before lights turn green.
* **Smart Overtaking & Pack Avoidance**: AI hypercars read upcoming track curvature, slipstream in drafts, dynamically diverge lanes to overtake, and feature soft lateral repulsion to prevent model clipping.
* **Roster of 9 Unique Competitors**:
  * *Apex Phantom* (`#ffaa00` Amber Gold) — High aggression, daring overtaker
  * *Veloce Cyber* (`#00f0ff` Electric Cyan) — Precision apex line racer
  * *Crimson Fury* (`#ff003c` Scuderia Red) — Aggressive late-braker
  * *Cobalt Beast* (`#2563eb` Royal Blue) — High straight-line speed powerhouse
  * *Viper Green* (`#39ff14` Acid Lime) — Smooth corner carver
  * *Shadow GT* (`#22252c` Stealth Carbon) — Disciplined defender
  * *Hyper Violet* (`#a855f7` Synthwave Purple) — Technical touge drifter
  * *Solar Flare* (`#ff5500` Lava Orange) — High-line passer
  * *Silver Arrow* (`#e2e8f0` Chrome Silver) — High-speed endurance cruiser

---

## 🎯 Adjustable Steering Sensitivity

* **Sensitivity Range**: Continuous 20% to 140% steering response with live percentage readouts.
* **On-the-Fly Hotkeys**: Tap <kbd>[</kbd> to soften steering (-5%) or <kbd>]</kbd> to sharpen steering (+5%).
* **Speed-Sensitive Lock Angle & Lateral G-Clamping**: High-speed stability algorithms automatically trim maximum wheel lock at high velocity, preventing snap oversteer.

---

## 🔊 Re-Engineered Procedural Audio Synthesizer

* **100% Self-Contained**: Powered by the Web Audio API without any external MP3/WAV files.
* **Mechanical Supercar Audio**:
  * Crankshaft sub-bass rumble, primary cylinder firing pulse, and harmonic octave overtone.
  * Analog soft-saturation (`tanh`) waveshaper and flat Butterworth lowpass filter ($Q = 0.5$) preventing speech-like vocal resonances.
  * Induction airflow and turbo aspiration noise layer.
* **FX**: Tire screech friction on drift slip, wind roar scaling with speed, backfire pops on gear shifts, and Nitrous hiss.
* **Interactive Audio Control**: Instant mute/unmute via <kbd>M</kbd> or top HUD button.

---

## 🌄 Graphics & Quality Levels

Rendered with **three.js r187**. Each time of day uses a real HDR sky photograph as the background
and as the light source: it lights every surface and is what the car paint, glass and wet roads reflect.
The shadow-casting sun is aimed and coloured from the sun's position in the same image, and the fog
fades into the sky's horizon colour.

| Quality | Default on | Resolution | Shadows | Bloom / anti-aliasing / speed blur | HDR sky | Track textures & foliage LOD |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Ultra** | Desktop | up to 2x | 4096 | Yes | 2k | Full PBR (`1024–1536px`) + high-detail near / low-poly far foliage, `2800m` view |
| **High** | | up to 1.5x | 2048 | Yes | 2k | Full PBR + high-detail near / low-poly far foliage, `2650m` view |
| **Medium** | | 1x | 1024 | No | 1k | Compact `_lo` (`512px`) PBR + reduced foliage density, `2150m` view |
| **Mobile** | Phones | up to 1.25x | Off | No | 1k | Compact `_lo` (`512px`) PBR + lightweight `_lo` instanced foliage, `1600m` view |

Change it in **SETUP → Graphics Fidelity**.

### 🌲 Track Surfaces, Scenery & Distant Views
* **PBR Road Surface**: Real Poly Haven asphalt micro-grain and normal bump detail, a slightly glossy polished racing line, chipped/worn lane paint and 3D bevelled kerbs, corner-entry braking tyre marks, and mirror-like standing water puddles and wet reflections in **Rainy Night**.
* **Blended Terrain & Shoulders**: Worn gravel/dirt road shoulders transitioning into slope- and height-blended grass, dirt, rock, sand, alpine snow, and stratified sandstone cliffs.
* **Instanced Foliage & Trackside Furniture**: GPU-instanced 3D pine trees, bushes, grass clumps, and scanned boulders with automatic near/far LOD partitioning, plus corrugated W-beam Armco barriers, concrete New Jersey parapets, curved-top FIA catch fences, 150m/100m/50m braking markers, and chevron turn signs.
* **360° Horizons & Aerial Haze**: Mountain ranges, desert mesas, and distant Tokyo skyline + Mt. Fuji backdrops that dissolve smoothly into each HDR sky's horizon haze colour.

### 💨 Camera & Sense of Speed
* **Low chase camera** (default): sits low and close behind the car, swings toward the direction of travel so drifts show the car's flank, leans into corners, widens its field of view with speed and NOS, drops back under acceleration and closes in under braking, and buzzes smoothly with speed, kerbs and impacts. The classic high camera is still there as **Far Chase**.
* **Edge speed blur** from ~110 km/h (sharp centre, streaked edges), **wind streaks** at high speed, pooled **tyre smoke** and **skid marks** that stay on the road.
* **Roadside detail** that streams past: utility poles with sagging power lines, trackside billboards (invented brands) and floodlight towers.

### 🚗 Cars
Pick your car in **SETUP → Car**; any paint colour applies to it. Rivals rotate through the detailed
models in their own colours.

| Car | Based on | Desktop / phone detail |
| :--- | :--- | :--- |
| **GT Coupe** (default) | Porsche 911 Carrera 4S model by Karol Miklas (CC BY-SA 4.0) | 163k / 35k triangles |
| **Touring Classic** | BMW M3 E30 model by Martin Trafas (CC BY 4.0) | 114k / 34k triangles |
| **Sport Roadster** | Honda S2000 Ultimate Edition model by RPMRender (Sketchfab Standard) | ~150k / 32k triangles |
| **Rotary Coupe** | Mazda RX-7 Tuned model by Naudaff3D (Sketchfab Standard) | ~150k / 32k triangles |
| **Twin-Turbo GT** | Nissan R34 model by vecarz (CC BY-NC 4.0, non-commercial) | ~150k / 32k triangles |
| **Apex Concept** | The original procedural hypercar | — |

The models are de-badged, simplified, and given steerable, spinning wheels by `tools/process_car.py`
(run in Blender). Ultra/High use the detailed versions; Medium/Mobile the light ones. Credits for the cars, skies, circuit data and libraries are in [CREDITS.md](CREDITS.md).

---

## 📁 Project Structure

```
Racing_game/
├── index.html            # Main HTML5 container, HUD telemetry, modals
├── manifest.webmanifest  # Android app identity: name, icons, landscape, full screen
├── sw.js                 # Service worker: offline play & automatic updates for the installed app
├── launch.bat            # One-click Windows batch launcher
├── README.md             # Project documentation & GitHub guide
├── CREDITS.md            # Licences and attributions (three.js, HDR skies, track textures/plants, cars)
├── assets/hdri/          # HDR skies (Poly Haven, CC0) at 1k (phones) and 2k (desktop)
├── assets/cars/          # Car models (GLB, Draco + WebP): desktop and _lo phone versions
├── assets/textures/      # Track PBR texture sets (WebP): desktop (1024-1536px) and _lo phone (512px)
├── assets/scenery/       # Instanced foliage & rock models (Draco GLB): desktop and _lo phone versions
├── tools/
│   ├── process_car.py         # Blender script that builds assets/cars from the source models
│   ├── fetch_stage3_assets.py # Downloads CC0 Poly Haven source textures & models into references/stage3/
│   ├── process_stage3.py      # Blender script that builds assets/textures and assets/scenery
│   └── check_asset_budget.py  # Verifies Stage 3 asset download budget (desktop + phone _lo tiers)
├── css/
│   └── style.css         # Glassmorphism UI, speedometer, mini-map & responsive/phone layout
├── icons/                # App icon (icon.svg source + 192/512/maskable PNGs)
├── vendor/three-r187/    # three.js r187 (ES modules) + add-ons, bundled for offline play
└── js/
    ├── three-setup.js    # Loads three.js r187 modules and exposes the THREE namespace
    ├── main.js           # Game loop orchestrator, race state machine, camera director
    ├── audio.js          # Procedural Web Audio API engine & FX synthesizer
    ├── controls.js       # Keyboard, Gamepad (Xbox/PS), Touch & phone Tilt input manager
    ├── physics.js        # Vehicle physics engine, suspension roll, Pacejka drift friction
    ├── car.js            # Car models: glTF loading, paint, wheels, lights; procedural concept car
    ├── scenery.js        # Stage 3 PBR road/terrain shaders, LOD asset cache, instanced plants, city & horizons
    ├── track.js          # Procedural 3D circuits (Alpine, Canyon, Tokyo Expressway, Marina Bay)
    ├── marinabay.js      # Marina Bay street circuit: water, landmarks, city blocks, trees, pits
    ├── ai.js             # Autonomous AI rival racers with pack overtaking
    ├── environment.js    # HDR sky lighting & reflections, sun from the sky image, fog, weather
    ├── speedfx.js        # Tyre smoke, skid marks and wind streaks (pooled, allocation-free)
    ├── postprocessing.js # HDR pipeline: MSAA, bloom, edge speed blur, Neutral tone mapping
    └── hud.js            # Real-time dashboard telemetry, mini-map, lap timing
```

---

## 🛠️ Compatibility
* **Browsers**: Google Chrome (Recommended), Brave, Microsoft Edge, Mozilla Firefox, Apple Safari.
* **Graphics API**: WebGL 2.0 supported GPU.
* **Devices**: Desktop, Laptop, Tablet, Android phones (installable app with tilt controls), Gamepads.
