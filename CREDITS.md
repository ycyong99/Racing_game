# Credits & Licences

## Libraries
- **three.js r187** — © 2010-2026 three.js authors, [MIT licence](vendor/three-r187/LICENSE). Bundled in `vendor/three-r187/`.

## HDR skies (lighting and backgrounds)
All from [Poly Haven](https://polyhaven.com), licensed **CC0** (public domain). Files in `assets/hdri/`.

| Preset | Sky | Authors |
| :--- | :--- | :--- |
| Noon | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal (original), Jarod Guest (sky edits) |
| Dusk | [Belfast Sunset (Pure Sky)](https://polyhaven.com/a/belfast_sunset_puresky) | Greg Zaal (processing), Dimitrios Savva (photography), Jarod Guest (sky edits) |
| Night, Cyber (lighting) | [Kloppenheim 02 (Pure Sky)](https://polyhaven.com/a/kloppenheim_02_puresky) | Greg Zaal (original), Jarod Guest (sky edits) |
| Rain | [Overcast Soil (Pure Sky)](https://polyhaven.com/a/overcast_soil_puresky) | Sergej Majboroda (original), Jarod Guest (sky edits) |

## Track textures and plants
All from [Poly Haven](https://polyhaven.com), licensed **CC0** (public domain). Converted by
`tools/process_stage3.py` (Blender) into WebP texture sets in `assets/textures/` (desktop + `_lo` phone
tier) and Draco-compressed instanced `.glb` models in `assets/scenery/` (desktop + `_lo` phone tier).
Raw source downloads are kept locally in `references/stage3/` and are not published.

### PBR surface textures — `assets/textures/`

| Surface | Poly Haven Asset | Authors |
| :--- | :--- | :--- |
| Road asphalt (`asphalt_*`) | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel |
| Road edge gravel shoulder (`gravel_*`) | [Gravel Stones](https://polyhaven.com/a/gravel_stones) | Amal Kumar |
| Meadow & hillside grass (`grass_*`) | [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock) | Rob Tuytel |
| Forest soil & worn dirt (`dirt_*`) | [Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01) | Rob Tuytel |
| Alpine granite cliff (`alpine_rock_*`) | [Rock Face 03](https://polyhaven.com/a/rock_face_03) | Dario Barresi, Rico Cilliers |
| Canyon stratified cliff (`canyon_rock_*`) | [Sandstone Cracks](https://polyhaven.com/a/sandstone_cracks) | Rob Tuytel |
| Desert sand & canyon wash (`sand_*`) | [Sandy Gravel 02](https://polyhaven.com/a/sandy_gravel_02) | Dario Barresi |
| Viaducts, kerbs & barriers (`concrete_*`) | [Concrete Layers 02](https://polyhaven.com/a/concrete_layers_02) | Rob Tuytel |
| Pine tree bark (`pine_tree*.glb`) | [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) | Rob Tuytel |

### Foliage & rock models — `assets/scenery/`

| Model | Poly Haven Asset | Authors |
| :--- | :--- | :--- |
| Alpine pine tree (`pine_tree.glb`, `pine_tree_lo.glb`) | Bark from [Bark Brown 02](https://polyhaven.com/a/bark_brown_02); needle palette sampled from [Pine Sapling Medium](https://polyhaven.com/a/pine_sapling_medium) | Rob Tuytel, Rico Cilliers |
| Bush & canyon scrub (`shrub.glb`, `shrub_lo.glb`) | [Shrub 01](https://polyhaven.com/a/shrub_01) | Rico Cilliers |
| Grass & dry grass clumps (`grass_clump.glb`, `grass_clump_lo.glb`) | [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | Rob Tuytel, Rico Cilliers |
| Granite & sandstone boulders (`boulder.glb`, `boulder_lo.glb`) | [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02) | Greg Zaal, Rico Cilliers |

## Car models
Converted by `tools/process_car.py` (Blender) into `assets/cars/`. Source files are kept locally in
`references/` and are not published. The same attributions are shown in the game (**SETUP → Credits**).

### "GT Coupe" — `assets/cars/porsche911.glb`, `porsche911_lo.glb`
This work is based on **"(FREE) Porsche 911 Carrera 4S"**
(https://sketchfab.com/3d-models/free-porsche-911-carrera-4s-d01b254483794de3819786d93e0e1ebf)
by **Karol Miklas** (https://sketchfab.com/karolmiklas), licensed under
[CC BY-SA 4.0](http://creativecommons.org/licenses/by-sa/4.0/).
Changes: badges, crest, lettering and number plates removed; display-only coat shell, lighting rig and
baked ground shadow removed; geometry simplified (about 163k and 35k triangles); front wheels
straightened and rebuilt as steerable/spinning assemblies; transmission glass made plain transparent;
textures resized and compressed. **These modified model files are released under CC BY-SA 4.0.**

### "Touring Classic" — `assets/cars/bmw_e30.glb`, `bmw_e30_lo.glb`
This work is based on **"[FREE] BMW M3 E30"**
(https://sketchfab.com/3d-models/free-bmw-m3-e30-ac3c7013434e403e8faff87948caf422)
by **Martin Trafas** (https://sketchfab.com/Bexxie), licensed under
[CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
Changes: emblems removed and wheel-cap logos painted out; geometry simplified for the phone version
(about 34k triangles); front wheels straightened and rebuilt as steerable/spinning assemblies;
transmission glass made plain transparent; textures resized and compressed.

### "Twin-Turbo GT" — `assets/cars/r34.glb`, `r34_lo.glb`
This work is based on **"Nissan R34 Brians Fast Furious | www.vecarz.com"**
(https://sketchfab.com/3d-models/nissan-r34-brians-fast-furious-wwwvecarzcom-412aa249c2f548eebf64bdb35f3553af)
by **vecarz** (https://sketchfab.com/heynic), licensed under
[CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/). **Non-commercial use only.**
Changes: film livery, sponsor decals, badges, number plates, nitrous sticker and engine bay removed;
paint texture replaced by the game's own paint; geometry simplified for desktop and phone versions;
wheels rebuilt as steerable/spinning assemblies; textures resized and compressed.

### "Sport Roadster" — `assets/cars/s2000.glb`, `s2000_lo.glb`
Based on **"Honda S2000 Ultimate Edition"**
(https://sketchfab.com/3d-models/honda-s2000-ultimate-edition-f92c00db810c45938653cbaacd239a36)
by **RPMRender** (https://sketchfab.com/RPMRender), [Sketchfab Standard licence](https://sketchfab.com/licenses).
Changes: rescaled to real size; emblems, number plates and a floating decal layer removed; geometry
simplified; wheels rebuilt as steerable/spinning assemblies; textures resized and compressed.

### "Rotary Coupe" — `assets/cars/rx7.glb`, `rx7_lo.glb`
Based on **"Mazda RX-7 Tuned"**
(https://sketchfab.com/3d-models/mazda-rx-7-tuned-74bf6d2d2be84bc084577a7aa5d81f68)
by **Naudaff3D** (https://sketchfab.com/Naudaff3D), [Sketchfab Standard licence](https://sketchfab.com/licenses).
Changes: rescaled to real size; small hardware parts removed; geometry simplified; wheels rebuilt as
steerable/spinning assemblies; textures resized and compressed. The game adds its own cockpit for it.

The licences above cover the 3D models only. Vehicle makes, names and designs are trademarks of their
owners; this game is not affiliated with or endorsed by them.

## Circuit data
The **Marina Bay Street Circuit** centre line is traced from the Singapore outline in
[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (© Tomislav Bacinger, MIT licence),
projected to metres and smoothed by hand-tuned code. All Marina Bay buildings, bridges and landmarks are
procedural stand-ins built in `js/marinabay.js`; trackside advertising uses invented brands only.
