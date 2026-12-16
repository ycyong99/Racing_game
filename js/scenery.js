/**
 * Apex Racer - Stage 3 Track Surfaces, Foliage, Architecture & Horizon Scenery
 *
 * Shared asset loader with automatic Desktop ('hi') / Phone ('lo') LOD management,
 * plus shader-enhanced PBR materials and GPU-instanced roadside & distant scenery:
 *   Part 1: Real asphalt PBR road (glossy racing line, braking skid marks, worn paint,
 *           rain reflections & puddles), 3D worn kerbs, gravel/dirt shoulders, and
 *           slope/height-blended multi-biome terrain.
 *   Part 2: GPU-instanced trees, shrubs, grass clumps & boulders with near/far LODs,
 *           upgraded barriers, catch fences, distance marker boards and chevron signs.
 *   Part 3: Neo Tokyo architectural towers with lit night windows & rooftop details,
 *           suspension bridge hangers & trusses, and 360-degree mountain/skyline horizons.
 */

const _isCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

// Deterministic hash & 2D value/FBM noise for terrain relief, placement & procedural wear
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uz = fz * fz * (3.0 - 2.0 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1.0 - uz) + (c + (d - c) * ux) * uz;
}

function fbm2D(x, z, octaves = 4) {
  let val = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0.0;
  for (let i = 0; i < octaves; i++) {
    val += amp * (valueNoise2D(x * freq, z * freq) * 2.0 - 1.0);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return val / (norm || 1.0);
}

function ridgeNoise2D(x, z, octaves = 4) {
  let val = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0.0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(valueNoise2D(x * freq, z * freq) * 2.0 - 1.0);
    val += amp * (n * n);
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return val / (norm || 1.0);
}

// ============================================================================
// SHARED PBR TEXTURE & GLB SCENERY CACHE (WITH DESKTOP / PHONE LOD)
// ============================================================================

const FALLBACK_COLORS = {
  asphalt:     { diff: [44, 47, 53],   nor: [128, 128, 255], arm: [230, 222, 0] },
  gravel:      { diff: [108, 102, 94], nor: [128, 128, 255], arm: [210, 232, 0] },
  grass:       { diff: [58, 86, 44],   nor: [128, 128, 255], arm: [220, 218, 0] },
  dirt:        { diff: [92, 68, 48],   nor: [128, 128, 255], arm: [215, 230, 0] },
  alpine_rock: { diff: [104, 108, 114],nor: [128, 128, 255], arm: [205, 215, 0] },
  canyon_rock: { diff: [164, 88, 52],  nor: [128, 128, 255], arm: [205, 220, 0] },
  sand:        { diff: [168, 134, 92], nor: [128, 128, 255], arm: [225, 226, 0] },
  concrete:    { diff: [124, 128, 134],nor: [128, 128, 255], arm: [225, 220, 0] }
};

class TrackAssets {
  static lod = _isCoarsePointer ? 'lo' : 'hi';
  static texLoader = null;
  static gltfLoader = null;
  static texCache = new Map();     // "slot_map_lod" -> THREE.Texture
  static placeholders = new Map(); // "slot_map" -> 2x2 DataTexture
  static bindings = [];            // { slot, mapKey, apply: (tex) => void }
  static modelCache = new Map();   // "name_lod" -> Promise<Array<{geometry, material, name}>>
  static lodListeners = new Set();

  static getAnisotropy() {
    return this.lod === 'lo' ? 2 : 8;
  }

  static getPlaceholder(slot, mapKey) {
    const key = `${slot}_${mapKey}`;
    if (!this.placeholders.has(key)) {
      const rgb = (FALLBACK_COLORS[slot] && FALLBACK_COLORS[slot][mapKey]) || [128, 128, 128];
      const data = new Uint8Array(16);
      for (let i = 0; i < 4; i++) {
        data[i * 4] = rgb[0];
        data[i * 4 + 1] = rgb[1];
        data[i * 4 + 2] = rgb[2];
        data[i * 4 + 3] = 255;
      }
      const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
      tex.colorSpace = mapKey === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.userData.sharedAsset = true;
      tex.userData.isPlaceholder = true;
      tex.needsUpdate = true;
      this.placeholders.set(key, tex);
    }
    return this.placeholders.get(key);
  }

  static loadTexture(slot, mapKey, lod = this.lod, onReady = null) {
    const key = `${slot}_${mapKey}_${lod}`;
    if (this.texCache.has(key)) {
      const cached = this.texCache.get(key);
      if (onReady) {
        if (cached.userData.loaded) onReady(cached);
        else cached.userData.callbacks.push(onReady);
      }
      return cached;
    }

    if (!this.texLoader) this.texLoader = new THREE.TextureLoader();
    const suffix = lod === 'lo' ? '_lo' : '';
    const url = `assets/textures/${slot}_${mapKey}${suffix}.webp`;

    const tex = this.texLoader.load(
      url,
      (loaded) => {
        loaded.userData.loaded = true;
        const cbs = loaded.userData.callbacks.splice(0);
        cbs.forEach(fn => fn(loaded));
      },
      undefined,
      (err) => {
        console.warn(`Texture failed to load (${url}):`, err);
      }
    );
    tex.colorSpace = mapKey === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.getAnisotropy();
    tex.userData.sharedAsset = true;
    tex.userData.loaded = false;
    tex.userData.callbacks = onReady ? [onReady] : [];
    this.texCache.set(key, tex);
    return tex;
  }

  /**
   * Bind a PBR texture slot to a callback (e.g. setting a uniform or material map).
   * Applies an instant 2x2 placeholder immediately, swaps to the real WebP once decoded,
   * and automatically re-swaps if the player switches between Desktop ('hi') and Mobile ('lo').
   */
  static bindTexture(ownerTag, slot, mapKey, applyFn) {
    applyFn(this.getPlaceholder(slot, mapKey));
    const binding = { ownerTag, slot, mapKey, applyFn };
    this.bindings.push(binding);
    const reqLod = this.lod;
    this.loadTexture(slot, mapKey, reqLod, (tex) => {
      if (this.lod === reqLod && this.bindings.includes(binding)) {
        applyFn(tex);
      }
    });
  }

  static unbindOwner(ownerTag) {
    this.bindings = this.bindings.filter(b => b.ownerTag !== ownerTag);
  }

  static loadModelParts(name, lod = this.lod) {
    const key = `${name}_${lod}`;
    if (!this.modelCache.has(key)) {
      if (!this.gltfLoader) {
        const draco = new THREE.DRACOLoader();
        draco.setDecoderPath('vendor/three-r187/addons/libs/draco/gltf/');
        this.gltfLoader = new THREE.GLTFLoader();
        this.gltfLoader.setDRACOLoader(draco);
      }
      const suffix = lod === 'lo' ? '_lo' : '';
      const url = `assets/scenery/${name}${suffix}.glb`;
      this.modelCache.set(
        key,
        this.gltfLoader.loadAsync(url).then((gltf) => {
          const parts = [];
          gltf.scene.updateMatrixWorld(true);
          gltf.scene.traverse((obj) => {
            if (!obj.isMesh) return;
            const geo = obj.geometry.clone();
            geo.applyMatrix4(obj.matrixWorld);
            const mat = obj.material.clone();
            mat.userData.sharedAsset = true;
            ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach((k) => {
              if (mat[k]) {
                mat[k].userData.sharedAsset = true;
                mat[k].anisotropy = this.getAnisotropy();
              }
            });
            if (mat.transparent && mat.alphaTest === 0) {
              mat.transparent = false;
              mat.alphaTest = 0.42;
            }
            if (mat.alphaTest > 0) {
              mat.side = THREE.DoubleSide;
            }
            parts.push({ name: obj.name, geometry: geo, material: mat });
          });
          return parts;
        })
      );
    }
    return this.modelCache.get(key);
  }

  static setLod(newLod) {
    if (newLod === this.lod) return;
    const oldLod = this.lod;
    this.lod = newLod;

    // Re-bind all active textures to the new resolution tier
    this.bindings.forEach((b) => {
      this.loadTexture(b.slot, b.mapKey, newLod, (tex) => {
        if (this.lod === newLod && this.bindings.includes(b)) {
          b.applyFn(tex);
        }
      });
    });

    // Free textures from the unused tier to keep phone GPU memory lean
    for (const [k, tex] of this.texCache.entries()) {
      if (k.endsWith(`_${oldLod}`)) {
        tex.dispose();
        this.texCache.delete(k);
      }
    }

    this.lodListeners.forEach((fn) => fn(newLod));
  }
}

// ============================================================================
// PART 1A: ROAD SURFACE (PBR ASPHALT, WORN PAINT, RACING LINE, BRAKING RUBBER & PUDDLES)
// ============================================================================

function createRoadMarkingsTexture(trackId) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 1024, 1024);

  if (trackId === 'canyon') {
    // Weathered outer white mountain verge lines
    ctx.strokeStyle = 'rgba(222, 224, 228, 0.88)';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(36, 0); ctx.lineTo(36, 1024);
    ctx.moveTo(988, 0); ctx.lineTo(988, 1024);
    ctx.stroke();

    // Double solid yellow touge mountain road centre lines
    ctx.strokeStyle = 'rgba(232, 178, 16, 0.92)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(495, 0); ctx.lineTo(495, 1024);
    ctx.moveTo(529, 0); ctx.lineTo(529, 1024);
    ctx.stroke();
  } else if (trackId === 'city') {
    // Crisp Shuto Expressway cyan-white outer boundary lines
    ctx.strokeStyle = 'rgba(18, 212, 232, 0.92)';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(35, 0); ctx.lineTo(35, 1024);
    ctx.moveTo(989, 0); ctx.lineTo(989, 1024);
    ctx.stroke();

    // 4-lane dashed white highway dividers (64px dash + 64px gap = 8 exact cycles in 1024px)
    ctx.strokeStyle = 'rgba(226, 230, 236, 0.92)';
    ctx.lineWidth = 12;
    ctx.setLineDash([64, 64]);
    ctx.beginPath();
    ctx.moveTo(270, 0); ctx.lineTo(270, 1024);
    ctx.moveTo(512, 0); ctx.lineTo(512, 1024);
    ctx.moveTo(754, 0); ctx.lineTo(754, 1024);
    ctx.stroke();
    ctx.setLineDash([]);

    // Cat's-eye lane reflector ticks in the gaps
    ctx.fillStyle = 'rgba(180, 248, 255, 0.95)';
    for (let y = 92; y < 1024; y += 128) {
      [270, 512, 754].forEach((lx) => {
        ctx.fillRect(lx - 4, y - 5, 8, 10);
      });
    }
  } else if (trackId === 'singapore') {
    // Street circuit: crisp white track limits only (the public road's lane paint is blacked out for race week)
    ctx.strokeStyle = 'rgba(236, 238, 242, 0.95)';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(34, 0); ctx.lineTo(34, 1024);
    ctx.moveTo(990, 0); ctx.lineTo(990, 1024);
    ctx.stroke();
    // Faint ghost of the covered lane dividers
    ctx.strokeStyle = 'rgba(40, 42, 46, 0.35)';
    ctx.lineWidth = 14;
    ctx.setLineDash([96, 96]);
    ctx.beginPath();
    ctx.moveTo(352, 0); ctx.lineTo(352, 1024);
    ctx.moveTo(672, 0); ctx.lineTo(672, 1024);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Alpine GP: outer white boundary lines + inner red race verge + dashed yellow centre
    ctx.strokeStyle = 'rgba(226, 230, 236, 0.92)';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(38, 0); ctx.lineTo(38, 1024);
    ctx.moveTo(986, 0); ctx.lineTo(986, 1024);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(192, 32, 42, 0.88)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(58, 0); ctx.lineTo(58, 1024);
    ctx.moveTo(966, 0); ctx.lineTo(966, 1024);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(232, 184, 12, 0.90)';
    ctx.lineWidth = 16;
    ctx.setLineDash([64, 64]);
    ctx.beginPath();
    ctx.moveTo(512, 0); ctx.lineTo(512, 1024);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = TrackAssets.getAnisotropy();
  return tex;
}

function createRoadMaterial(track, ownerTag) {
  const markingsTex = createRoadMarkingsTexture(track.trackId);
  const trackTone = track.trackId === 'city'
    ? new THREE.Color(0x9aa2b0)
    : (track.trackId === 'canyon' ? new THREE.Color(0xa89f96) : new THREE.Color(0xa6aab2));

  const uniforms = {
    uMarkingsMap: { value: markingsTex },
    uRoadWidth: { value: track.roadWidth },
    uTrackLength: { value: track.trackLength || 2500 },
    uTileSize: { value: 3.6 },
    uMarkRepeatY: { value: Math.max(40, Math.round((track.trackLength || 2500) / 28)) },
    uWetness: { value: 0.0 }
  };

  const mat = new THREE.MeshStandardMaterial({
    color: trackTone,
    roughness: 1.0,
    metalness: 0.0,
    normalScale: new THREE.Vector2(1.05, 1.05),
    aoMapIntensity: 0.65,
    side: THREE.DoubleSide
  });

  TrackAssets.bindTexture(ownerTag, 'asphalt', 'diff', (t) => { mat.map = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'asphalt', 'nor', (t) => { mat.normalMap = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'asphalt', 'arm', (t) => {
    mat.roughnessMap = t;
    mat.needsUpdate = true;
  });

  mat.userData.roadUniforms = uniforms;
  mat.userData.markingsTex = markingsTex;
  mat.customProgramCacheKey = () => `stage3_road_${track.trackId}`;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aRoadInfo;
        varying vec4 vRoadInfo;
        varying vec3 vRoadWorldPos;
        varying float vRoadSlope;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRoadInfo = aRoadInfo;
        vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRoadSlope = 1.0 - abs(normalize(mat3(modelMatrix) * objectNormal).y);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMarkingsMap;
        uniform float uRoadWidth;
        uniform float uTrackLength;
        uniform float uTileSize;
        uniform float uMarkRepeatY;
        uniform float uWetness;
        varying vec4 vRoadInfo;
        varying vec3 vRoadWorldPos;
        varying float vRoadSlope;

        float roadHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float roadNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), u.x),
            mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float roadFbm(vec2 p) {
          float v = 0.0;
          v += 0.55 * roadNoise(p);
          v += 0.30 * roadNoise(p * 2.13 + 7.1);
          v += 0.15 * roadNoise(p * 4.41 + 19.3);
          return v;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        // Tile real Poly Haven asphalt at true physical scale (metres) with seamless loop wrap
        float tileV = floor(uTrackLength / uTileSize + 0.5);
        vec2 asphaltUv = vec2((vRoadInfo.x + 0.5) * (uRoadWidth / uTileSize), vRoadInfo.w * tileV);
        vec4 asphaltSample = texture2D(map, asphaltUv);
        // Subtle macro variation along/across the road so bitumen looks paved & weathered
        float macroPatch = roadFbm(vRoadWorldPos.xz * 0.055);
        asphaltSample.rgb *= (0.88 + 0.24 * macroPatch);
        diffuseColor *= asphaltSample;

        // Racing line groove & wheel tracks
        float dLine = abs(vRoadInfo.x - vRoadInfo.y);
        float wheelPair = exp(-pow((dLine - 0.058) / 0.048, 2.0));
        float racingGroove = clamp(smoothstep(0.22, 0.0, dLine) * 0.55 + wheelPair * 0.65, 0.0, 1.0);

        // Braking zone & cornering tyre skid streaks
        float streakNoise = roadNoise(vec2(vRoadInfo.x * 58.0, vRoadInfo.w * uTrackLength * 0.38));
        float streakFine  = roadNoise(vec2(vRoadInfo.x * 140.0 + 13.0, vRoadInfo.w * uTrackLength * 0.85));
        float skidTrack   = smoothstep(0.26, 0.02, dLine) * (0.45 + 0.55 * wheelPair);
        float skidMask    = clamp(vRoadInfo.z * skidTrack * smoothstep(0.28, 0.78, streakNoise * 0.65 + streakFine * 0.35), 0.0, 1.0);

        // Painted lane markings with multi-scale wear & aggregate chipping
        vec2 markUv = vec2(vRoadInfo.x + 0.5, vRoadInfo.w * uMarkRepeatY);
        vec4 markSample = texture2D(uMarkingsMap, markUv);

        // Crisp chequered Start/Finish line right at u near 0
        float distFromStart = min(vRoadInfo.w, 1.0 - vRoadInfo.w) * uTrackLength;
        if (distFromStart < 1.35) {
          float cx = floor((vRoadInfo.x + 0.5) * 16.0);
          float cy = floor((distFromStart + 1.35) / 0.675);
          float checker = mod(cx + cy, 2.0);
          vec3 chkCol = mix(vec3(0.10, 0.11, 0.13), vec3(0.86, 0.87, 0.89), checker);
          float edgeMask = smoothstep(0.47, 0.455, abs(vRoadInfo.x));
          markSample = mix(markSample, vec4(chkCol, 0.92), edgeMask);
        }

        float paintChip = roadFbm(vRoadWorldPos.xz * 1.9);
        float aggregateThrough = smoothstep(0.28, 0.72, asphaltSample.r);
        float trafficScuff = 1.0 - 0.38 * racingGroove - 0.45 * skidMask;
        float paintMask = markSample.a * clamp((0.52 + 0.58 * paintChip) * (0.72 + 0.34 * aggregateThrough) * trafficScuff, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, markSample.rgb, paintMask);

        // Darken asphalt along polished racing line and heavy braking rubber zones
        diffuseColor.rgb *= (1.0 - 0.15 * racingGroove);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.036, 0.040), skidMask * 0.62);

        // Puddle & wetness mask in rain
        float puddleField = roadFbm(vRoadWorldPos.xz * 0.085 + vec2(3.7, 9.2));
        float crownDrain  = 1.0 - 0.25 * exp(-pow(vRoadInfo.x / 0.16, 2.0));
        float slopeDrain  = 1.0 - clamp(vRoadSlope * 3.5, 0.0, 0.65);
        float puddleMask  = uWetness * smoothstep(0.50, 0.68, puddleField * crownDrain * slopeDrain);

        // Wet porous asphalt absorbs light and darkens markedly
        diffuseColor.rgb *= mix(1.0, 0.48, uWetness * (1.0 - 0.35 * paintMask));
        diffuseColor.rgb *= mix(1.0, 0.78, puddleMask);
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
        float roughnessFactor = roughness;
        float roadAo = 1.0;
        #ifdef USE_ROUGHNESSMAP
          vec4 texelRoughness = texture2D(roughnessMap, asphaltUv);
          roadAo = (texelRoughness.r - 1.0) * 0.55 * (1.0 - 0.8 * puddleMask) + 1.0;
          // Asphalt 02 ARM green channel holds micro-roughness; remap into realistic tarmac range
          roughnessFactor *= clamp(0.66 + texelRoughness.g * 0.30, 0.55, 0.95);
        #endif
        // Slightly glossy polished racing line + satin rubber braking streaks + worn road paint
        roughnessFactor = mix(roughnessFactor, 0.52, racingGroove * 0.72);
        roughnessFactor = mix(roughnessFactor, 0.46, skidMask * 0.55);
        roughnessFactor = mix(roughnessFactor, 0.62, paintMask * 0.65);

        // Wetness & mirror-like standing water puddles
        float wetTarmacRough = mix(0.20, 0.34, clamp(roughnessFactor, 0.0, 1.0));
        roughnessFactor = mix(roughnessFactor, wetTarmacRough, uWetness);
        roughnessFactor = mix(roughnessFactor, 0.048, puddleMask);
        `
      )
      .replace(
        '#include <aomap_fragment>',
        `
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse *= roadAo;
        #if defined(USE_ENVMAP) && defined(STANDARD)
          float dotNVRoad = saturate(dot(geometryNormal, geometryViewDir));
          reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNVRoad, roadAo, material.roughness);
        #endif
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        #if defined(USE_NORMALMAP_TANGENTSPACE)
          vec3 mapN = texture2D(normalMap, asphaltUv).xyz * 2.0 - 1.0;
          // Paint and polished rubber slightly fill in fine stone micro-voids; puddles flatten to smooth water
          float bumpAtten = (1.0 - 0.35 * paintMask - 0.22 * racingGroove) * (1.0 - 0.93 * puddleMask);
          mapN.xy *= normalScale * bumpAtten;
          // Recompute tbn with asphaltUv so tangent frame aligns with tiled road coordinates
          mat3 roadTbn = getTangentFrame(-vViewPosition, normal, asphaltUv);
          #ifdef DOUBLE_SIDED
            roadTbn[0] *= faceDirection;
            roadTbn[1] *= faceDirection;
          #endif
          normal = normalize(roadTbn * mapN);
        #endif
        `
      );
  };

  return mat;
}

/**
 * Precompute smoothed optimal racing line offset & corner-entry braking zone weights
 * for every cross-section i = 0..segs around the closed circuit spline.
 */
function computeRoadTelemetryProfile(track, segs) {
  const curv = new Float32Array(segs);
  for (let i = 0; i < segs; i++) {
    curv[i] = track.calculateCurvature(i / segs);
  }

  // Smooth curvature slightly to filter control-point micro-wiggles
  const smoothCurv = new Float32Array(segs);
  for (let i = 0; i < segs; i++) {
    let sum = 0;
    for (let k = -3; k <= 3; k++) {
      sum += curv[(i + k + segs) % segs];
    }
    smoothCurv[i] = sum / 7;
  }

  const metersPerSeg = (track.trackLength || 2500) / segs;
  const brakeLookStart = Math.max(2, Math.round(14 / metersPerSeg));
  const brakeLookEnd   = Math.max(brakeLookStart + 2, Math.round(68 / metersPerSeg));
  const entryLook      = Math.max(3, Math.round(42 / metersPerSeg));

  const rawLine = new Float32Array(segs);
  const rawBrake = new Float32Array(segs);

  for (let i = 0; i < segs; i++) {
    const cHere = smoothCurv[i];
    const cAhead = smoothCurv[(i + entryLook) % segs];
    // Note: calculateCurvature(u) = (t1 x t2).y -> positive is left turn, negative is right turn,
    // while bankedRight points right (+0.5 is right edge, -0.5 is left edge).
    // Clip inside apex at peak curvature, swing outside on approach:
    const apexTarget = Math.max(-0.35, Math.min(0.35, -cHere * 11.5));
    const entryTarget = Math.max(-0.28, Math.min(0.28, cAhead * 7.5));
    const apexWeight = Math.min(1.0, Math.abs(cHere) * 36.0);
    rawLine[i] = apexTarget * apexWeight + entryTarget * (1.0 - apexWeight);

    // Braking intensity: strong where a sharp turn lies 14-68m ahead
    let maxFutureAbs = 0;
    for (let s = brakeLookStart; s <= brakeLookEnd; s++) {
      const a = Math.abs(smoothCurv[(i + s) % segs]);
      if (a > maxFutureAbs) maxFutureAbs = a;
    }
    const decelNeed = Math.max(0, maxFutureAbs - Math.abs(cHere) * 0.45);
    let brake = Math.min(1.0, Math.max(0, (decelNeed - 0.008) * 34.0));
    // Touge / hairpin drift rubber through tight apexes as well
    const apexRubber = Math.min(0.75, Math.max(0, (Math.abs(cHere) - 0.014) * 26.0));
    // Starting grid launch rubber marks near u = 0
    const u = i / segs;
    const gridDist = Math.min(u, 1.0 - u) * (track.trackLength || 2500);
    const gridRubber = gridDist < 42 ? (1.0 - gridDist / 42) * 0.65 : 0.0;

    rawBrake[i] = Math.max(brake, apexRubber, gridRubber);
  }

  // Low-pass filter racing line & braking weights around closed loop so transitions are buttery smooth
  const lineOut = new Float32Array(segs + 1);
  const brakeOut = new Float32Array(segs + 1);
  const win = Math.max(3, Math.round(18 / metersPerSeg));
  for (let i = 0; i < segs; i++) {
    let lSum = 0, bSum = 0, count = 0;
    for (let k = -win; k <= win; k++) {
      const idx = (i + k + segs) % segs;
      lSum += rawLine[idx];
      bSum += rawBrake[idx];
      count++;
    }
    lineOut[i] = lSum / count;
    brakeOut[i] = bSum / count;
  }
  lineOut[segs] = lineOut[0];
  brakeOut[segs] = brakeOut[0];
  return { lineCenter: lineOut, brakeWear: brakeOut, smoothCurv };
}

// ============================================================================
// PART 1B: WORN 3D MOTORSPORT KERBS
// ============================================================================

function createWornKerbMaterial(col1Hex, col2Hex, ownerTag, trackId) {
  const c1 = new THREE.Color(col1Hex);
  const c2 = new THREE.Color(col2Hex);

  const uniforms = {
    uColorA: { value: c1 },
    uColorB: { value: c2 },
    uWetness: { value: 0.0 }
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    normalScale: new THREE.Vector2(0.85, 0.85),
    side: THREE.DoubleSide
  });

  TrackAssets.bindTexture(ownerTag, 'concrete', 'diff', (t) => { mat.map = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'concrete', 'nor', (t) => { mat.normalMap = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'concrete', 'arm', (t) => { mat.roughnessMap = t; mat.needsUpdate = true; });

  mat.userData.kerbUniforms = uniforms;
  mat.customProgramCacheKey = () => `stage3_kerb_${trackId}`;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aKerbWear;
        varying float vKerbWear;
        varying vec2 vKerbUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vKerbWear = aKerbWear;
        vKerbUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uWetness;
        varying float vKerbWear;
        varying vec2 vKerbUv;
        float kerbHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float kerbNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(kerbHash(i), kerbHash(i + vec2(1.0, 0.0)), u.x),
                     mix(kerbHash(i + vec2(0.0, 1.0)), kerbHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        vec2 concUv = vec2(vKerbUv.x * 0.65, vKerbUv.y * 0.35);
        vec4 concTex = texture2D(map, concUv);

        // Alternating painted kerb blocks with chamfered concrete mortar joints
        float blockPhase = fract(vKerbUv.y);
        float stripe = smoothstep(0.485, 0.515, blockPhase) * (1.0 - smoothstep(0.97, 1.0, blockPhase));
        float joint = (1.0 - smoothstep(0.0, 0.032, blockPhase)) + smoothstep(0.47, 0.50, blockPhase) * (1.0 - smoothstep(0.50, 0.53, blockPhase));
        vec3 paintCol = mix(uColorA, uColorB, stripe);

        // Chipped paint revealing raw concrete underneath + black tyre scuff marks on apexes
        float chipNoise = kerbNoise(vKerbUv * vec2(14.0, 22.0));
        float innerEdgeWear = (1.0 - smoothstep(0.05, 0.65, vKerbUv.x)) * (0.35 + 0.65 * vKerbWear);
        float rawConcreteMask = clamp(joint * 0.85 + smoothstep(0.58, 0.84, chipNoise + innerEdgeWear * 0.55), 0.0, 1.0);

        vec3 baseConcrete = concTex.rgb * 0.72;
        vec3 painted = paintCol * (0.72 + 0.38 * concTex.rgb);
        vec3 col = mix(painted, baseConcrete, rawConcreteMask);

        // Black rubber tyre scuffs concentrated on corner kerbs
        float scuffStreak = kerbNoise(vec2(vKerbUv.x * 26.0, vKerbUv.y * 5.5));
        float rubberScuff = clamp(vKerbWear * smoothstep(0.36, 0.78, scuffStreak) * (1.0 - abs(vKerbUv.x - 0.38) * 1.6), 0.0, 1.0);
        col = mix(col, vec3(0.04, 0.04, 0.045), rubberScuff * 0.72);

        col *= mix(1.0, 0.55, uWetness);
        diffuseColor.rgb *= col;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
        float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec4 texelRoughness = texture2D(roughnessMap, vec2(vKerbUv.x * 0.65, vKerbUv.y * 0.35));
          roughnessFactor *= clamp(0.62 + texelRoughness.g * 0.30, 0.5, 0.94);
        #endif
        roughnessFactor = mix(roughnessFactor, 0.24, uWetness * 0.85);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        #if defined(USE_NORMALMAP_TANGENTSPACE)
          vec2 kNuv = vec2(vKerbUv.x * 0.65, vKerbUv.y * 0.35);
          vec3 mapN = texture2D(normalMap, kNuv).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale;
          mat3 kTbn = getTangentFrame(-vViewPosition, normal, kNuv);
          #ifdef DOUBLE_SIDED
            kTbn[0] *= faceDirection;
            kTbn[1] *= faceDirection;
          #endif
          normal = normalize(kTbn * mapN);
        #endif
        `
      );
  };

  return mat;
}

// ============================================================================
// PART 1C: ROADSIDE GRAVEL / DIRT SHOULDER & MULTI-BIOME BLENDED TERRAIN
// ============================================================================

function createShoulderMaterial(trackId, ownerTag) {
  const outerSlot = trackId === 'canyon' ? 'sand' : (trackId === 'singapore' ? 'concrete' : 'dirt');
  const outerTint = trackId === 'canyon'
    ? new THREE.Color(0xc88d62)
    : (trackId === 'singapore' ? new THREE.Color(0xb4b6b8) : new THREE.Color(0x889078));

  const uniforms = {
    uOuterDiff: { value: TrackAssets.getPlaceholder(outerSlot, 'diff') },
    uOuterNor:  { value: TrackAssets.getPlaceholder(outerSlot, 'nor') },
    uOuterArm:  { value: TrackAssets.getPlaceholder(outerSlot, 'arm') },
    uOuterTint: { value: outerTint },
    uWetness:   { value: 0.0 }
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xb8b2a8,
    roughness: 1.0,
    metalness: 0.0,
    normalScale: new THREE.Vector2(0.95, 0.95),
    side: THREE.DoubleSide
  });

  TrackAssets.bindTexture(ownerTag, 'gravel', 'diff', (t) => { mat.map = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'gravel', 'nor',  (t) => { mat.normalMap = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'gravel', 'arm',  (t) => { mat.roughnessMap = t; mat.needsUpdate = true; });

  TrackAssets.bindTexture(ownerTag, outerSlot, 'diff', (t) => { uniforms.uOuterDiff.value = t; });
  TrackAssets.bindTexture(ownerTag, outerSlot, 'nor',  (t) => { uniforms.uOuterNor.value = t; });
  TrackAssets.bindTexture(ownerTag, outerSlot, 'arm',  (t) => { uniforms.uOuterArm.value = t; });

  mat.userData.shoulderUniforms = uniforms;
  mat.customProgramCacheKey = () => `stage3_shoulder_${trackId}`;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vShoulderUv;
        varying vec3 vShoulderWorld;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vShoulderUv = uv;
        vShoulderWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uOuterDiff;
        uniform sampler2D uOuterNor;
        uniform sampler2D uOuterArm;
        uniform vec3 uOuterTint;
        uniform float uWetness;
        varying vec2 vShoulderUv;
        varying vec3 vShoulderWorld;
        float shHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float shNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), u.x),
                     mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        vec2 wUv = vShoulderWorld.xz * 0.36;
        vec4 gravCol = texture2D(map, wUv);
        vec4 dirtCol = texture2D(uOuterDiff, wUv * 0.55) * vec4(uOuterTint, 1.0);
        float nEdge = shNoise(vShoulderWorld.xz * 0.45) * 0.35;
        float blendOut = smoothstep(0.18, 0.85, vShoulderUv.x + nEdge - 0.15);
        // Worn wheel-drop rut right beside the kerb
        float rut = exp(-pow((vShoulderUv.x - 0.12) / 0.09, 2.0));
        vec3 mixed = mix(gravCol.rgb, dirtCol.rgb, blendOut);
        mixed *= (1.0 - 0.18 * rut);
        mixed *= mix(1.0, 0.54, uWetness);
        diffuseColor.rgb *= mixed;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
        float roughnessFactor = roughness;
        vec2 rUv = vShoulderWorld.xz * 0.36;
        float rGrav = texture2D(roughnessMap, rUv).g;
        float rOut  = texture2D(uOuterArm, rUv * 0.55).g;
        roughnessFactor *= clamp(0.68 + mix(rGrav, rOut, smoothstep(0.2, 0.85, vShoulderUv.x)) * 0.28, 0.6, 0.96);
        roughnessFactor = mix(roughnessFactor, 0.32, uWetness * 0.8);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        #if defined(USE_NORMALMAP_TANGENTSPACE)
          vec2 nUv = vShoulderWorld.xz * 0.36;
          vec3 n1 = texture2D(normalMap, nUv).xyz * 2.0 - 1.0;
          vec3 n2 = texture2D(uOuterNor, nUv * 0.55).xyz * 2.0 - 1.0;
          vec3 mapN = normalize(mix(n1, n2, smoothstep(0.2, 0.85, vShoulderUv.x)));
          mapN.xy *= normalScale;
          mat3 sTbn = getTangentFrame(-vViewPosition, normal, nUv);
          #ifdef DOUBLE_SIDED
            sTbn[0] *= faceDirection;
            sTbn[1] *= faceDirection;
          #endif
          normal = normalize(sTbn * mapN);
        #endif
        `
      );
  };

  return mat;
}

/**
 * Multi-biome slope- and height-blended terrain PBR material.
 * Alpine blends lush grass, forest dirt, craggy grey rock, and high-altitude snow.
 * Akina Canyon blends arid sand, warm canyon scrub grass, talus dirt, and stratified red sandstone cliffs.
 */
function createBlendedTerrainMaterial(trackId, ownerTag) {
  const isCanyon = (trackId === 'canyon');
  const rockSlot = isCanyon ? 'canyon_rock' : 'alpine_rock';
  const lowSlot  = isCanyon ? 'sand' : 'grass';
  const midSlot  = isCanyon ? 'grass' : 'dirt';

  const uniforms = {
    uMidDiff:  { value: TrackAssets.getPlaceholder(midSlot, 'diff') },
    uMidNor:   { value: TrackAssets.getPlaceholder(midSlot, 'nor') },
    uMidArm:   { value: TrackAssets.getPlaceholder(midSlot, 'arm') },
    uRockDiff: { value: TrackAssets.getPlaceholder(rockSlot, 'diff') },
    uRockNor:  { value: TrackAssets.getPlaceholder(rockSlot, 'nor') },
    uRockArm:  { value: TrackAssets.getPlaceholder(rockSlot, 'arm') },
    uIsCanyon: { value: isCanyon ? 1.0 : 0.0 },
    uMobileMode: { value: TrackAssets.lod === 'lo' ? 1.0 : 0.0 },
    uWetness:  { value: 0.0 }
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    normalScale: new THREE.Vector2(1.0, 1.0)
  });

  TrackAssets.bindTexture(ownerTag, lowSlot,  'diff', (t) => { mat.map = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, lowSlot,  'nor',  (t) => { mat.normalMap = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, lowSlot,  'arm',  (t) => { mat.roughnessMap = t; mat.needsUpdate = true; });

  TrackAssets.bindTexture(ownerTag, midSlot,  'diff', (t) => { uniforms.uMidDiff.value = t; });
  TrackAssets.bindTexture(ownerTag, midSlot,  'nor',  (t) => { uniforms.uMidNor.value = t; });
  TrackAssets.bindTexture(ownerTag, midSlot,  'arm',  (t) => { uniforms.uMidArm.value = t; });

  TrackAssets.bindTexture(ownerTag, rockSlot, 'diff', (t) => { uniforms.uRockDiff.value = t; });
  TrackAssets.bindTexture(ownerTag, rockSlot, 'nor',  (t) => { uniforms.uRockNor.value = t; });
  TrackAssets.bindTexture(ownerTag, rockSlot, 'arm',  (t) => { uniforms.uRockArm.value = t; });

  mat.userData.terrainUniforms = uniforms;
  mat.customProgramCacheKey = () => `stage3_terrain_${trackId}`;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aRoadDist;
        varying float vRoadDist;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRoadDist = aRoadDist;
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMidDiff;
        uniform sampler2D uMidNor;
        uniform sampler2D uMidArm;
        uniform sampler2D uRockDiff;
        uniform sampler2D uRockNor;
        uniform sampler2D uRockArm;
        uniform float uIsCanyon;
        uniform float uMobileMode;
        uniform float uWetness;
        varying float vRoadDist;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;

        float terHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float terNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(terHash(i), terHash(i + vec2(1.0, 0.0)), u.x),
                     mix(terHash(i + vec2(0.0, 1.0)), terHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float terFbm(vec2 p) {
          return 0.55 * terNoise(p) + 0.30 * terNoise(p * 2.17 + 5.3) + 0.15 * terNoise(p * 4.31 + 11.7);
        }

        // Dual-scale anti-tiling sampler on desktop; single tap on mobile for fast phone frame rates
        vec3 sampleAntiTile(sampler2D tex, vec2 uv) {
          vec3 nearS = texture2D(tex, uv).rgb;
          if (uMobileMode > 0.5) return nearS;
          vec3 farS = texture2D(tex, uv * 0.23 + vec2(0.37, 0.61)).rgb;
          float m = terNoise(uv * 0.12);
          return mix(nearS, farS, 0.35 + 0.25 * m);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        vec3 wPos = vTerrainWorldPos;
        vec3 wNor = normalize(vTerrainWorldNormal);
        float slope = 1.0 - clamp(wNor.y, 0.0, 1.0);
        float patchN = terFbm(wPos.xz * 0.022);
        float detailN = terNoise(wPos.xz * 0.11);

        vec2 groundUv = wPos.xz * 0.11;
        // Tri-planar-like cliff projection so steep vertical canyon/mountain walls never stretch UVs!
        vec2 cliffUv = mix(
          vec2(wPos.x * 0.075, wPos.y * 0.085),
          vec2(wPos.z * 0.075, wPos.y * 0.085),
          smoothstep(0.35, 0.65, abs(wNor.x))
        );
        vec2 rockSampleUv = mix(groundUv * 0.75, cliffUv, smoothstep(0.18, 0.48, slope));

        vec3 lowCol  = sampleAntiTile(map, groundUv);
        vec3 midCol  = sampleAntiTile(uMidDiff, groundUv * 0.85);
        vec3 rockCol = sampleAntiTile(uRockDiff, rockSampleUv);

        float wMid = 0.0;
        float wRock = 0.0;
        float wSnow = 0.0;

        if (uIsCanyon < 0.5) {
          // ALPINE BIOME: lush meadow grass + worn verge/forest dirt + grey granite crags + high snowy peaks
          lowCol *= vec3(0.86, 1.02, 0.80); // rich alpine turf
          midCol *= vec3(0.82, 0.78, 0.72); // forest soil
          float vergeDirt = 1.0 - smoothstep(1.5, 11.0, vRoadDist + patchN * 4.0);
          float forestPatch = smoothstep(0.48, 0.76, patchN + slope * 0.45);
          wMid = clamp(max(vergeDirt * 0.85, forestPatch * 0.68), 0.0, 1.0);

          wRock = smoothstep(0.19, 0.42, slope + (patchN - 0.5) * 0.22 + max(0.0, (wPos.y - 34.0) * 0.008));

          // Snow accumulation on upper mountain ridges and flatter high ledges
          float snowHeight = smoothstep(42.0, 64.0, wPos.y + (patchN - 0.5) * 14.0);
          float snowLedge  = 1.0 - smoothstep(0.32, 0.62, slope);
          wSnow = clamp(snowHeight * snowLedge * smoothstep(28.0, 55.0, vRoadDist), 0.0, 1.0);
        } else {
          // AKINA CANYON BIOME: arid sand/scree + dry scrub grass + layered red sandstone cliff strata
          lowCol *= vec3(1.06, 0.84, 0.64);  // warm ochre canyon sand
          midCol *= vec3(1.08, 0.94, 0.56);  // sun-baked dry olive scrub grass

          // Scrub patches on flat canyon benches away from the immediate sandy shoulder
          float scrubBench = smoothstep(4.0, 16.0, vRoadDist) * (1.0 - smoothstep(0.14, 0.30, slope));
          wMid = clamp(scrubBench * smoothstep(0.40, 0.72, patchN), 0.0, 0.82);

          // Sedimentary sandstone strata along canyon height (macro massive beds + fine shale seams)
          float macroBed = sin(wPos.y * 0.085 + terFbm(wPos.xz * 0.008) * 2.2);
          float strataCoord = wPos.y * (0.21 + 0.06 * macroBed) + wPos.x * 0.012 + sin(wPos.z * 0.018) * 1.4 + detailN * 0.45;
          float band1 = sin(strataCoord * 3.14159);
          float band2 = sin(strataCoord * 7.7 + 1.3);
          float band3 = terNoise(vec2(strataCoord * 2.4, wPos.x * 0.02));
          vec3 terracotta = vec3(0.92, 0.44, 0.25);
          vec3 warmOchre  = vec3(1.10, 0.74, 0.45);
          vec3 ironOxide  = vec3(0.58, 0.22, 0.14);
          vec3 strataTint = mix(terracotta, warmOchre, smoothstep(-0.4, 0.6, band1 * 0.75 + macroBed * 0.35));
          strataTint = mix(strataTint, ironOxide, smoothstep(0.42, 0.9, band2) * 0.58);
          strataTint *= (0.82 + 0.32 * band3);
          rockCol *= strataTint * 1.18;

          wRock = smoothstep(0.15, 0.36, slope + (patchN - 0.5) * 0.18);
        }

        vec3 blended = mix(lowCol, midCol, wMid);
        blended = mix(blended, rockCol, wRock);
        if (wSnow > 0.001) {
          vec3 snowCol = vec3(0.88, 0.91, 0.96) * (0.90 + 0.14 * detailN);
          blended = mix(blended, snowCol, wSnow);
        }

        // Subtle macro light/shadow variation so hillsides read with natural depth
        blended *= (0.86 + 0.26 * patchN);
        blended *= mix(1.0, 0.62, uWetness * (1.0 - wSnow));
        diffuseColor.rgb *= blended;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
        float roughnessFactor = roughness;
        vec2 tGuv = vTerrainWorldPos.xz * 0.11;
        float tSlope = 1.0 - clamp(normalize(vTerrainWorldNormal).y, 0.0, 1.0);
        float rLow  = texture2D(roughnessMap, tGuv).g;
        float rRock = texture2D(uRockArm, tGuv * 0.75).g;
        float rMix  = mix(rLow, rRock, smoothstep(0.18, 0.42, tSlope));
        roughnessFactor *= clamp(0.72 + rMix * 0.24, 0.68, 0.97);
        roughnessFactor = mix(roughnessFactor, 0.42, uWetness * 0.7);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        #if defined(USE_NORMALMAP_TANGENTSPACE)
          vec3 tWPos = vTerrainWorldPos;
          vec3 tWNor = normalize(vTerrainWorldNormal);
          float nSlope = 1.0 - clamp(tWNor.y, 0.0, 1.0);
          vec2 nGroundUv = tWPos.xz * 0.11;
          vec2 nCliffUv = mix(
            vec2(tWPos.x * 0.075, tWPos.y * 0.085),
            vec2(tWPos.z * 0.075, tWPos.y * 0.085),
            smoothstep(0.35, 0.65, abs(tWNor.x))
          );
          vec3 mapN;
          vec2 activeUv;
          if (uMobileMode > 0.5) {
            // Single normal tap on mobile
            bool useRock = nSlope > 0.28;
            activeUv = useRock ? nCliffUv : nGroundUv;
            mapN = (useRock ? texture2D(uRockNor, activeUv) : texture2D(normalMap, activeUv)).xyz * 2.0 - 1.0;
          } else {
            vec3 nLow  = texture2D(normalMap, nGroundUv).xyz * 2.0 - 1.0;
            vec3 nMid  = texture2D(uMidNor, nGroundUv * 0.85).xyz * 2.0 - 1.0;
            vec3 nRock = texture2D(uRockNor, mix(nGroundUv * 0.75, nCliffUv, smoothstep(0.18, 0.48, nSlope))).xyz * 2.0 - 1.0;
            float rockMix = smoothstep(0.18, 0.42, nSlope);
            mapN = normalize(mix(mix(nLow, nMid, 0.35), nRock, rockMix));
            activeUv = mix(nGroundUv, nCliffUv, rockMix);
          }
          mapN.xy *= normalScale;
          mat3 tTbn = getTangentFrame(-vViewPosition, normal, activeUv);
          normal = normalize(tTbn * mapN);
        #endif
        `
      );
  };

  return mat;
}

/**
 * Textured PBR concrete material for tunnel arches, bridge piers, viaduct decks and parapet walls.
 */
function createConcreteMaterial(colorHex, ownerTag, repeatScale = 1.0) {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.92,
    metalness: 0.0,
    normalScale: new THREE.Vector2(0.7, 0.7),
    side: THREE.DoubleSide
  });
  TrackAssets.bindTexture(ownerTag, 'concrete', 'diff', (t) => { mat.map = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'concrete', 'nor',  (t) => { mat.normalMap = t; mat.needsUpdate = true; });
  TrackAssets.bindTexture(ownerTag, 'concrete', 'arm',  (t) => { mat.roughnessMap = t; mat.needsUpdate = true; });
  mat.userData.repeatScale = repeatScale;
  return mat;
}

// ============================================================================
// PART 2A: DETERMINISTIC DUAL-LOD GPU-INSTANCED PLANTS & ROCKS CONTROLLER
// ============================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class TrackSceneryController {
  constructor(track) {
    this.track = track;
    this.group = new THREE.Group();
    track.group.add(this.group);

    this.quality = track.quality || (TrackAssets.lod === 'lo' ? 'mobile' : 'ultra');
    this.timeOfDay = track.timeOfDay || 'noon';
    this.disposed = false;

    this.layers = [];
    this.horizonGroup = null;
    this.nightWindowMaterials = [];
    this.lastCullPos = new THREE.Vector3(Infinity, Infinity, Infinity);

    this._onLodChange = () => {
      if (!this.disposed) this.refreshAllLayers(true);
    };
    TrackAssets.lodListeners.add(this._onLodChange);

    track.onDisposedCallbacks = track.onDisposedCallbacks || [];
    track.onDisposedCallbacks.push(() => this.dispose());
  }

  dispose() {
    this.disposed = true;
    TrackAssets.lodListeners.delete(this._onLodChange);
    this.layers.forEach((layer) => {
      layer.nearMeshes.forEach((m) => { this.group.remove(m); m.dispose(); });
      layer.farMeshes.forEach((m) => { this.group.remove(m); m.dispose(); });
    });
    this.layers = [];
  }

  setQuality(q) {
    this.quality = q;
    this.refreshAllLayers(true);
    if (this.horizonGroup) {
      // Scale horizon backdrop slightly closer when camera.far shrinks on mobile so it stays inside the far clip plane
      const s = q === 'mobile' ? 0.72 : (q === 'medium' ? 0.88 : 1.0);
      this.horizonGroup.scale.set(s, q === 'mobile' ? 0.78 : s, s);
    }
  }

  setTimeOfDay(time) {
    this.timeOfDay = time;
    const isLit = (time === 'night' || time === 'dusk' || time === 'sunset' || time === 'rain' || time === 'cyber');
    const intensity = time === 'night' ? 1.18 : (time === 'cyber' ? 1.35 : (time === 'rain' ? 1.08 : (isLit ? 0.72 : 0.03)));
    this.nightWindowMaterials.forEach((mat) => {
      mat.emissiveIntensity = intensity * (mat.userData.baseGlow || 1.0);
    });
    if (this.onTimeOfDayChanged) {
      this.onTimeOfDayChanged(time);
    }
  }

  /**
   * Register a GPU-instanced prop/plant layer with automatic Near ('hi') & Far ('lo') LODs.
   * placements: Array<{ x, y, z, scaleX, scaleY, scaleZ, rotY, tiltX, tiltZ, color: [r,g,b] }>
   * tiers: {
   *   ultra:  { density, near, far, shadowNear },
   *   high:   { density, near, far, shadowNear },
   *   medium: { density, near, far, shadowNear },
   *   mobile: { density, near, far, shadowNear }
   * }
   */
  addInstancedLayer(modelName, placements, tiers) {
    if (!placements || placements.length === 0) return;
    const N = placements.length;
    const positions = new Float32Array(N * 3);
    const matrices = new Float32Array(N * 16);
    const colors = new Float32Array(N * 3);

    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();

    for (let i = 0; i < N; i++) {
      const p = placements[i];
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;

      tmpPos.set(p.x, p.y, p.z);
      tmpEuler.set(p.tiltX || 0, p.rotY || 0, p.tiltZ || 0, 'YXZ');
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(p.scaleX || p.scale || 1, p.scaleY || p.scale || 1, p.scaleZ || p.scale || 1);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      tmpMat.toArray(matrices, i * 16);

      const c = p.color || [1, 1, 1];
      colors[i * 3] = c[0];
      colors[i * 3 + 1] = c[1];
      colors[i * 3 + 2] = c[2];
    }

    const layer = {
      modelName,
      total: N,
      positions,
      matrices,
      colors,
      tiers,
      nearParts: null,
      farParts: null,
      nearMeshes: [],
      farMeshes: [],
      loadingHi: false
    };
    this.layers.push(layer);

    // Always load 'lo' immediately (tiny 30-175 KB GLBs; serves distant LOD on desktop & all instances on mobile)
    TrackAssets.loadModelParts(modelName, 'lo').then((parts) => {
      if (this.disposed) return;
      layer.farParts = parts;
      this._buildLayerMeshes(layer);
      this.partitionLayer(layer, this.lastCullPos);
    }).catch((e) => console.warn(`Failed loading ${modelName}_lo.glb:`, e));

    // Load 'hi' when running above mobile quality
    this._ensureHiLoaded(layer);
  }

  _ensureHiLoaded(layer) {
    const tier = layer.tiers[this.quality] || layer.tiers.ultra;
    if (tier.near <= 0 || layer.nearParts || layer.loadingHi) return;
    layer.loadingHi = true;
    TrackAssets.loadModelParts(layer.modelName, 'hi').then((parts) => {
      layer.loadingHi = false;
      if (this.disposed) return;
      layer.nearParts = parts;
      this._buildLayerMeshes(layer);
      this.partitionLayer(layer, this.lastCullPos);
    }).catch((e) => {
      layer.loadingHi = false;
      console.warn(`Failed loading ${layer.modelName}.glb:`, e);
    });
  }

  _buildLayerMeshes(layer) {
    layer.nearMeshes.forEach((m) => { this.group.remove(m); m.dispose(); });
    layer.farMeshes.forEach((m) => { this.group.remove(m); m.dispose(); });
    layer.nearMeshes = [];
    layer.farMeshes = [];

    const tier = layer.tiers[this.quality] || layer.tiers.ultra;
    const dummyColor = new THREE.Color(1, 1, 1);

    if (layer.nearParts && tier.near > 0) {
      layer.nearParts.forEach((part) => {
        const im = new THREE.InstancedMesh(part.geometry, part.material, layer.total);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.setColorAt(0, dummyColor);
        im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.receiveShadow = true;
        im.count = 0;
        this.group.add(im);
        layer.nearMeshes.push(im);
      });
    }

    if (layer.farParts) {
      layer.farParts.forEach((part) => {
        const im = new THREE.InstancedMesh(part.geometry, part.material, layer.total);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.setColorAt(0, dummyColor);
        im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.castShadow = false;
        im.receiveShadow = this.quality !== 'mobile';
        im.count = 0;
        this.group.add(im);
        layer.farMeshes.push(im);
      });
    }
  }

  partitionLayer(layer, camPos) {
    if (layer.farMeshes.length === 0 && layer.nearMeshes.length === 0) return;

    const tier = layer.tiers[this.quality] || layer.tiers.ultra;
    const activeTotal = Math.min(layer.total, Math.floor(layer.total * tier.density));
    const hasNear = layer.nearMeshes.length > 0 && tier.near > 0;
    const nearSq = hasNear ? (tier.near * tier.near) : 0;
    const farSq = tier.far * tier.far;

    const cx = Number.isFinite(camPos.x) ? camPos.x : 0;
    const cz = Number.isFinite(camPos.z) ? camPos.z : 0;

    let nearCount = 0;
    let farCount = 0;

    const nearMat0 = hasNear ? layer.nearMeshes[0].instanceMatrix.array : null;
    const nearCol0 = hasNear ? layer.nearMeshes[0].instanceColor.array : null;
    const hasFar = layer.farMeshes.length > 0;
    const farMat0 = hasFar ? layer.farMeshes[0].instanceMatrix.array : null;
    const farCol0 = hasFar ? layer.farMeshes[0].instanceColor.array : null;

    const pos = layer.positions;
    const mats = layer.matrices;
    const cols = layer.colors;

    for (let i = 0; i < activeTotal; i++) {
      const dx = pos[i * 3] - cx;
      const dz = pos[i * 3 + 2] - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > farSq) continue;

      if (hasNear && dSq <= nearSq) {
        const mOff = nearCount * 16;
        const cOff = nearCount * 3;
        const sM = i * 16;
        const sC = i * 3;
        for (let k = 0; k < 16; k++) nearMat0[mOff + k] = mats[sM + k];
        nearCol0[cOff] = cols[sC];
        nearCol0[cOff + 1] = cols[sC + 1];
        nearCol0[cOff + 2] = cols[sC + 2];
        nearCount++;
      } else if (hasFar) {
        const mOff = farCount * 16;
        const cOff = farCount * 3;
        const sM = i * 16;
        const sC = i * 3;
        for (let k = 0; k < 16; k++) farMat0[mOff + k] = mats[sM + k];
        farCol0[cOff] = cols[sC];
        farCol0[cOff + 1] = cols[sC + 1];
        farCol0[cOff + 2] = cols[sC + 2];
        farCount++;
      }
    }

    for (let m = 0; m < layer.nearMeshes.length; m++) {
      const im = layer.nearMeshes[m];
      if (hasNear && m > 0) {
        im.instanceMatrix.array.set(nearMat0.subarray(0, nearCount * 16));
        im.instanceColor.array.set(nearCol0.subarray(0, nearCount * 3));
      }
      im.count = nearCount;
      im.castShadow = !!tier.shadowNear && this.quality !== 'mobile';
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
    }

    for (let m = 0; m < layer.farMeshes.length; m++) {
      const im = layer.farMeshes[m];
      if (hasFar && m > 0) {
        im.instanceMatrix.array.set(farMat0.subarray(0, farCount * 16));
        im.instanceColor.array.set(farCol0.subarray(0, farCount * 3));
      }
      im.count = farCount;
      im.receiveShadow = this.quality !== 'mobile';
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
    }
  }

  refreshAllLayers(forceReloadHi = false) {
    this.layers.forEach((layer) => {
      if (forceReloadHi) this._ensureHiLoaded(layer);
      const tier = layer.tiers[this.quality] || layer.tiers.ultra;
      const wantNear = !!(layer.nearParts && tier.near > 0);
      if (wantNear !== (layer.nearMeshes.length > 0)) {
        this._buildLayerMeshes(layer);
      }
      this.partitionLayer(layer, this.lastCullPos);
    });
  }

  update(cameraPos) {
    if (!cameraPos || this.disposed) return;

    // Keep 360-degree distant horizon centred horizontally on camera so parallax stays infinite
    if (this.horizonGroup) {
      this.horizonGroup.position.x = cameraPos.x;
      this.horizonGroup.position.z = cameraPos.z;
    }

    // Re-partition near/far plant & rock instances only when camera moves > 14 metres
    const dx = cameraPos.x - this.lastCullPos.x;
    const dz = cameraPos.z - this.lastCullPos.z;
    if (!Number.isFinite(dx) || (dx * dx + dz * dz) > 196) {
      this.lastCullPos.copy(cameraPos);
      for (let i = 0; i < this.layers.length; i++) {
        this.partitionLayer(this.layers[i], cameraPos);
      }
    }
  }
}

// ============================================================================
// PART 2B: BIOME PLANT & BOULDER PLACEMENT (ALPINE & AKINA CANYON)
// ============================================================================

function inAlpineTunnel(track, u) {
  if (track.trackId !== 'alpine') return false;
  if (track._tunnelSpan === undefined) {
    track._tunnelSpan = [track.uNear(423, -206), track.uNear(7, -390)];
  }
  const [u0, u1] = track._tunnelSpan;
  return u >= (u0 - 0.012) && u <= (u1 + 0.012);
}

function sampleRoadsideSpot(track, rng, minOut, maxOut, clearRadius, skipTunnel = true) {
  const halfW = track.roadWidth * 0.5;
  for (let a = 0; a < 10; a++) {
    const u = rng();
    if (skipTunnel && inAlpineTunnel(track, u)) continue;
    const f = track.bankFrameAt(u);
    const side = rng() > 0.5 ? 1 : -1;
    const distOut = minOut + rng() * (maxOut - minOut);
    const x = f.pt.x + f.right.x * (side * (halfW + distOut));
    const z = f.pt.z + f.right.z * (side * (halfW + distOut));
    if (track.isClearOfRoad(x, z, clearRadius)) {
      return { x, z, u, side, distOut };
    }
  }
  return null;
}

function buildAlpineVegetationAndRocks(track, controller, profile) {
  const rng = mulberry32(3101);

  // 1. Pine Forest (1,100 botanical Alpine conifers: interleaved trackside + hillside slopes so mobile density keeps both)
  const trees = [];
  for (let i = 0; i < 1100; i++) {
    const isFarSlope = (i % 2) === 1;
    const minOut = isFarSlope ? 36 : 7.5;
    const maxOut = isFarSlope ? 340 : 42;
    const scale = (isFarSlope ? 1.05 : 0.85) + rng() * 0.72;
    const spot = sampleRoadsideSpot(track, rng, minOut, maxOut, 2.3 * scale + 0.8, true);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - 0.15;
    // Keep trees below the high-alpine snowline (y < 46 m) and off steep vertical cliffs
    if (y > 46.0) continue;
    const hL = track.terrainHeightAt(spot.x - 2.0, spot.z, profile);
    const hR = track.terrainHeightAt(spot.x + 2.0, spot.z, profile);
    if (Math.abs(hR - hL) > 3.2) continue;

    const gTint = 0.82 + rng() * 0.34;
    const coldShift = rng() * 0.14;
    trees.push({
      x: spot.x,
      y,
      z: spot.z,
      scaleX: scale * (0.92 + rng() * 0.16),
      scaleY: scale * (0.88 + rng() * 0.28),
      scaleZ: scale * (0.92 + rng() * 0.16),
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.06,
      tiltZ: (rng() - 0.5) * 0.06,
      color: [gTint * (0.88 - coldShift * 0.4), gTint, gTint * (0.86 + coldShift)]
    });
  }

  controller.addInstancedLayer('pine_tree', trees, {
    ultra:  { density: 1.00, near: 185, far: 1020, shadowNear: true },
    high:   { density: 0.90, near: 150, far: 900,  shadowNear: true },
    medium: { density: 0.62, near: 95,  far: 620,  shadowNear: false },
    mobile: { density: 0.40, near: 0,   far: 420,  shadowNear: false }
  });

  // 2. Forest Bushes & Roadside Shrubs (420 bushes)
  const shrubs = [];
  for (let i = 0; i < 420; i++) {
    const scale = 1.15 + rng() * 1.15;
    const spot = sampleRoadsideSpot(track, rng, 3.8, 38.0, 0.9 * scale + 0.5, true);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - 0.05;
    if (y > 40.0) continue;
    const v = 0.78 + rng() * 0.36;
    shrubs.push({
      x: spot.x, y, z: spot.z,
      scaleX: scale * (0.9 + rng() * 0.25),
      scaleY: scale * (0.85 + rng() * 0.35),
      scaleZ: scale * (0.9 + rng() * 0.25),
      rotY: rng() * Math.PI * 2,
      color: [v * 0.86, v * 1.04, v * 0.78]
    });
  }

  controller.addInstancedLayer('shrub', shrubs, {
    ultra:  { density: 1.00, near: 120, far: 420, shadowNear: true },
    high:   { density: 0.85, near: 95,  far: 360, shadowNear: false },
    medium: { density: 0.55, near: 60,  far: 240, shadowNear: false },
    mobile: { density: 0.35, near: 0,   far: 170, shadowNear: false }
  });

  // 3. Verge & Meadow Grass Clumps (1,450 tufts clustered thickly along the shoulder & grassy banks)
  const grass = [];
  for (let i = 0; i < 1450; i++) {
    const scale = 1.45 + rng() * 1.35;
    const distBand = rng() < 0.74 ? (1.85 + rng() * 6.5) : (8.5 + rng() * 18.0);
    const spot = sampleRoadsideSpot(track, rng, distBand, distBand + 1.2, 0.4, true);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - 0.03;
    if (y > 38.0) continue;
    const v = 0.82 + rng() * 0.35;
    grass.push({
      x: spot.x, y, z: spot.z,
      scaleX: scale,
      scaleY: scale * (0.85 + rng() * 0.45),
      scaleZ: scale,
      rotY: rng() * Math.PI * 2,
      color: [v * (0.82 + rng() * 0.16), v * 1.06, v * 0.74]
    });
  }

  controller.addInstancedLayer('grass_clump', grass, {
    ultra:  { density: 1.00, near: 90, far: 185, shadowNear: false },
    high:   { density: 0.85, near: 75, far: 155, shadowNear: false },
    medium: { density: 0.50, near: 0,  far: 105, shadowNear: false },
    mobile: { density: 0.32, near: 0,  far: 68,  shadowNear: false }
  });

  // 4. Alpine Granite Boulders & Craggy Rocky Outcrops (190 rocks, interleaved for mobile density)
  const rocks = [];
  for (let i = 0; i < 190; i++) {
    const isOutcrop = (i % 5) >= 3;
    const scale = isOutcrop ? (2.4 + rng() * 3.8) : (0.45 + rng() * 1.15);
    const minOut = isOutcrop ? (14.0 + scale * 1.2) : 3.8;
    const maxOut = isOutcrop ? 160.0 : 28.0;
    const spot = sampleRoadsideSpot(track, rng, minOut, maxOut, 1.25 * scale + 1.2, !isOutcrop);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - (isOutcrop ? 0.55 : 0.12);
    const shade = 0.72 + rng() * 0.32;
    rocks.push({
      x: spot.x, y, z: spot.z,
      scaleX: scale * (0.85 + rng() * 0.35),
      scaleY: scale * (0.72 + rng() * 0.55),
      scaleZ: scale * (0.85 + rng() * 0.35),
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.25,
      tiltZ: (rng() - 0.5) * 0.25,
      color: [shade * 0.86, shade * 0.90, shade * 0.96] // cool grey alpine granite
    });
  }

  controller.addInstancedLayer('boulder', rocks, {
    ultra:  { density: 1.00, near: 115, far: 1050, shadowNear: true },
    high:   { density: 0.90, near: 95,  far: 920,  shadowNear: true },
    medium: { density: 0.70, near: 65,  far: 650,  shadowNear: false },
    mobile: { density: 0.50, near: 0,   far: 450,  shadowNear: false }
  });
}

function buildCanyonVegetationAndRocks(track, controller, profile) {
  const rng = mulberry32(7207);

  // 1. Scanned Sandstone Boulders, Gorge Talus & Massive Layered Canyon Outcrops (310 formations, interleaved)
  const rocks = [];
  for (let i = 0; i < 310; i++) {
    const mod = i % 10;
    const tierKind = mod < 5 ? 'talus' : (mod < 8 ? 'ledge' : 'butte');
    const scale = tierKind === 'talus'
      ? (0.45 + rng() * 1.25)
      : (tierKind === 'ledge' ? (2.2 + rng() * 3.6) : (5.4 + rng() * 4.6));
    const minOut = tierKind === 'talus' ? 3.5 : (tierKind === 'ledge' ? 11.0 + scale : 24.0 + scale * 1.3);
    const maxOut = tierKind === 'talus' ? 24.0 : (tierKind === 'ledge' ? 95.0 : 240.0);
    const spot = sampleRoadsideSpot(track, rng, minOut, maxOut, 1.3 * scale + 1.2, false);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - (tierKind === 'butte' ? 1.4 : (tierKind === 'ledge' ? 0.65 : 0.12));

    // Stratified terracotta / burnt sienna / warm ochre sandstone palette
    const warmth = 0.85 + rng() * 0.36;
    const bandShift = rng();
    const r = warmth * (1.08 + 0.18 * bandShift);
    const g = warmth * (0.56 + 0.22 * bandShift);
    const b = warmth * (0.36 + 0.14 * bandShift);

    rocks.push({
      x: spot.x, y, z: spot.z,
      scaleX: scale * (0.9 + rng() * 0.45),
      scaleY: scale * (tierKind === 'butte' ? (1.25 + rng() * 0.85) : (0.65 + rng() * 0.55)),
      scaleZ: scale * (0.9 + rng() * 0.45),
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.14,
      tiltZ: (rng() - 0.5) * 0.14,
      color: [r, g, b]
    });
  }

  controller.addInstancedLayer('boulder', rocks, {
    ultra:  { density: 1.00, near: 115, far: 1100, shadowNear: true },
    high:   { density: 0.90, near: 95,  far: 950,  shadowNear: true },
    medium: { density: 0.72, near: 65,  far: 680,  shadowNear: false },
    mobile: { density: 0.52, near: 0,   far: 460,  shadowNear: false }
  });

  // 2. Arid Canyon Scrub & Desert Sage Bushes (420 bushes)
  const scrub = [];
  for (let i = 0; i < 420; i++) {
    const scale = 0.65 + rng() * 0.85;
    const spot = sampleRoadsideSpot(track, rng, 3.6, 46.0, 0.85 * scale + 0.5, false);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - 0.05;
    const hL = track.terrainHeightAt(spot.x - 1.5, spot.z, profile);
    const hR = track.terrainHeightAt(spot.x + 1.5, spot.z, profile);
    if (Math.abs(hR - hL) > 2.6) continue; // scrub grows on canyon benches and sandy shoulders

    const v = 0.82 + rng() * 0.34;
    const dryMix = rng();
    scrub.push({
      x: spot.x, y, z: spot.z,
      scaleX: scale * (0.95 + rng() * 0.3),
      scaleY: scale * (0.68 + rng() * 0.32),
      scaleZ: scale * (0.95 + rng() * 0.3),
      rotY: rng() * Math.PI * 2,
      color: [v * (1.12 + 0.22 * dryMix), v * (0.96 + 0.06 * dryMix), v * (0.58 + 0.12 * dryMix)]
    });
  }

  controller.addInstancedLayer('shrub', scrub, {
    ultra:  { density: 1.00, near: 120, far: 420, shadowNear: true },
    high:   { density: 0.85, near: 95,  far: 350, shadowNear: false },
    medium: { density: 0.55, near: 55,  far: 230, shadowNear: false },
    mobile: { density: 0.35, near: 0,   far: 165, shadowNear: false }
  });

  // 3. Dry Sun-Bleached Canyon Grass Tufts (1,080 clumps along sandy shoulders & benches)
  const dryGrass = [];
  for (let i = 0; i < 1080; i++) {
    const scale = 0.78 + rng() * 0.92;
    const distBand = rng() < 0.74 ? (2.3 + rng() * 7.0) : (9.0 + rng() * 20.0);
    const spot = sampleRoadsideSpot(track, rng, distBand, distBand + 1.4, 0.4, false);
    if (!spot) continue;
    const y = track.terrainHeightAt(spot.x, spot.z, profile) - 0.03;
    const v = 0.88 + rng() * 0.35;
    dryGrass.push({
      x: spot.x, y, z: spot.z,
      scaleX: scale,
      scaleY: scale * (0.75 + rng() * 0.45),
      scaleZ: scale,
      rotY: rng() * Math.PI * 2,
      color: [v * 1.32, v * 1.04, v * 0.54] // golden straw / dry prairie grass
    });
  }

  controller.addInstancedLayer('grass_clump', dryGrass, {
    ultra:  { density: 1.00, near: 90, far: 180, shadowNear: false },
    high:   { density: 0.85, near: 72, far: 150, shadowNear: false },
    medium: { density: 0.50, near: 0,  far: 100, shadowNear: false },
    mobile: { density: 0.32, near: 0,  far: 66,  shadowNear: false }
  });
}

// ============================================================================
// PART 2C: UPGRADED BARRIERS, CATCH FENCES, DISTANCE MARKERS & CHEVRON SIGNS
// ============================================================================

let _sharedCatchFenceMat = null;
function getCatchFenceMaterial() {
  if (_sharedCatchFenceMat) return _sharedCatchFenceMat;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Chain-link galvanized diamond wire weave
  ctx.strokeStyle = 'rgba(185, 198, 212, 0.72)';
  ctx.lineWidth = 2.2;
  const step = 16;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256);
    ctx.moveTo(i + 256, 0); ctx.lineTo(i, 256);
    ctx.stroke();
  }

  // Horizontal high-tensile FIA steel arrestor cables
  ctx.fillStyle = 'rgba(210, 220, 232, 0.96)';
  [18, 72, 128, 184, 240].forEach((y) => {
    ctx.fillRect(0, y - 3, 256, 6);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.sharedAsset = true;

  _sharedCatchFenceMat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.32,
    roughness: 0.42,
    metalness: 0.78,
    side: THREE.DoubleSide
  });
  _sharedCatchFenceMat.userData.sharedAsset = true;
  return _sharedCatchFenceMat;
}

const _signMatCache = new Map();
function getSignMaterial(kind, label, accentHex = '#ffcc00') {
  const key = `${kind}_${label}_${accentHex}`;
  if (_signMatCache.has(key)) return _signMatCache.get(key);

  const c = document.createElement('canvas');
  if (kind === 'brake') {
    c.width = 128;
    c.height = 192;
    const ctx = c.getContext('2d');
    // Classic motorsport braking distance marker board (150 / 100 / 50)
    ctx.fillStyle = '#10161f';
    ctx.fillRect(0, 0, 128, 192);
    ctx.strokeStyle = '#f2f5f8';
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, 116, 180);

    // Horizontal distance bars at top
    const bars = label === '150' ? 3 : (label === '100' ? 2 : 1);
    ctx.fillStyle = accentHex;
    for (let b = 0; b < bars; b++) {
      ctx.fillRect(18, 20 + b * 18, 92, 11);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 126);
  } else {
    // High-visibility corner chevron sign ('right' or 'left')
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#0c1016';
    const dir = label === 'right' ? 1 : -1;
    for (let k = -1; k <= 3; k++) {
      const cx = k * 84 + (dir > 0 ? 10 : 54);
      ctx.beginPath();
      ctx.moveTo(cx, 8);
      ctx.lineTo(cx + 38, 8);
      ctx.lineTo(cx + 38 + dir * 36, 64);
      ctx.lineTo(cx + 38, 120);
      ctx.lineTo(cx, 120);
      ctx.lineTo(cx + dir * 36, 64);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#11161e';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 122);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.sharedAsset = true;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.36,
    metalness: 0.12,
    emissive: new THREE.Color(accentHex),
    emissiveMap: tex,
    emissiveIntensity: 0.22 // subtle retro-reflective glow under night/dusk lights without day bloom
  });
  mat.userData.sharedAsset = true;
  _signMatCache.set(key, mat);
  return mat;
}

/**
 * Builds 3D W-beam corrugated Armco guardrails (or concrete New Jersey viaduct walls on Neo Tokyo),
 * GPU-instanced steel support posts & retro-reflectors, curved-top FIA catch fences,
 * 150m/100m/50m corner braking distance boards, chevron turn arrows, and roadside guide bollards.
 */
function buildUpgradedBarriersFencesAndSigns(track) {
  const segs = track.segments;
  const roadHalfWidth = track.roadWidth * 0.5;
  // Street circuits (Neo Tokyo, Marina Bay) are lined with concrete walls instead of Armco
  const isCity = (track.trackId === 'city' || track.trackId === 'singapore');
  const isCanyon = (track.trackId === 'canyon');
  const isMobile = (track.quality === 'mobile');

  const postMatrices = [];
  const reflMatrices = [];
  const reflColors = [];
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  // 1. 3D Profiled Barriers on Left & Right Edges
  // Alpine/Canyon: 5-point W-beam corrugated steel guardrail; Neo Tokyo: Concrete New Jersey parapet wall + top rail
  const wBeamProfile = [
    [0.04, 0.36, 0.0],
    [-0.04, 0.48, 0.25], // lower W ridge facing road
    [0.05, 0.62, 0.50],  // centre W valley
    [-0.04, 0.76, 0.75], // upper W ridge facing road
    [0.04, 0.88, 1.0]
  ];
  const jerseyProfile = [
    [-0.22, 0.14, 0.0],  // inner toe flush with kerb/asphalt
    [-0.06, 0.42, 0.28], // sloped lower deflector face
    [ 0.00, 1.02, 0.68], // vertical concrete parapet top inner
    [ 0.24, 1.02, 0.84], // parapet crown width
    [ 0.28, 0.00, 1.0]   // outer vertical face
  ];
  const activeProfile = isCity ? jerseyProfile : wBeamProfile;
  const pCols = activeProfile.length;
  const railRepeats = Math.round(track.trackLength / 4.0);

  for (let side = -1; side <= 1; side += 2) {
    const railGeo = new THREE.BufferGeometry();
    const rVerts = [], rUvs = [], rIdx = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const { pt, tangent, bankedRight: right, bankedUp } = track.bankFrameAt(u);
      const baseDist = roadHalfWidth + (isCity ? 1.52 : 1.78);

      for (let c = 0; c < pCols; c++) {
        const [outOff, upOff, vTex] = activeProfile[c];
        const v = pt.clone()
          .addScaledVector(right, side * (baseDist + outOff))
          .addScaledVector(bankedUp, upOff);
        rVerts.push(v.x, v.y, v.z);
        rUvs.push(vTex, u * railRepeats);
      }

      if (i < segs) {
        const r1 = i * pCols;
        const r2 = (i + 1) * pCols;
        for (let c = 0; c < pCols - 1; c++) {
          // Orient front faces inward toward the road centre
          if (side > 0) {
            rIdx.push(r1 + c, r2 + c, r1 + c + 1);
            rIdx.push(r1 + c + 1, r2 + c, r2 + c + 1);
          } else {
            rIdx.push(r1 + c, r1 + c + 1, r2 + c);
            rIdx.push(r1 + c + 1, r2 + c + 1, r2 + c);
          }
        }
      }

      // Instanced barrier posts & retro-reflective delineator caps every ~5.5 m
      const postStep = Math.max(3, Math.round(segs / (track.trackLength / 5.5)));
      if (i < segs && (i % postStep === 0)) {
        window.alignAlong(tmpQuat, tangent, false);
        if (!isCity) {
          tmpPos.copy(pt)
            .addScaledVector(right, side * (baseDist + 0.10))
            .addScaledVector(bankedUp, 0.45);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          postMatrices.push(tmpMat.clone());
        }

        // Retro-reflective post cap on every 2nd post (red on right, white/cyan on left)
        if ((i / postStep) % 2 === 0) {
          tmpPos.copy(pt)
            .addScaledVector(right, side * (baseDist + (isCity ? 0.06 : 0.02)))
            .addScaledVector(bankedUp, isCity ? 1.06 : 0.91);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          reflMatrices.push(tmpMat.clone());
          if (track.trackId === 'singapore') {
            reflColors.push(side > 0 ? [1.0, 0.12, 0.2] : [1.0, 1.0, 1.0]);
          } else if (isCity) {
            reflColors.push(side > 0 ? [0.0, 0.9, 1.0] : [1.0, 0.65, 0.05]);
          } else {
            reflColors.push(side > 0 ? [0.95, 0.12, 0.12] : [0.95, 0.96, 1.0]);
          }
        }
      }
    }

    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
    railGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
    railGeo.setIndex(rIdx);
    railGeo.computeVertexNormals();
    const railMat = isCity ? track.materials.concrete : track.materials.guardrail;
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.castShadow = !isMobile;
    railMesh.receiveShadow = true;
    track.group.add(railMesh);
  }

  // Single InstancedMesh for all steel I-beam guardrail posts (~500 posts in 1 draw call!)
  if (postMatrices.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.11, 0.96, 0.15);
    const postInst = new THREE.InstancedMesh(postGeo, track.materials.guardrail, postMatrices.length);
    postMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    postInst.castShadow = !isMobile;
    postInst.receiveShadow = true;
    postInst.instanceMatrix.needsUpdate = true;
    track.group.add(postInst);
  }

  // Single InstancedMesh for all barrier retro-reflectors (1 draw call!)
  if (reflMatrices.length > 0) {
    const reflGeo = new THREE.BoxGeometry(0.08, 0.07, 0.18);
    const reflMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.65,
      roughness: 0.25
    });
    const reflInst = new THREE.InstancedMesh(reflGeo, reflMat, reflMatrices.length);
    const colObj = new THREE.Color();
    reflMatrices.forEach((m, idx) => {
      reflInst.setMatrixAt(idx, m);
      colObj.setRGB(reflColors[idx][0], reflColors[idx][1], reflColors[idx][2]);
      reflInst.setColorAt(idx, colObj);
    });
    reflInst.instanceMatrix.needsUpdate = true;
    reflInst.instanceColor.needsUpdate = true;
    track.group.add(reflInst);
  }

  // 2. Curved-Top Motorsport Debris Catch Fences along Main Straight & Fast Sweeping Outer Corners
  buildTrackCatchFences(track, isMobile);

  // 3. Braking Distance Marker Boards (150m / 100m / 50m), Corner Chevron Signs & Verge Bollards
  buildTrackSignsAndMarkers(track, isCity, isCanyon);
}

function buildTrackCatchFences(track, isMobile) {
  const segs = track.segments;
  const hw = track.roadWidth * 0.5;
  const isCity = (track.trackId === 'city' || track.trackId === 'singapore');
  const fullLap = (track.trackId === 'singapore'); // spectators line the whole street circuit
  const baseDist = hw + (isCity ? 1.66 : 1.88);
  const fenceMat = getCatchFenceMaterial();

  const stanchionMats = [];
  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  for (let side = -1; side <= 1; side += 2) {
    // Identify contiguous index spans where catch fencing belongs (start straight + high-speed outer turns)
    const active = new Uint8Array(segs);
    for (let i = 0; i < segs; i++) {
      const u = i / segs;
      if (inAlpineTunnel(track, u)) continue;
      const distStart = Math.min(u, 1.0 - u) * track.trackLength;
      const onMainStraight = (distStart < 95) && (track.trackId !== 'canyon' || side < 0);
      const curv = track.roadTelemetry ? track.roadTelemetry.smoothCurv[i] : track.calculateCurvature(u);
      // Outside of medium/fast corners: curv < 0 is right turn (outside is side = -1); curv > 0 is left turn (outside is side = +1)
      const outsideCurv = side * curv;
      const onOuterCorner = outsideCurv > (track.trackId === 'canyon' ? 0.014 : 0.0085);
      if (onMainStraight || onOuterCorner || fullLap) active[i] = 1;
    }

    const fVerts = [], fUvs = [], fIdx = [];
    let vBase = 0;

    let i = 0;
    while (i < segs) {
      if (!active[i]) { i++; continue; }
      let end = i;
      while (end < segs && active[end]) end++;
      if (end - i >= 5) {
        const spanLen = end - i;
        for (let s = 0; s <= spanLen; s++) {
          const idx = (i + s) % segs;
          const u = idx / segs;
          const { pt, tangent, bankedRight: right, bankedUp } = track.bankFrameAt(u);
          // 3-point FIA catch fence profile: base at barrier top -> 2.6m vertical -> 3.35m curved inward overhang!
          const p0 = pt.clone().addScaledVector(right, side * baseDist).addScaledVector(bankedUp, 0.95);
          const p1 = pt.clone().addScaledVector(right, side * baseDist).addScaledVector(bankedUp, 2.70);
          const p2 = pt.clone().addScaledVector(right, side * (baseDist - 0.55)).addScaledVector(bankedUp, 3.35);

          fVerts.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          const uAlong = (s * (track.trackLength / segs)) / 3.2;
          fUvs.push(uAlong, 0.0, uAlong, 0.72, uAlong, 1.0);

          if (s < spanLen) {
            const r1 = vBase + s * 3;
            const r2 = vBase + (s + 1) * 3;
            fIdx.push(r1, r1 + 1, r2, r1 + 1, r2 + 1, r2);
            fIdx.push(r1 + 1, r1 + 2, r2 + 1, r1 + 2, r2 + 2, r2 + 1);
          }

          if (s % 3 === 0) {
            window.alignAlong(tmpQuat, tangent, false);
            const postMid = p0.clone().lerp(p1, 0.5);
            tmpMat.compose(postMid, tmpQuat, tmpScale);
            stanchionMats.push(tmpMat.clone());
          }
        }
        vBase += (spanLen + 1) * 3;
      }
      i = end + 1;
    }

    if (fVerts.length > 0) {
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fVerts, 3));
      fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUvs, 2));
      fGeo.setIndex(fIdx);
      fGeo.computeVertexNormals();
      const fMesh = new THREE.Mesh(fGeo, fenceMat);
      track.group.add(fMesh);
    }
  }

  if (stanchionMats.length > 0) {
    const stGeo = new THREE.BoxGeometry(0.08, 1.85, 0.08);
    const stInst = new THREE.InstancedMesh(stGeo, track.materials.guardrail, stanchionMats.length);
    stanchionMats.forEach((m, idx) => stInst.setMatrixAt(idx, m));
    stInst.castShadow = !isMobile;
    stInst.instanceMatrix.needsUpdate = true;
    track.group.add(stInst);
  }
}

function buildTrackSignsAndMarkers(track, isCity, isCanyon) {
  const segs = track.segments;
  const hw = track.roadWidth * 0.5;
  const L = track.trackLength || 2500;
  const curv = track.roadTelemetry ? track.roadTelemetry.smoothCurv : null;
  if (!curv) return;

  const accent = track.trackId === 'singapore' ? '#ff2d55' : (isCity ? '#00e5ff' : (isCanyon ? '#ff8800' : '#ffcc00'));

  // 1. Find major corner peaks around the circuit (spaced at least 125 m apart)
  const peaks = [];
  const minSepSegs = Math.round((125 / L) * segs);
  for (let i = 0; i < segs; i++) {
    const a = Math.abs(curv[i]);
    if (a < 0.0135) continue;
    const prev = Math.abs(curv[(i - 2 + segs) % segs]);
    const next = Math.abs(curv[(i + 2) % segs]);
    if (a >= prev && a >= next) {
      if (peaks.length === 0 || (i - peaks[peaks.length - 1].idx) >= minSepSegs) {
        peaks.push({ idx: i, u: i / segs, c: curv[i] });
      }
    }
  }

  const signPostMats = [];
  const boardBuckets = new Map(); // material -> Matrix4[]
  const addBoardInstance = (mat, matrix) => {
    if (!boardBuckets.has(mat)) boardBuckets.set(mat, []);
    boardBuckets.get(mat).push(matrix.clone());
  };

  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const brakeScale = new THREE.Vector3(1.15, 1.70, 0.08);
  const chevScale  = new THREE.Vector3(2.35, 1.15, 0.08);
  const postScale  = new THREE.Vector3(1, 1, 1);

  peaks.forEach((pk) => {
    // curv < 0 -> right turn (outside is left: side = -1, arrows point 'right')
    // curv > 0 -> left turn  (outside is right: side = +1, arrows point 'left')
    const outsideSide = pk.c > 0 ? 1 : -1;
    const arrowDir = pk.c < 0 ? 'right' : 'left';
    const chevMat = getSignMaterial('chevron', arrowDir, accent);

    // Place 4 chevron turn signs spaced through the corner entry & apex
    for (let k = -2; k <= 1; k++) {
      const uSign = ((pk.u + (k * 16) / L) % 1.0 + 1.0) % 1.0;
      if (inAlpineTunnel(track, uSign)) continue;
      const f = track.bankFrameAt(uSign);
      const lat = outsideSide * (hw + 2.35);
      const pos = f.pt.clone().addScaledVector(f.bankedRight, lat).addScaledVector(f.bankedUp, 1.72);
      if (!track.isClearOfRoad(pos.x, pos.z, -0.5)) continue;

      // Face oncoming traffic (-tangent) angled slightly inward toward the racing line
      const faceDir = f.tangent.clone().negate().addScaledVector(f.right, -outsideSide * 0.28).normalize();
      window.alignAlong(tmpQuat, faceDir, false);
      tmpMat.compose(pos, tmpQuat, chevScale);
      addBoardInstance(chevMat, tmpMat);

      tmpPos.copy(pos).add(new THREE.Vector3(0, -0.85, 0));
      tmpMat.compose(tmpPos, tmpQuat, postScale);
      signPostMats.push(tmpMat.clone());
    }

    // Place 150m, 100m, 50m braking marker boards along the outside approach straight
    [['150', 135], ['100', 92], ['50', 50]].forEach(([label, distBack]) => {
      const uMarker = ((pk.u - (distBack + 18) / L) % 1.0 + 1.0) % 1.0;
      if (inAlpineTunnel(track, uMarker)) return;
      // Skip if approach point itself is already mid-corner in the opposite direction
      if (Math.abs(track.calculateCurvature(uMarker)) > 0.018) return;

      const f = track.bankFrameAt(uMarker);
      const pos = f.pt.clone()
        .addScaledVector(f.bankedRight, outsideSide * (hw + 2.55))
        .addScaledVector(f.bankedUp, 1.65);

      const faceDir = f.tangent.clone().negate();
      window.alignAlong(tmpQuat, faceDir, false);
      const bMat = getSignMaterial('brake', label, accent);
      tmpMat.compose(pos, tmpQuat, brakeScale);
      addBoardInstance(bMat, tmpMat);

      tmpPos.copy(pos).add(new THREE.Vector3(0, -0.85, 0));
      tmpMat.compose(tmpPos, tmpQuat, postScale);
      signPostMats.push(tmpMat.clone());
    });
  });

  // Flush each sign material bucket as a single InstancedMesh (only ~4 draw calls for all signs on the circuit!)
  const boardGeo = new THREE.BoxGeometry(1, 1, 1);
  for (const [mat, mats] of boardBuckets.entries()) {
    const inst = new THREE.InstancedMesh(boardGeo, mat, mats.length);
    mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
    inst.castShadow = track.quality !== 'mobile';
    inst.instanceMatrix.needsUpdate = true;
    track.group.add(inst);
  }

  if (signPostMats.length > 0) {
    const spGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.75, 6);
    const spInst = new THREE.InstancedMesh(spGeo, track.materials.guardrail, signPostMats.length);
    signPostMats.forEach((m, idx) => spInst.setMatrixAt(idx, m));
    spInst.instanceMatrix.needsUpdate = true;
    track.group.add(spInst);
  }

  // 2. Roadside Flexible Guide Bollards (Alpine & Akina Canyon)
  if (!isCity) {
    const bollardMats = [];
    const bollardSteps = Math.round(L / 26);
    for (let b = 0; b < bollardSteps; b++) {
      const u = b / bollardSteps;
      if (inAlpineTunnel(track, u)) continue;
      const f = track.bankFrameAt(u);
      for (let side = -1; side <= 1; side += 2) {
        const p = f.pt.clone()
          .addScaledVector(f.bankedRight, side * (hw + 2.35))
          .addScaledVector(f.bankedUp, 0.52);
        if (track.queryRoad(p.x, p.z).dist < hw + 2.0) continue;
        window.alignAlong(tmpQuat, f.tangent, false);
        tmpMat.compose(p, tmpQuat, postScale);
        bollardMats.push(tmpMat.clone());
      }
    }
    if (bollardMats.length > 0) {
      const bolCanvas = document.createElement('canvas');
      bolCanvas.width = 32;
      bolCanvas.height = 128;
      const bctx = bolCanvas.getContext('2d');
      bctx.fillStyle = '#eef2f6';
      bctx.fillRect(0, 0, 32, 128);
      bctx.fillStyle = '#181c22';
      bctx.fillRect(0, 14, 32, 26);
      bctx.fillStyle = isCanyon ? '#ff6a00' : '#e01e26';
      bctx.fillRect(0, 20, 32, 14);
      const bolTex = new THREE.CanvasTexture(bolCanvas);
      bolTex.colorSpace = THREE.SRGBColorSpace;
      const bolMat = new THREE.MeshStandardMaterial({ map: bolTex, roughness: 0.45 });
      const bolGeo = new THREE.CylinderGeometry(0.065, 0.07, 1.05, 6);
      const bolInst = new THREE.InstancedMesh(bolGeo, bolMat, bollardMats.length);
      bollardMats.forEach((m, idx) => bolInst.setMatrixAt(idx, m));
      bolInst.instanceMatrix.needsUpdate = true;
      track.group.add(bolInst);
    }
  }
}

// ============================================================================
// PART 3A: NEO TOKYO ARCHITECTURAL SKYSCRAPERS, LIT WINDOWS, ROOFTOPS & BRIDGE
// ============================================================================

function mergeBoxIntoArrays(arrays, cx, cy, cz, w, h, d, yaw = 0, uvScale = 32.0) {
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const rot = (lx, ly, lz) => [
    cx + lx * cosY + lz * sinY,
    cy + ly,
    cz - lx * sinY + lz * cosY
  ];
  const rotN = (nx, ny, nz) => [
    nx * cosY + nz * sinY,
    ny,
    -nx * sinY + nz * cosY
  ];

  // 5 visible faces (skip bottom face y = -hh to save triangles!)
  const faces = [
    // +Z front
    { n: [0, 0, 1],  uLen: w, vLen: h, pts: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
    // -Z back
    { n: [0, 0, -1], uLen: w, vLen: h, pts: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
    // +X right
    { n: [1, 0, 0],  uLen: d, vLen: h, pts: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
    // -X left
    { n: [-1, 0, 0], uLen: d, vLen: h, pts: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
    // +Y roof (mapped to a dark spandrel strip at v = 0.02 so roofs don't show glowing windows!)
    { n: [0, 1, 0],  uLen: w, vLen: d, isRoof: true, pts: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] }
  ];

  for (const f of faces) {
    const base = arrays.verts.length / 3;
    const rn = rotN(f.n[0], f.n[1], f.n[2]);
    for (const p of f.pts) {
      const rp = rot(p[0], p[1], p[2]);
      arrays.verts.push(rp[0], rp[1], rp[2]);
      arrays.normals.push(rn[0], rn[1], rn[2]);
    }
    if (f.isRoof) {
      arrays.uvs.push(0.01, 0.01, 0.12, 0.01, 0.12, 0.04, 0.01, 0.04);
    } else {
      const uMax = f.uLen / uvScale;
      const vMax = f.vLen / uvScale;
      arrays.uvs.push(0, 0, uMax, 0, uMax, vMax, 0, vMax);
    }
    arrays.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function mergeOctagonPrismIntoArrays(arrays, cx, baseY, h, rBottom, rTop, yaw = 0, uvScale = 32.0) {
  const sides = 8;
  for (let s = 0; s < sides; s++) {
    const a0 = yaw + (s / sides) * Math.PI * 2;
    const a1 = yaw + ((s + 1) / sides) * Math.PI * 2;
    const x0b = cx + Math.cos(a0) * rBottom, z0b = baseY.z + Math.sin(a0) * rBottom;
    const x1b = cx + Math.cos(a1) * rBottom, z1b = baseY.z + Math.sin(a1) * rBottom;
    const x0t = cx + Math.cos(a0) * rTop,    z0t = baseY.z + Math.sin(a0) * rTop;
    const x1t = cx + Math.cos(a1) * rTop,    z1t = baseY.z + Math.sin(a1) * rTop;
    const y0 = baseY.y, y1 = baseY.y + h;

    const base = arrays.verts.length / 3;
    arrays.verts.push(x0b, y0, z0b, x1b, y0, z1b, x1t, y1, z1t, x0t, y1, z0t);

    const midA = (a0 + a1) * 0.5;
    const nx = Math.cos(midA), nz = Math.sin(midA);
    for (let k = 0; k < 4; k++) arrays.normals.push(nx, 0.08, nz);

    const segW = Math.hypot(x1b - x0b, z1b - z0b);
    const uMax = segW / uvScale, vMax = h / uvScale;
    arrays.uvs.push(0, 0, uMax, 0, uMax, vMax, 0, vMax);
    arrays.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Cap top octagon mapped to dark spandrel strip
  const capBase = arrays.verts.length / 3;
  const topY = baseY.y + h;
  arrays.verts.push(cx, topY, baseY.z);
  arrays.normals.push(0, 1, 0);
  arrays.uvs.push(0.02, 0.02);
  for (let s = 0; s <= sides; s++) {
    const a = yaw + ((s % sides) / sides) * Math.PI * 2;
    arrays.verts.push(cx + Math.cos(a) * rTop, topY, baseY.z + Math.sin(a) * rTop);
    arrays.normals.push(0, 1, 0);
    arrays.uvs.push(0.04, 0.02);
  }
  for (let s = 1; s <= sides; s++) {
    arrays.indices.push(capBase, capBase + s + 1, capBase + s);
  }
}

function createSkyscraperFacadeMaterial(seed, palette) {
  const rng = mulberry32(seed);
  const S = 512;
  const diffCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const emisCanvas = document.createElement('canvas');
  diffCanvas.width = roughCanvas.width = emisCanvas.width = S;
  diffCanvas.height = roughCanvas.height = emisCanvas.height = S;

  const dCtx = diffCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const eCtx = emisCanvas.getContext('2d');

  // Structural curtain-wall frame / spandrel base (bottom 8px = roof-safe dark spandrel band!)
  dCtx.fillStyle = palette.frame;
  dCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#c4c4c4'; // matte metal/concrete frame (~0.77 roughness)
  rCtx.fillRect(0, 0, S, S);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, S, S);

  // 8 storeys vertically x 10 window bays horizontally per 32m x 32m architectural tile
  const floors = 8;
  const cols = 10;
  const floorH = S / floors;
  const colW = S / cols;

  for (let f = 0; f < floors; f++) {
    const y0 = Math.round(f * floorH) + 12; // 12px structural concrete/aluminum spandrel slab
    const winH = Math.round(floorH) - 16;
    const floorLitProb = 0.25 + rng() * 0.55; // whole office floors busy vs quiet
    const floorTone = palette.windowLights[Math.floor(rng() * palette.windowLights.length)];

    // Subtle metallic spandrel trim line
    dCtx.fillStyle = palette.spandrelTrim;
    dCtx.fillRect(0, y0 - 4, S, 2);

    for (let c = 0; c < cols; c++) {
      const x0 = Math.round(c * colW) + 5;
      const winW = Math.round(colW) - 10;

      // Daytime reflective tinted glass bay
      const glassShade = 0.85 + rng() * 0.30;
      dCtx.fillStyle = palette.glass;
      dCtx.globalAlpha = glassShade;
      dCtx.fillRect(x0, y0, winW, winH);
      dCtx.globalAlpha = 1.0;

      // Mirror-smooth curtain-wall glass in roughness map (~0.16 roughness)
      rCtx.fillStyle = '#282828';
      rCtx.fillRect(x0, y0, winW, winH);

      // Lit interior office / apartment rooms at night
      if (rng() < floorLitProb) {
        const roomCol = rng() < 0.75 ? floorTone : palette.windowLights[Math.floor(rng() * palette.windowLights.length)];
        const bright = 0.48 + rng() * 0.52;
        eCtx.fillStyle = roomCol;
        eCtx.globalAlpha = bright;
        eCtx.fillRect(x0 + 1, y0 + 1, winW - 2, winH - 2);
        // Interior ceiling strip + desk shadow detail inside window
        eCtx.fillStyle = '#ffffff';
        eCtx.globalAlpha = bright * 0.45;
        eCtx.fillRect(x0 + 2, y0 + 2, winW - 4, 4);
        eCtx.fillStyle = '#050810';
        eCtx.globalAlpha = 0.35;
        eCtx.fillRect(x0 + 1, y0 + winH - 6, winW - 2, 5);
        eCtx.globalAlpha = 1.0;
      }
    }
  }

  const makeTex = (cnv, srgb) => {
    const t = new THREE.CanvasTexture(cnv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = TrackAssets.getAnisotropy();
    return t;
  };

  const mat = new THREE.MeshStandardMaterial({
    map: makeTex(diffCanvas, true),
    roughnessMap: makeTex(roughCanvas, false),
    emissiveMap: makeTex(emisCanvas, true),
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.04,
    roughness: 1.0,
    metalness: 0.65
  });
  mat.userData.baseGlow = 1.0;
  return mat;
}

function createRipplingBayWaterMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0b1c2c,
    roughness: 0.14,
    metalness: 0.18
  });
  mat.customProgramCacheKey = () => 'stage3_bay_water';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWaterWorld;
        float wWave(vec2 p) {
          return sin(p.x * 0.42 + cos(p.y * 0.28) * 1.6) * 0.5 +
                 cos(p.y * 0.55 - sin(p.x * 0.31) * 1.4) * 0.5;
        }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 wp = vWaterWorld.xz;
        float wx = wWave(wp + vec2(0.35, 0.0)) - wWave(wp - vec2(0.35, 0.0));
        float wz = wWave(wp + vec2(0.0, 0.35)) - wWave(wp - vec2(0.0, 0.35));
        vec3 rippleW = normalize(vec3(wx * 0.08, 1.0, wz * 0.08));
        normal = normalize((viewMatrix * vec4(rippleW, 0.0)).xyz);`
      );
  };
  return mat;
}

function buildNeoTokyoCityscape(track, controller) {
  const rng = mulberry32(9091);
  const isMobile = (track.quality === 'mobile');

  // 3 distinct curtain-wall skyscraper material sets
  const palettes = [
    {
      frame: '#121923', spandrelTrim: '#2a384b', glass: '#243a52',
      windowLights: ['#ffd28a', '#ffe8be', '#fff3dc', '#78dcff']
    },
    {
      frame: '#0e1520', spandrelTrim: '#1f3348', glass: '#1a334a',
      windowLights: ['#64e8ff', '#ccf6ff', '#ffd699', '#ffffff']
    },
    {
      frame: '#1a1c24', spandrelTrim: '#343846', glass: '#2c3342',
      windowLights: ['#ffbe72', '#ffe4b5', '#ff64a8', '#9ae8ff']
    }
  ];

  const facadeMats = palettes.map((p, idx) => {
    const m = createSkyscraperFacadeMaterial(4100 + idx * 97, p);
    controller.nightWindowMaterials.push(m);
    return m;
  });

  const geoBuckets = palettes.map(() => ({ verts: [], normals: [], uvs: [], indices: [] }));

  const hvacMats = [];
  const spireMats = [];
  const beaconMats = [];
  const crownLedBuckets = [[], [], []]; // cyan, amber, magenta
  const helipadMats = [];

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3();

  const towerCount = isMobile ? 72 : 112;
  const baseY = -1.2;

  for (let i = 0; i < towerCount; i++) {
    const w = 22 + rng() * 28;
    const d = 22 + rng() * 28;
    const h = 52 + Math.pow(rng(), 1.15) * 135;
    const halfDiag = Math.hypot(w, d) * 0.5 + 3.0;

    // Place towers both close to the expressway (8-85m) and across mid-city blocks (85-230m)
    const spread = i < 72 ? 82 : 210;
    const minOff = i < 72 ? (halfDiag + 3) : (halfDiag + 48);
    const spot = sampleRoadsideSpot(track, rng, minOff, minOff + spread, halfDiag, false);
    if (!spot) continue;

    const bucketIdx = i % 3;
    const arr = geoBuckets[bucketIdx];
    const yaw = Math.floor(rng() * 4) * (Math.PI * 0.25) + (rng() - 0.5) * 0.08;
    tmpEuler.set(0, yaw, 0);
    tmpQuat.setFromEuler(tmpEuler);

    const archetype = i % 5;
    let roofY = baseY + h;
    let topW = w, topD = d;

    if (archetype === 0) {
      // 1. Setback Wedding-Cake Supertall (podium + main shaft + recessed crown)
      const podH = Math.min(24, h * 0.22);
      const mainH = h * 0.56;
      const crownH = h - podH - mainH;
      mergeBoxIntoArrays(arr, spot.x, baseY + podH * 0.5, spot.z, w * 1.18, podH, d * 1.18, yaw);
      mergeBoxIntoArrays(arr, spot.x, baseY + podH + mainH * 0.5, spot.z, w, mainH, d, yaw);
      topW = w * 0.72; topD = d * 0.72;
      mergeBoxIntoArrays(arr, spot.x, baseY + podH + mainH + crownH * 0.5, spot.z, topW, crownH, topD, yaw);
    } else if (archetype === 1) {
      // 2. Twin-Core Split Tower with Elevated Skybridge
      const subW = w * 0.44;
      const off = w * 0.30;
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
      const h2 = h * 0.86;
      mergeBoxIntoArrays(arr, spot.x - off * cosY, baseY + h * 0.5, spot.z + off * sinY, subW, h, d * 0.92, yaw);
      mergeBoxIntoArrays(arr, spot.x + off * cosY, baseY + h2 * 0.5, spot.z - off * sinY, subW, h2, d * 0.92, yaw);
      // Skybridge at 62% height
      mergeBoxIntoArrays(arr, spot.x, baseY + h * 0.62, spot.z, w * 0.55, 7.5, d * 0.36, yaw);
      topW = subW * 0.9; topD = d * 0.85;
      // Offset roof center to taller twin shaft
      spot.x -= off * cosY;
      spot.z += off * sinY;
    } else if (archetype === 2) {
      // 3. Chamfered Octagonal Glass Spire
      const podH = 16;
      mergeBoxIntoArrays(arr, spot.x, baseY + podH * 0.5, spot.z, w * 1.05, podH, d * 1.05, yaw);
      const r0 = Math.min(w, d) * 0.50;
      const r1 = r0 * 0.76;
      mergeOctagonPrismIntoArrays(arr, spot.x, { y: baseY + podH, z: spot.z }, h - podH, r0, r1, yaw);
      topW = topD = r1 * 1.35;
    } else if (archetype === 3) {
      // 4. Stepped Tapered Financial Landmark
      const hA = h * 0.68;
      const hB = h * 0.22;
      const hC = h * 0.10;
      mergeBoxIntoArrays(arr, spot.x, baseY + hA * 0.5, spot.z, w, hA, d, yaw);
      mergeBoxIntoArrays(arr, spot.x, baseY + hA + hB * 0.5, spot.z, w * 0.80, hB, d * 0.80, yaw);
      topW = w * 0.56; topD = d * 0.56;
      mergeBoxIntoArrays(arr, spot.x, baseY + hA + hB + hC * 0.5, spot.z, topW, hC, topD, yaw);
    } else {
      // 5. Cruciform / Corner-Recessed Modernist High-Rise
      mergeBoxIntoArrays(arr, spot.x, baseY + h * 0.5, spot.z, w, h * 0.96, d * 0.66, yaw);
      mergeBoxIntoArrays(arr, spot.x, baseY + h * 0.5, spot.z, w * 0.66, h, d, yaw);
      topW = w * 0.62; topD = d * 0.62;
    }

    // Rooftop details: HVAC mechanical penthouse units
    const hvacW = Math.max(3.5, topW * 0.34);
    const hvacD = Math.max(3.5, topD * 0.34);
    const hvacH = 2.6 + rng() * 2.4;
    tmpPos.set(spot.x + (rng() - 0.5) * topW * 0.25, roofY + hvacH * 0.5, spot.z + (rng() - 0.5) * topD * 0.25);
    tmpScale.set(hvacW, hvacH, hvacD);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    hvacMats.push(tmpMat.clone());

    // Glowing parapet LED crown trim on ~55% of towers
    if (rng() < 0.58) {
      const ledIdx = i % 3;
      tmpPos.set(spot.x, roofY - 0.7, spot.z);
      tmpScale.set(topW + 0.35, 0.75, topD + 0.35);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      crownLedBuckets[ledIdx].push(tmpMat.clone());
    }

    // Rooftop Helipad on wide flat towers, or Lattice Spire + Red Aviation Beacon on supertalls
    if (h > 105 || archetype === 2) {
      const spireH = 14 + rng() * 18;
      tmpPos.set(spot.x, roofY + spireH * 0.5, spot.z);
      tmpScale.set(1, spireH, 1);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      spireMats.push(tmpMat.clone());

      tmpPos.set(spot.x, roofY + spireH + 0.5, spot.z);
      tmpScale.set(1, 1, 1);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      beaconMats.push(tmpMat.clone());
    } else if (topW > 14 && topD > 14 && rng() < 0.45) {
      const padR = Math.min(topW, topD) * 0.40;
      tmpPos.set(spot.x, roofY + 0.14, spot.z);
      tmpScale.set(padR, 1, padR);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      helipadMats.push(tmpMat.clone());
    }
  }

  // Build the 3 merged skyscraper meshes (3 draw calls for the entire city's building facades!)
  geoBuckets.forEach((arr, idx) => {
    if (arr.verts.length === 0) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr.verts, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(arr.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(arr.uvs, 2));
    g.setIndex(arr.indices);
    const mesh = new THREE.Mesh(g, facadeMats[idx]);
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = true;
    track.group.add(mesh);
  });

  // Rooftop HVAC units (1 draw call)
  if (hvacMats.length > 0) {
    const hGeo = new THREE.BoxGeometry(1, 1, 1);
    const hInst = new THREE.InstancedMesh(hGeo, track.materials.concrete, hvacMats.length);
    hvacMats.forEach((m, idx) => hInst.setMatrixAt(idx, m));
    hInst.instanceMatrix.needsUpdate = true;
    track.group.add(hInst);
  }

  // Rooftop LED parapet crown bands (up to 3 draw calls, automatically dimmed at Noon)
  const ledColors = [0x00e8ff, 0xffaa22, 0xff1e88];
  const ledGeo = new THREE.BoxGeometry(1, 1, 1);
  crownLedBuckets.forEach((mats, idx) => {
    if (mats.length === 0) return;
    const lMat = new THREE.MeshStandardMaterial({
      color: 0x101620,
      emissive: new THREE.Color(ledColors[idx]),
      emissiveIntensity: 0.05,
      roughness: 0.3
    });
    lMat.userData.baseGlow = 1.45;
    controller.nightWindowMaterials.push(lMat);
    const lInst = new THREE.InstancedMesh(ledGeo, lMat, mats.length);
    mats.forEach((m, k) => lInst.setMatrixAt(k, m));
    lInst.instanceMatrix.needsUpdate = true;
    track.group.add(lInst);
  });

  // Rooftop Helipads (1 draw call)
  if (helipadMats.length > 0) {
    const pCanvas = document.createElement('canvas');
    pCanvas.width = pCanvas.height = 128;
    const pCtx = pCanvas.getContext('2d');
    pCtx.fillStyle = '#242a34';
    pCtx.fillRect(0, 0, 128, 128);
    pCtx.strokeStyle = '#ffd000';
    pCtx.lineWidth = 6;
    pCtx.beginPath();
    pCtx.arc(64, 64, 52, 0, Math.PI * 2);
    pCtx.stroke();
    pCtx.fillStyle = '#f4f7fa';
    pCtx.font = '900 56px Arial, sans-serif';
    pCtx.textAlign = 'center';
    pCtx.textBaseline = 'middle';
    pCtx.fillText('H', 64, 66);
    const pTex = new THREE.CanvasTexture(pCanvas);
    pTex.colorSpace = THREE.SRGBColorSpace;
    const pMat = new THREE.MeshStandardMaterial({
      map: pTex,
      emissiveMap: pTex,
      emissive: new THREE.Color(0xffe088),
      emissiveIntensity: 0.04,
      roughness: 0.7
    });
    pMat.userData.baseGlow = 0.65;
    controller.nightWindowMaterials.push(pMat);
    const pGeo = new THREE.CylinderGeometry(1, 1, 0.25, 16);
    const pInst = new THREE.InstancedMesh(pGeo, pMat, helipadMats.length);
    helipadMats.forEach((m, k) => pInst.setMatrixAt(k, m));
    pInst.instanceMatrix.needsUpdate = true;
    track.group.add(pInst);
  }

  // Rooftop Antenna Spires & Red Aviation Warning Beacons (2 draw calls)
  if (spireMats.length > 0) {
    const sGeo = new THREE.CylinderGeometry(0.14, 0.42, 1.0, 6);
    const sInst = new THREE.InstancedMesh(sGeo, track.materials.guardrail, spireMats.length);
    spireMats.forEach((m, k) => sInst.setMatrixAt(k, m));
    sInst.instanceMatrix.needsUpdate = true;
    track.group.add(sInst);
  }
  if (beaconMats.length > 0) {
    const bGeo = new THREE.SphereGeometry(0.55, 8, 6);
    const bMat = new THREE.MeshStandardMaterial({
      color: 0xff1122,
      emissive: new THREE.Color(0xff1122),
      emissiveIntensity: 3.6
    });
    const bInst = new THREE.InstancedMesh(bGeo, bMat, beaconMats.length);
    beaconMats.forEach((m, k) => bInst.setMatrixAt(k, m));
    bInst.instanceMatrix.needsUpdate = true;
    track.group.add(bInst);
  }

  // Sync window glow immediately to current time of day
  controller.setTimeOfDay(track.timeOfDay || 'noon');
}

function buildNeoTokyoBillboards(track, controller) {
  const billboardConfigs = [
    { u: track.uNear(55, 647),    title: 'APEX GP',      sub: 'TOKYO BAY EXPRESSWAY', bg: '#081422', accent: '#00f0ff' },
    { u: track.uNear(596, 820),   title: 'VELOCE',       sub: 'SYNTHETIC TURBO TECH', bg: '#18081e', accent: '#ff2288' },
    { u: track.uNear(464, -519),  title: 'NITRO N2O',    sub: 'HIGH OCTANE PERFORMANCE', bg: '#1a1005', accent: '#ffaa00' },
    { u: track.uNear(-334, -494), title: 'SHUTO C1',     sub: 'METROPOLIS INNER LOOP', bg: '#061624', accent: '#38e8ff' },
    { u: track.uNear(-312, 466),  title: 'HARBOR',       sub: 'RAINBOW BRIDGE APPROACH', bg: '#081a12', accent: '#39ff14' }
  ];

  billboardConfigs.forEach((cfg) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = cfg.bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = cfg.accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = cfg.accent;
    ctx.fillRect(22, 24, 14, 112);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px Arial, sans-serif';
    ctx.fillText(cfg.title, 54, 86);
    ctx.fillStyle = cfg.accent;
    ctx.font = '700 22px Consolas, monospace';
    ctx.fillText(cfg.sub, 56, 124);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const bMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.35,
      roughness: 0.3
    });
    bMat.userData.baseGlow = 1.15;
    controller.nightWindowMaterials.push(bMat);

    const f = track.bankFrameAt(cfg.u);
    const gantry = new THREE.Group();
    gantry.position.copy(f.pt);
    window.alignAlong(gantry.quaternion, f.tangent, false);

    const hw = track.roadWidth * 0.5 + 1.9;
    const legGeo = new THREE.CylinderGeometry(0.32, 0.38, 12.2, 8);
    const legL = new THREE.Mesh(legGeo, track.materials.guardrail);
    legL.position.set(-hw, 6.1, 0);
    const legR = legL.clone();
    legR.position.x = hw;
    const truss = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 1.2, 0.8, 0.8), track.materials.guardrail);
    truss.position.set(0, 11.8, 0);

    const board = new THREE.Mesh(new THREE.BoxGeometry(16.5, 4.8, 0.55), bMat);
    board.position.set(0, 11.8, 0);

    gantry.add(legL, legR, truss, board);
    track.group.add(gantry);
  });
}

function buildDetailedSuspensionBridge(track, controller) {
  const cableStartU = track.uNear(742, 661);
  const cableEndU   = track.uNear(811, 24);
  const towerUs     = [track.uNear(804, 510), track.uNear(833, 186)];
  const up = new THREE.Vector3(0, 1, 0);

  const towerMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.72,
    roughness: 0.32
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xaab8c8,
    metalness: 0.85,
    roughness: 0.24
  });

  // 1. Twin 78m A-Frame Suspension Pylons with Concrete Bay Caissons & Diagonal Steel X-Bracing
  const towerSaddleHeight = 56.0; // height above bridge deck
  towerUs.forEach((tu) => {
    const deckPt = track.curve.getPointAt(tu);
    const tangent = track.curve.getTangentAt(tu).normalize();
    const towerGroup = new THREE.Group();
    towerGroup.position.copy(deckPt);
    window.alignAlong(towerGroup.quaternion, tangent, false);

    const waterDrop = deckPt.y - (-1.5);
    // Concrete marine caissons anchored into Tokyo Bay
    const caissonGeo = new THREE.BoxGeometry(6.8, waterDrop + 2.5, 9.5);
    const cL = new THREE.Mesh(caissonGeo, track.materials.concrete);
    cL.position.set(-14.2, -waterDrop * 0.5 + 0.5, 0);
    const cR = cL.clone();
    cR.position.x = 14.2;
    towerGroup.add(cL, cR);

    // Tapered steel pylon legs extending from caisson top to +62m above deck
    const totalLegH = 62.0 + waterDrop * 0.4;
    const legGeo = new THREE.BoxGeometry(2.6, totalLegH, 3.2);
    const legL = new THREE.Mesh(legGeo, towerMat);
    legL.position.set(-14.0, 62.0 - totalLegH * 0.5, 0);
    legL.rotation.z = -0.018; // subtle architectural inward A-frame batter
    const legR = legL.clone();
    legR.position.x = 14.0;
    legR.rotation.z = 0.018;
    legL.castShadow = legR.castShadow = track.quality !== 'mobile';
    towerGroup.add(legL, legR);

    // 3 Horizontal portal cross-girders + Diagonal X-bracing trusses
    [22.0, 41.0, 58.0].forEach((bh) => {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(28.2, 2.2, 2.2), towerMat);
      brace.position.set(0, bh, 0);
      towerGroup.add(brace);
    });

    [[22.0, 41.0], [41.0, 58.0]].forEach(([y0, y1]) => {
      const dy = y1 - y0;
      const diagLen = Math.hypot(26.0, dy);
      const ang = Math.atan2(dy, 26.0);
      const dGeo = new THREE.BoxGeometry(diagLen, 0.85, 0.95);
      const d1 = new THREE.Mesh(dGeo, towerMat);
      d1.position.set(0, (y0 + y1) * 0.5, 0);
      d1.rotation.z = ang;
      const d2 = d1.clone();
      d2.rotation.z = -ang;
      towerGroup.add(d1, d2);
    });

    // Red aviation obstruction beacons on pylon peaks
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff1122, emissive: 0xff1122, emissiveIntensity: 3.8 });
    const bGeo = new THREE.SphereGeometry(0.65, 8, 6);
    [-13.4, 13.4].forEach((bx) => {
      const b = new THREE.Mesh(bGeo, beaconMat);
      b.position.set(bx, 62.7, 0);
      towerGroup.add(b);
    });

    track.group.add(towerGroup);
  });

  // Piecewise catenary height profile matching the 2 tower positions accurately!
  const spanU = cableEndU - cableStartU;
  const t1Frac = (towerUs[0] - cableStartU) / spanU;
  const t2Frac = (towerUs[1] - cableStartU) / spanU;

  const cableHeightAboveDeck = (frac) => {
    if (frac <= t1Frac) {
      // Approach span from north anchorage up to Tower 1 saddle
      const t = frac / Math.max(0.01, t1Frac);
      return 1.5 + (towerSaddleHeight - 1.5) * (t * t);
    } else if (frac <= t2Frac) {
      // Main centre suspension span between Tower 1 and Tower 2 (parabolic catenary sag to +4.8m)
      const mid = (frac - t1Frac) / Math.max(0.01, t2Frac - t1Frac) * 2.0 - 1.0; // -1 .. +1
      return 4.8 + (towerSaddleHeight - 4.8) * (mid * mid);
    } else {
      // Exit span from Tower 2 saddle down to south anchorage
      const t = 1.0 - (frac - t2Frac) / Math.max(0.01, 1.0 - t2Frac);
      return 1.5 + (towerSaddleHeight - 1.5) * (t * t);
    }
  };

  // 2. Main Catenary Cables, Vertical Suspender Hangers (InstancedMesh) & Necklace Lights (InstancedMesh)
  const hangerMats = [];
  const necklaceMats = [];
  const tmpMat = new THREE.Matrix4();
  const idQuat = new THREE.Quaternion();

  const cableSamples = 44;
  for (let side = -1; side <= 1; side += 2) {
    const cablePts = [];
    for (let s = 0; s <= cableSamples; s++) {
      const frac = s / cableSamples;
      const u = (cableStartU + frac * spanU) % 1.0;
      const f = track.bankFrameAt(u);
      const hAbove = cableHeightAboveDeck(frac);
      const edgePt = f.pt.clone().addScaledVector(f.right, side * 13.8);
      const cPt = edgePt.clone().addScaledVector(up, hAbove);
      cablePts.push(cPt);

      // Vertical suspender hanger cable dropping down to bridge deck edge
      if (s > 0 && s < cableSamples && hAbove > 2.4) {
        const hangerLen = hAbove - 0.3;
        const midPt = edgePt.clone().addScaledVector(up, 0.3 + hangerLen * 0.5);
        tmpMat.compose(midPt, idQuat, new THREE.Vector3(1, hangerLen, 1));
        hangerMats.push(tmpMat.clone());
      }

      if (s % 2 === 0) {
        tmpMat.compose(cPt, idQuat, new THREE.Vector3(1, 1, 1));
        necklaceMats.push(tmpMat.clone());
      }
    }

    const cableCurve = new THREE.CatmullRomCurve3(cablePts);
    const cableGeo = new THREE.TubeGeometry(cableCurve, 48, 0.34, 8, false);
    const cableMesh = new THREE.Mesh(cableGeo, cableMat);
    track.group.add(cableMesh);
  }

  if (hangerMats.length > 0) {
    const hGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.0, 5);
    const hInst = new THREE.InstancedMesh(hGeo, cableMat, hangerMats.length);
    hangerMats.forEach((m, idx) => hInst.setMatrixAt(idx, m));
    hInst.instanceMatrix.needsUpdate = true;
    track.group.add(hInst);
  }

  if (necklaceMats.length > 0) {
    const nGeo = new THREE.SphereGeometry(0.32, 6, 6);
    const nMat = new THREE.MeshStandardMaterial({
      color: 0xe8f8ff,
      emissive: new THREE.Color(0x66e8ff),
      emissiveIntensity: 0.05
    });
    nMat.userData.baseGlow = 1.6;
    controller.nightWindowMaterials.push(nMat);
    const nInst = new THREE.InstancedMesh(nGeo, nMat, necklaceMats.length);
    necklaceMats.forEach((m, idx) => nInst.setMatrixAt(idx, m));
    nInst.instanceMatrix.needsUpdate = true;
    track.group.add(nInst);
  }
}

// ============================================================================
// PART 3B: 360-DEGREE DISTANT MOUNTAIN & SKYLINE BACKDROPS WITH HORIZON HAZE
// ============================================================================

function applyHorizonHazeShader(mat, baseAerialMix = 0.34, mistFadeHeight = 145.0) {
  mat.customProgramCacheKey = () => `stage3_horizon_${baseAerialMix}_${mistFadeHeight}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHorizonY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHorizonY = transformed.y;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHorizonY;')
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          // Dissolve lower base into sky horizon haze while letting high peaks & lit skyline towers rise cleanly into upper sky
          float verticalMist = 1.0 - smoothstep(-8.0, ${mistFadeHeight.toFixed(1)}, vHorizonY);
          verticalMist = pow(clamp(verticalMist, 0.0, 1.0), 1.35);
          #ifdef FOG_EXP2
            float effDensity = min(fogDensity, 0.00038) * mix(0.35, 1.15, verticalMist);
            float sceneFog = 1.0 - exp(-effDensity * effDensity * vFogDepth * vFogDepth);
          #else
            float sceneFog = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          float hazeFactor = clamp(max(sceneFog * 0.55, ${baseAerialMix.toFixed(2)} + (0.96 - ${baseAerialMix.toFixed(2)}) * verticalMist), 0.0, 0.96);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, hazeFactor);
        #endif`
      );
  };
  return mat;
}

function buildMountainBackdropRing(options) {
  const {
    radius, radialSegs, heightRows, baseY, heightFn, colorFn, material
  } = options;

  const verts = [];
  const colors = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r <= heightRows; r++) {
    const vf = r / heightRows; // 0 at base -> 1 at peak ridge
    for (let s = 0; s <= radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const peakH = heightFn(ang, vf);
      // Indent mid-slopes with natural ridge spurs & gullies so mountains have 3D volume, not a flat paper cutout!
      const spur = Math.sin(ang * 29.0 + vf * 3.2) * 0.055 + Math.cos(ang * 17.0 - vf * 2.1) * 0.045;
      const rad = radius * (1.0 + (1.0 - vf) * 0.16 + spur * (1.0 - Math.abs(vf - 0.5)));
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = baseY + peakH * Math.pow(vf, 1.18);

      verts.push(x, y, z);
      const rgb = colorFn(ang, vf, y, peakH);
      colors.push(rgb[0], rgb[1], rgb[2]);
      uvs.push((s / radialSegs) * 28.0, vf * 4.0);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < heightRows; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      // Inward-facing normals toward the camera at ring centre!
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

function buildDistantHorizonScenery(track, controller) {
  const hGroup = new THREE.Group();
  controller.horizonGroup = hGroup;
  track.group.add(hGroup);

  const isMobile = (track.quality === 'mobile');
  const radialSegs = isMobile ? 96 : 168;

  if (track.trackId === 'alpine') {
    // 1. Mid-Distance Pine-Forested Foothill Ridge Ring (R = 1120 m)
    const midMat = applyHorizonHazeShader(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide
    }), 0.14, 115.0);

    const midRing = buildMountainBackdropRing({
      radius: 1120,
      radialSegs,
      heightRows: 5,
      baseY: -35,
      heightFn: (ang) => {
        const cx = Math.cos(ang) * 2.4, cz = Math.sin(ang) * 2.4;
        return 105 + ridgeNoise2D(cx + 1.3, cz - 2.1, 4) * 145;
      },
      colorFn: (ang, vf, y) => {
        const snow = Math.max(0, Math.min(1, (y - 115) / 55));
        const rock = Math.max(0, Math.min(1, (vf - 0.45) / 0.4));
        const r = 0.13 * (1 - rock) + 0.36 * rock;
        const g = 0.22 * (1 - rock) + 0.38 * rock;
        const b = 0.15 * (1 - rock) + 0.42 * rock;
        return [r + (0.88 - r) * snow, g + (0.91 - g) * snow, b + (0.96 - b) * snow];
      },
      material: midMat
    });
    hGroup.add(midRing);

    // 2. Far Towering Snow-Capped Alpine Massifs (R = 1720 m, peaks rising up to 380 m!)
    const farMat = applyHorizonHazeShader(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide
    }), 0.24, 190.0);
    TrackAssets.bindTexture(track.ownerTag, 'alpine_rock', 'diff', (t) => {
      farMat.map = t;
      farMat.needsUpdate = true;
    });

    const farRing = buildMountainBackdropRing({
      radius: 1720,
      radialSegs,
      heightRows: 6,
      baseY: -30,
      heightFn: (ang) => {
        const cx = Math.cos(ang) * 3.1, cz = Math.sin(ang) * 3.1;
        const jagged = Math.pow(ridgeNoise2D(cx - 4.2, cz + 3.7, 4), 1.25);
        const horn = Math.pow(Math.max(0, Math.sin(ang * 5.0 + 0.8)), 4.0) * 95;
        return 175 + jagged * 215 + horn;
      },
      colorFn: (ang, vf, y) => {
        const n = valueNoise2D(Math.cos(ang) * 9.0, Math.sin(ang) * 9.0);
        const snowLine = 110 + n * 42;
        const snow = Math.max(0, Math.min(1, (y - snowLine) / 58));
        // Steep arête rock streaks peeking through snow
        const ridgeRock = Math.abs(Math.sin(ang * 23.0)) > 0.82 ? 0.35 : 1.0;
        const s = snow * ridgeRock;
        return [
          0.38 + (1.12 - 0.38) * s,
          0.41 + (1.15 - 0.41) * s,
          0.47 + (1.22 - 0.47) * s
        ];
      },
      material: farMat
    });
    hGroup.add(farRing);

  } else if (track.trackId === 'canyon') {
    // 1. Mid-Distance Stratified Canyon Rim & Red-Rock Mesas (R = 1080 m)
    const terrace = (h, step) => {
      const i = Math.floor(h / step);
      const f = h / step - i;
      return (i + (f < 0.72 ? f * 0.22 : 0.1584 + ((f - 0.72) / 0.28) * 0.8416)) * step;
    };

    const midMat = applyHorizonHazeShader(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide
    }), 0.15, 115.0);

    const midMesa = buildMountainBackdropRing({
      radius: 1080,
      radialSegs,
      heightRows: 6,
      baseY: -35,
      heightFn: (ang) => {
        const cx = Math.cos(ang) * 2.6, cz = Math.sin(ang) * 2.6;
        const raw = 95 + ridgeNoise2D(cx + 5.1, cz - 1.8, 4) * 140;
        return terrace(raw, 28.0); // flat-topped Monument-Valley tableland mesas!
      },
      colorFn: (ang, vf, y) => {
        const band = Math.sin(y * 0.14 + Math.cos(ang * 3.0) * 1.5);
        const ochre = band > 0.15 ? 1.0 : 0.0;
        return [
          0.62 + 0.24 * ochre,
          0.27 + 0.21 * ochre,
          0.16 + 0.13 * ochre
        ];
      },
      material: midMat
    });
    hGroup.add(midMesa);

    // 2. Far Desert Butte & Badlands Horizon Range (R = 1680 m)
    const farMat = applyHorizonHazeShader(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide
    }), 0.26, 175.0);

    const farMesa = buildMountainBackdropRing({
      radius: 1680,
      radialSegs,
      heightRows: 5,
      baseY: -30,
      heightFn: (ang) => {
        const cx = Math.cos(ang) * 3.4, cz = Math.sin(ang) * 3.4;
        const raw = 135 + ridgeNoise2D(cx - 2.7, cz + 6.4, 4) * 190;
        return terrace(raw, 36.0);
      },
      colorFn: (ang, vf, y) => {
        const band = Math.sin(y * 0.11);
        return [0.72 + 0.14 * band, 0.36 + 0.12 * band, 0.24 + 0.08 * band];
      },
      material: farMat
    });
    hGroup.add(farMesa);

  } else if (track.trackId === 'singapore') {
    // MARINA BAY: low distant skyline ring across the water (Singapore is flat: no mountains)
    const rng = mulberry32(6505);
    const skyArr = { verts: [], normals: [], uvs: [], indices: [] };
    const distantCount = isMobile ? 120 : 220;
    for (let i = 0; i < distantCount; i++) {
      const ang = (i / distantCount) * Math.PI * 2 + (rng() - 0.5) * 0.02;
      const rad = 1750 + rng() * 300;
      const cx = Math.cos(ang) * rad;
      const cz = 250 + Math.sin(ang) * rad;
      const cluster = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(ang * 3.0 + 2.2), 1.6);
      const w = 18 + rng() * 30, d = 18 + rng() * 30;
      const h = (22 + Math.pow(rng(), 2.2) * 170) * cluster;
      mergeBoxIntoArrays(skyArr, cx, -6 + h * 0.5, cz, w, h, d, ang, 46.0);
    }
    const skyFacade = createSkyscraperFacadeMaterial(6611, {
      frame: '#1c232c', spandrelTrim: '#2c3744', glass: '#2a3d52',
      windowLights: ['#ffe2b0', '#fff2dc', '#bfe8ff', '#ffd27a']
    });
    skyFacade.userData.baseGlow = 0.8;
    controller.nightWindowMaterials.push(skyFacade);
    applyHorizonHazeShader(skyFacade, 0.30, 140.0);
    const skyGeo = new THREE.BufferGeometry();
    skyGeo.setAttribute('position', new THREE.Float32BufferAttribute(skyArr.verts, 3));
    skyGeo.setAttribute('normal', new THREE.Float32BufferAttribute(skyArr.normals, 3));
    skyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skyArr.uvs, 2));
    skyGeo.setIndex(skyArr.indices);
    const skyMesh = new THREE.Mesh(skyGeo, skyFacade);
    skyMesh.frustumCulled = false;
    hGroup.add(skyMesh);
  } else {
    // NEO TOKYO: 360-Degree Distant Metropolis Skyline Ring + Hazy Tokyo Bay Range & Mt. Fuji Cone!
    const rng = mulberry32(8088);
    const skyArr = { verts: [], normals: [], uvs: [], indices: [] };
    const distantCount = isMobile ? 120 : 210;

    for (let i = 0; i < distantCount; i++) {
      const ang = (i / distantCount) * Math.PI * 2 + (rng() - 0.5) * 0.025;
      const rad = 1350 + rng() * 270;
      const cx = Math.cos(ang) * rad;
      const cz = Math.sin(ang) * rad;
      const clusterDensity = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(ang * 4.0 + 0.9), 1.4);
      const w = 16 + rng() * 26;
      const d = 16 + rng() * 26;
      const h = (26 + Math.pow(rng(), 2.5) * 235) * clusterDensity;
      mergeBoxIntoArrays(skyArr, cx, -8 + h * 0.5, cz, w, h, d, ang, 46.0);
    }

    const skyFacade = createSkyscraperFacadeMaterial(8811, {
      frame: '#0d131d', spandrelTrim: '#1b2636', glass: '#162538',
      windowLights: ['#ffdca4', '#ffeac8', '#8ce4ff', '#fff4e0']
    });
    skyFacade.userData.baseGlow = 0.72;
    controller.nightWindowMaterials.push(skyFacade);
    applyHorizonHazeShader(skyFacade, 0.20, 125.0);

    const skyGeo = new THREE.BufferGeometry();
    skyGeo.setAttribute('position', new THREE.Float32BufferAttribute(skyArr.verts, 3));
    skyGeo.setAttribute('normal', new THREE.Float32BufferAttribute(skyArr.normals, 3));
    skyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skyArr.uvs, 2));
    skyGeo.setIndex(skyArr.indices);
    const skyMesh = new THREE.Mesh(skyGeo, skyFacade);
    skyMesh.frustumCulled = false;
    hGroup.add(skyMesh);

    // Distant Coastal Mountain Range + Iconic Snow-Crowned Mt. Fuji Volcanic Cone across Tokyo Bay!
    const fujiMat = applyHorizonHazeShader(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide
    }), 0.24, 210.0);

    const fujiAngle = -2.25;
    const coastalRing = buildMountainBackdropRing({
      radius: 1850,
      radialSegs,
      heightRows: 6,
      baseY: -25,
      heightFn: (ang) => {
        let dAng = Math.abs(ang - fujiAngle);
        if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
        // Graceful logarithmic volcanic cone silhouette of Mt. Fuji with crater plateau
        const fujiCone = dAng < 0.42 ? Math.min(335, 365 * Math.pow(1.0 - dAng / 0.42, 1.55)) : 0;
        const coastalHills = 55 + ridgeNoise2D(Math.cos(ang) * 2.5, Math.sin(ang) * 2.5, 3) * 75;
        return Math.max(coastalHills, fujiCone);
      },
      colorFn: (ang, vf, y) => {
        const snow = Math.max(0, Math.min(1, (y - 215) / 65));
        return [
          0.20 + (0.95 - 0.20) * snow,
          0.26 + (0.97 - 0.26) * snow,
          0.38 + (1.02 - 0.38) * snow
        ];
      },
      material: fujiMat
    });
    hGroup.add(coastalRing);
  }

  // Apply initial mobile/medium scale if needed and sync time-of-day glow
  controller.setQuality(track.quality || 'ultra');
  controller.setTimeOfDay(track.timeOfDay || 'noon');
}


// ============================================================================
// PART 5: ROADSIDE INFRASTRUCTURE - utility poles & power lines, billboards, floodlight towers
// Close-to-the-road detail that streams past the camera and sells the speed.
// ============================================================================

function roadsideGroundY(track, x, z, fallbackY) {
  if (track.terrainProfile) return track.terrainHeightAt(x, z, track.terrainProfile);
  return fallbackY;
}

// Fictional trackside advertising boards (original brands only)
const _billboardMatCache = new Map();
function getBillboardMaterial(design) {
  if (_billboardMatCache.has(design)) return _billboardMatCache.get(design);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const designs = [
    { bg: ['#0b2a5c', '#1565c0'], title: 'NOVA TYRES', sub: 'GRIP THAT HOLDS THE LINE', fg: '#ffffff', accent: '#ffd400' },
    { bg: ['#b3121a', '#ff3b2f'], title: 'APEX OIL', sub: 'FULL SYNTHETIC  5W-40', fg: '#ffffff', accent: '#111111' },
    { bg: ['#101214', '#2b2f36'], title: 'VOLTRA', sub: 'ENERGY DRINK', fg: '#7dff3a', accent: '#7dff3a' },
    { bg: ['#f2f2f2', '#d9dde3'], title: 'KESTREL', sub: 'PERFORMANCE BRAKES', fg: '#d01020', accent: '#1b1f27' },
    { bg: ['#ff8a00', '#ffb000'], title: 'ORBIT FM', sub: '101.7  RACE RADIO', fg: '#1a1a1a', accent: '#ffffff' },
    { bg: ['#00303a', '#00838f'], title: 'HALCYON', sub: 'WATCHES  SINCE 1962', fg: '#e8f8fa', accent: '#ffcf6a' }
  ];
  const d = designs[design % designs.length];
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, d.bg[0]);
  g.addColorStop(1, d.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // Bold diagonal accent stripe
  ctx.fillStyle = d.accent;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(360, 0); ctx.lineTo(420, 0); ctx.lineTo(300, 256); ctx.lineTo(240, 256);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = d.fg;
  ctx.font = 'italic 900 78px Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(d.title, 28, 108);
  ctx.font = '700 28px Arial, sans-serif';
  ctx.fillText(d.sub, 32, 186);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.sharedAsset = true;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.55,
    metalness: 0.05,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.03
  });
  mat.userData.sharedAsset = true;
  mat.userData.baseGlow = 0.55; // floodlit boards at night
  _billboardMatCache.set(design, mat);
  return mat;
}

/**
 * opts: { poles: bool, billboards: count, floodlights: count, poleSide: 1|-1, seed }
 */
function buildRoadsideInfrastructure(track, controller, opts = {}) {
  const segs = track.segments;
  const hw = track.roadWidth * 0.5;
  const L = track.trackLength;
  const rng = mulberry32(opts.seed || 1234);
  const isMobile = track.quality === 'mobile';
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);

  // ---- 1. Wooden utility poles with sagging power lines -------------------------------
  if (opts.poles) {
    const spacing = opts.poleSpacing || 42;
    const count = Math.floor(L / spacing);
    const offset = hw + (opts.poleOffset || 7.5);
    const poleMats = [], armMats = [];
    const tops = []; // [{a, b, c} wire attach points] or null for a gap
    let side = opts.poleSide || 1;
    for (let k = 0; k < count; k++) {
      const u = k / count;
      if (inAlpineTunnel(track, u)) { tops.push(null); continue; }
      const f = track.bankFrameAt(u);
      // Swap sides now and then where the road bends the other way, like a real line crossing over
      let placed = null;
      for (const s of [side, -side]) {
        const p = f.pt.clone().addScaledVector(f.right, s * offset);
        if (track.queryRoad(p.x, p.z, 2).dist > offset - 0.8) { placed = { p, s }; break; }
      }
      if (!placed) { tops.push(null); continue; }
      if (placed.s !== side) { tops.push(null); side = placed.s; } // break the wire across the road
      const p = placed.p;
      const gy = roadsideGroundY(track, p.x, p.z, f.pt.y - 0.6);
      // Skip poles that would float over a drop or be buried in a cliff
      if (gy > f.pt.y + 6 || gy < f.pt.y - 10) { tops.push(null); continue; }
      const h = 10.5 + rng() * 1.2;
      const lean = (rng() - 0.5) * 0.04;
      window.alignAlong(tmpQ, f.tangent, false);
      const leanQ = new THREE.Quaternion().setFromAxisAngle(f.tangent, lean);
      const q = leanQ.multiply(tmpQ.clone());
      tmpM.compose(new THREE.Vector3(p.x, gy + h * 0.5 - 0.5, p.z), q, new THREE.Vector3(1, h, 1));
      poleMats.push(tmpM.clone());
      const armY = gy + h - 1.1;
      tmpM.compose(new THREE.Vector3(p.x, armY, p.z), q, one);
      armMats.push(tmpM.clone());
      const r = f.right;
      tops.push({
        a: new THREE.Vector3(p.x + r.x * 0.95, armY + 0.12, p.z + r.z * 0.95),
        b: new THREE.Vector3(p.x - r.x * 0.95, armY + 0.12, p.z - r.z * 0.95),
        c: new THREE.Vector3(p.x, gy + h - 0.45, p.z)
      });
    }

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.92 });
    if (poleMats.length) {
      const poleGeo = new THREE.CylinderGeometry(0.13, 0.17, 1, 7);
      const poles = new THREE.InstancedMesh(poleGeo, woodMat, poleMats.length);
      poleMats.forEach((m, i) => poles.setMatrixAt(i, m));
      poles.castShadow = !isMobile;
      track.group.add(poles);

      const armGeo = new THREE.BoxGeometry(2.3, 0.14, 0.14);
      const arms = new THREE.InstancedMesh(armGeo, woodMat, armMats.length);
      armMats.forEach((m, i) => arms.setMatrixAt(i, m));
      track.group.add(arms);
    }

    // Catenary wires between consecutive poles on the same side
    const wv = [];
    const SUB = 10;
    for (let k = 0; k < tops.length; k++) {
      const t0 = tops[k], t1 = tops[(k + 1) % tops.length];
      if (!t0 || !t1) continue;
      if (t0.c.distanceTo(t1.c) > spacing * 1.8) continue;
      ['a', 'b', 'c'].forEach((key) => {
        const A = t0[key], B = t1[key];
        const sag = 0.55 + A.distanceTo(B) * 0.012;
        for (let sIdx = 0; sIdx < SUB; sIdx++) {
          const s0 = sIdx / SUB, s1 = (sIdx + 1) / SUB;
          const y0 = A.y + (B.y - A.y) * s0 - sag * 4 * s0 * (1 - s0);
          const y1 = A.y + (B.y - A.y) * s1 - sag * 4 * s1 * (1 - s1);
          wv.push(A.x + (B.x - A.x) * s0, y0, A.z + (B.z - A.z) * s0,
                  A.x + (B.x - A.x) * s1, y1, A.z + (B.z - A.z) * s1);
        }
      });
    }
    if (wv.length) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
      const wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x15171a }));
      track.group.add(wires);
    }
  }

  // ---- 2. Trackside billboards on the outside of straights -------------------------------
  const curv = track.roadTelemetry ? track.roadTelemetry.smoothCurv : null;
  if (opts.billboards && curv) {
    const want = opts.billboards;
    const buckets = new Map();
    const legMats = [];
    let placed = 0, tries = 0;
    const minGap = L / (want * 1.6);
    // "Straight" is relative: the straightest 40% of this circuit
    const sortedCurv = Array.from(curv, Math.abs).sort((a, b) => a - b);
    const straightLimit = Math.max(0.01, sortedCurv[Math.floor(sortedCurv.length * 0.4)]);
    const used = [];
    while (placed < want && tries < want * 30) {
      tries++;
      const u = rng();
      const i = Math.floor(u * segs);
      if (Math.abs(curv[i]) > straightLimit) continue; // straights & gentle bends only
      if (inAlpineTunnel(track, u)) continue;
      if (used.some(v => Math.min(Math.abs(v - u), 1 - Math.abs(v - u)) * L < minGap)) continue;
      const distStart = Math.min(u, 1 - u) * L;
      if (distStart < 60) continue; // keep the grid clear
      const f = track.bankFrameAt(u);
      const s = rng() < 0.5 ? 1 : -1;
      const off = hw + (opts.billboardOffset || 9.5) + rng() * 3;
      const p = f.pt.clone().addScaledVector(f.right, s * off);
      if (track.queryRoad(p.x, p.z, 2).dist < off - 1.0) continue;
      if (opts.avoid && opts.avoid(p.x, p.z)) continue;
      const gy = roadsideGroundY(track, p.x, p.z, f.pt.y - 0.6);
      if (gy > f.pt.y + 5 || gy < f.pt.y - 8) continue;
      used.push(u);
      placed++;

      // Face oncoming cars, toed in toward the road
      const faceDir = f.tangent.clone().negate().addScaledVector(f.right, -s * 0.45).normalize();
      window.alignAlong(tmpQ, faceDir, false);
      const boardY = Math.max(gy + 5.2, f.pt.y + 4.2);
      tmpM.compose(new THREE.Vector3(p.x, boardY, p.z), tmpQ, new THREE.Vector3(9.0, 4.2, 0.25));
      const mat = getBillboardMaterial(Math.floor(rng() * 6));
      if (!buckets.has(mat)) buckets.set(mat, []);
      buckets.get(mat).push(tmpM.clone());
      const sideV = new THREE.Vector3(1, 0, 0).applyQuaternion(tmpQ);
      const legH = boardY - gy;
      [-3.0, 3.0].forEach((lx) => {
        tmpM.compose(new THREE.Vector3(p.x + sideV.x * lx, gy + legH * 0.5, p.z + sideV.z * lx), tmpQ, new THREE.Vector3(1, legH, 1));
        legMats.push(tmpM.clone());
      });
    }
    const boardGeo = new THREE.BoxGeometry(1, 1, 1);
    for (const [mat, list] of buckets) {
      const g = track.materials.guardrail;
      // Box faces: +x, -x, +y, -y, +z (front, toward oncoming cars), -z (plain back)
      const inst = new THREE.InstancedMesh(boardGeo, [g, g, g, g, mat, g], list.length);
      list.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.castShadow = !isMobile;
      track.group.add(inst);
      if (!controller.nightWindowMaterials.includes(mat)) controller.nightWindowMaterials.push(mat);
    }
    if (legMats.length) {
      const legGeo = new THREE.BoxGeometry(0.28, 1, 0.28);
      const legs = new THREE.InstancedMesh(legGeo, track.materials.guardrail, legMats.length);
      legMats.forEach((m, i) => legs.setMatrixAt(i, m));
      legs.castShadow = !isMobile;
      track.group.add(legs);
    }
  }

  // ---- 3. Floodlight towers behind the barriers ---------------------------------------
  if (opts.floodlights) {
    const n = opts.floodlights;
    const mastMats = [], headMats = [], frameMats = [];
    const towerH = opts.floodlightHeight || 24;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      if (inAlpineTunnel(track, u)) continue;
      const f = track.bankFrameAt(u);
      const c = curv ? curv[Math.floor(u * segs) % segs] : 0;
      // Outside of the bend (or alternate on straights)
      const s = Math.abs(c) > 0.004 ? (c > 0 ? 1 : -1) : (k % 2 ? 1 : -1);
      let p = null;
      for (const side of [s, -s]) {
        const off = hw + (opts.floodlightOffset || 11);
        const cand = f.pt.clone().addScaledVector(f.right, side * off);
        if (opts.avoid && opts.avoid(cand.x, cand.z)) continue;
        if (track.queryRoad(cand.x, cand.z, 2).dist > off - 1.0) { p = { cand, side }; break; }
      }
      if (!p) continue;
      const gy = roadsideGroundY(track, p.cand.x, p.cand.z, f.pt.y - 0.6);
      if (gy > f.pt.y + 8 || gy < f.pt.y - 10) continue;
      const topY = Math.max(gy, f.pt.y) + towerH;
      const h = topY - gy;
      // Light bank faces the track
      const toRoad = f.pt.clone().sub(p.cand); toRoad.y = 0; toRoad.normalize();
      window.alignAlong(tmpQ, toRoad, false);
      tmpM.compose(new THREE.Vector3(p.cand.x, gy + h * 0.5, p.cand.z), tmpQ, new THREE.Vector3(1, h, 1));
      mastMats.push(tmpM.clone());
      tmpM.compose(new THREE.Vector3(p.cand.x, topY + 1.2, p.cand.z), tmpQ, one);
      frameMats.push(tmpM.clone());
      // 3 x 2 lamp heads tilted down toward the road
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5);
      const headQ = tmpQ.clone().multiply(tilt);
      const sideV = new THREE.Vector3(1, 0, 0).applyQuaternion(tmpQ);
      for (let r = 0; r < 2; r++) {
        for (let cIdx = -1; cIdx <= 1; cIdx++) {
          const hp = new THREE.Vector3(p.cand.x, topY + 0.6 + r * 1.2, p.cand.z)
            .addScaledVector(sideV, cIdx * 1.25)
            .addScaledVector(toRoad, 0.45);
          tmpM.compose(hp, headQ, one);
          headMats.push(tmpM.clone());
        }
      }
    }
    if (mastMats.length) {
      const mastGeo = new THREE.CylinderGeometry(0.28, 0.42, 1, 8);
      const masts = new THREE.InstancedMesh(mastGeo, track.materials.guardrail, mastMats.length);
      mastMats.forEach((m, i) => masts.setMatrixAt(i, m));
      masts.castShadow = !isMobile;
      track.group.add(masts);
      const frameGeo = new THREE.BoxGeometry(4.2, 2.8, 0.2);
      const frames = new THREE.InstancedMesh(frameGeo, track.materials.guardrail, frameMats.length);
      frameMats.forEach((m, i) => frames.setMatrixAt(i, m));
      track.group.add(frames);
      const headGeo = new THREE.BoxGeometry(1.0, 0.9, 0.35);
      const headMat = new THREE.MeshStandardMaterial({
        color: 0xdfe6ee,
        emissive: 0xfff4e0,
        emissiveIntensity: 0.03,
        roughness: 0.3,
        metalness: 0.4
      });
      headMat.userData.baseGlow = 5.0;
      controller.nightWindowMaterials.push(headMat);
      const heads = new THREE.InstancedMesh(headGeo, headMat, headMats.length);
      headMats.forEach((m, i) => heads.setMatrixAt(i, m));
      track.group.add(heads);
    }
  }
  controller.setTimeOfDay(track.timeOfDay || 'noon');
}

window.TrackAssets = TrackAssets;
window.TrackScenery = {
  hash2,
  valueNoise2D,
  fbm2D,
  ridgeNoise2D,
  mulberry32,
  TrackSceneryController,
  createRoadMaterial,
  computeRoadTelemetryProfile,
  createWornKerbMaterial,
  createShoulderMaterial,
  createBlendedTerrainMaterial,
  createConcreteMaterial,
  buildAlpineVegetationAndRocks,
  buildCanyonVegetationAndRocks,
  buildUpgradedBarriersFencesAndSigns,
  createRipplingBayWaterMaterial,
  buildNeoTokyoCityscape,
  buildNeoTokyoBillboards,
  buildDetailedSuspensionBridge,
  buildDistantHorizonScenery,
  buildRoadsideInfrastructure,
  getBillboardMaterial,
  mergeBoxIntoArrays,
  createSkyscraperFacadeMaterial,
  applyHorizonHazeShader,
  sampleRoadsideSpot
};
