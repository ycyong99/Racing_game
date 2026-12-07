/**
 * Antigravity Apex - Dynamic Environment & Weather System
 * HDR sky lighting, atmospheric fog, rain simulation, wet road puddles, and particle FX.
 *
 * Each time-of-day preset uses a real HDR sky (Poly Haven, CC0) as both the visible background
 * and the image-based light: it lights every surface and is what car paint, glass and wet roads
 * reflect. The sun light (for shadows) is aimed and coloured from the brightest point of the same
 * image, and the fog takes the image's horizon colour, so sky, light and haze agree.
 */

// sky: HDR file in assets/hdri (loaded at 2k on desktop, 1k on phones); null keeps the procedural sky
// env / bg: brightness of the sky's lighting / of the visible sky; sun: shadow-casting light (lux-like units)
const SKY_PRESETS = {
  noon:  { sky: 'kloofendal_48d_partly_cloudy_puresky', env: 1.0, bg: 1.0, sun: 3.2, exposure: 0.85 },
  dusk:  { sky: 'belfast_sunset_puresky', env: 1.1, bg: 1.0, sun: 2.6, exposure: 1.0 },
  // This night HDR is stored at a bright (moonlit) exposure, so it is dimmed hard
  night: { sky: 'kloppenheim_02_puresky', env: 0.25, bg: 0.1, sun: 0.3, exposure: 1.0 },
  rain:  { sky: 'overcast_soil_puresky', env: 0.32, bg: 0.22, sun: 0.25, exposure: 1.1 },
  cyber: { sky: null, envSky: 'kloppenheim_02_puresky', env: 0.35, sun: 1.6, exposure: 1.0 }
};

// Brightest value kept in a loaded sky (linear units); see capSkyBrightness
const SKY_PEAK_CAP = 24;

class EnvironmentSystem {
  constructor(options = {}) {
    this.scene = options.scene;
    this.renderer = options.renderer;
    this.track = options.track;

    this.currentPreset = 'sunset'; // 'sunset' | 'rain' | 'daylight' | 'cyber'

    // Scene lights
    this.sunLight = null;
    this.ambientLight = null;
    this.hemisphereLight = null;

    // Sky Dome
    this.skyMesh = null;

    // Dynamic Weather Particle Systems
    this.rainParticles = null;
    this.rainCount = 2800;
    this.isRaining = false;

    // Tire Smoke & Sparks Particles
    this.smokeParticles = [];
    this.sparkParticles = [];
    this.skidmarks = [];

    // HDR skies: desktop loads 2k, phones 1k (changed later by the graphics quality setting)
    const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.skyResolution = isTouch ? '1k' : '2k';
    this.skyCache = new Map();   // "file_res" -> loaded sky (kept for the last couple used)
    this.skyRequest = 0;         // ignores slow loads that a newer preset change superseded
    this.pmrem = this.renderer ? new THREE.PMREMGenerator(this.renderer) : null;

    this.initSky();
    this.initLighting();
    this.initWeatherParticles();
    this.applyPreset('sunset', { loadSky: false }); // the game applies the saved preset right after
  }

  setSkyResolution(res) {
    if (res === this.skyResolution) return;
    this.skyResolution = res;
    this.loadSky(this.currentPreset);
  }

  // Sharper shadows on faster tiers; the map is rebuilt at the new size on the next frame
  setShadowMapSize(size) {
    const shadow = this.sunLight.shadow;
    if (shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
  }

  // Load (or reuse) the preset's HDR sky and apply it once ready
  loadSky(presetName) {
    const cfg = SKY_PRESETS[presetName === 'daylight' ? 'noon' : presetName === 'sunset' ? 'dusk' : presetName];
    const file = cfg && (cfg.sky || cfg.envSky);
    const request = ++this.skyRequest;
    if (!file || !this.pmrem || !THREE.HDRLoader) return;

    const key = `${file}_${this.skyResolution}`;
    const cached = this.skyCache.get(key);
    if (cached) {
      this.applySky(cached, cfg);
      return;
    }

    new THREE.HDRLoader().load(`assets/hdri/${key}.hdr`, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const analysis = EnvironmentSystem.analyseSky(tex);  // find the sun before capping it
      EnvironmentSystem.capSkyBrightness(tex, SKY_PEAK_CAP);
      const sky = {
        background: tex,
        environment: this.pmrem.fromEquirectangular(tex).texture,
        ...analysis
      };
      this.skyCache.set(key, sky);
      // Keep GPU memory in check: the current sky plus one previous
      while (this.skyCache.size > 2) {
        const [oldKey, old] = this.skyCache.entries().next().value;
        if (old === sky) break;
        old.background.dispose();
        old.environment.dispose();
        this.skyCache.delete(oldKey);
      }
      if (request === this.skyRequest) this.applySky(sky, cfg);
    }, undefined, (err) => console.warn('Sky failed to load, keeping the procedural sky:', err));
  }

  applySky(sky, cfg) {
    const showSky = !!cfg.sky;
    this.scene.environment = sky.environment;
    this.scene.environmentIntensity = cfg.env;
    if (showSky) {
      this.scene.background = sky.background;
      this.scene.backgroundIntensity = cfg.bg;
      this.skyMesh.visible = false;
      // Haze into the sky's own horizon colour
      this.scene.fog.color.setRGB(sky.horizon.r * cfg.bg, sky.horizon.g * cfg.bg, sky.horizon.b * cfg.bg);
    }
    // Sun/moon from the image: shadows fall away from where the sky is brightest
    if (sky.sunDirection && cfg.sky) {
      this.sunDirectionOffset.copy(sky.sunDirection).multiplyScalar(320);
      this.sunLight.color.copy(sky.sunColor);
    }
    // The sky now provides all fill light
    this.ambientLight.intensity = 0;
    if (this.hemisphereLight) this.hemisphereLight.intensity = 0;
  }

  // Sun and moon discs in HDR skies are thousands of times brighter than the sky around them;
  // left as-is they flood the screen through bloom and add a second hard sun to the reflections.
  // The directional light already carries the sun's light, so cap the disc.
  static capSkyBrightness(tex, cap) {
    const data = tex.image.data;
    if (data instanceof Uint16Array) {
      const capHalf = THREE.DataUtils.toHalfFloat(cap);
      for (let i = 0; i < data.length; i++) {
        if ((i & 3) !== 3 && THREE.DataUtils.fromHalfFloat(data[i]) > cap) data[i] = capHalf;
      }
    } else {
      for (let i = 0; i < data.length; i++) {
        if ((i & 3) !== 3 && data[i] > cap) data[i] = cap;
      }
    }
    tex.needsUpdate = true;
  }

  // Find the sun (brightest point above the horizon), its colour, and the average horizon colour
  // of an equirectangular HDR. Data rows run top (zenith) to bottom; three samples it with flipY.
  static analyseSky(tex) {
    const { data, width: W, height: H } = tex.image;
    const half = data instanceof Uint16Array;
    const val = (i) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
    const lum = (i) => 0.2126 * val(i) + 0.7152 * val(i + 1) + 0.0722 * val(i + 2);

    let best = -1, bestRow = 0, bestCol = 0, total = 0, count = 0;
    for (let r = 0; r < H / 2; r += 2) {
      for (let c = 0; c < W; c += 2) {
        const l = lum((r * W + c) * 4);
        total += l; count++;
        if (l > best) { best = l; bestRow = r; bestCol = c; }
      }
    }

    // Horizon colour: average of a thin band just above the horizon
    const horizon = new THREE.Color(0, 0, 0);
    let n = 0;
    for (let r = Math.floor(H * 0.44); r < Math.floor(H * 0.5); r++) {
      for (let c = 0; c < W; c += 4) {
        const i = (r * W + c) * 4;
        horizon.r += val(i); horizon.g += val(i + 1); horizon.b += val(i + 2); n++;
      }
    }
    horizon.multiplyScalar(1 / n);

    // Direction from the equirect pixel (inverse of three's equirectUv)
    const u = (bestCol + 0.5) / W;
    const v = 1 - (bestRow + 0.5) / H;
    const lat = (v - 0.5) * Math.PI;
    const lon = (u - 0.5) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
    // Keep the light high enough to light the road even when the sun sits on the horizon
    if (dir.y < 0.12) { dir.y = 0.12; dir.normalize(); }

    const i = (bestRow * W + bestCol) * 4;
    const sunColor = new THREE.Color(val(i), val(i + 1), val(i + 2));
    const maxC = Math.max(sunColor.r, sunColor.g, sunColor.b) || 1;
    sunColor.multiplyScalar(1 / maxC);

    // Only trust the direction if there is a clear hot spot (not an evenly overcast sky)
    const average = total / count;
    return { sunDirection: best > average * 6 ? dir : null, sunColor, horizon };
  }

  initSky() {
    // Large hemisphere sky dome with procedural vertex color gradient
    const skyGeo = new THREE.SphereGeometry(900, 32, 24);

    // Custom shader material for smooth atmospheric horizon gradient
    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(0x2176d2) },
        bottomColor: { value: new THREE.Color(0xa6d8ff) },
        offset: { value: 15.0 },
        exponent: { value: 0.55 }
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform float offset;
        uniform float exponent;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
          gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthWrite: false
    });

    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyMesh.renderOrder = -1000;
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);
  }

  initLighting() {
    // Sun Direction Offset relative to moving camera
    this.sunDirectionOffset = new THREE.Vector3(120, 220, 90);

    // 1. Directional Sun Light with Shadows
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2.4);
    this.sunLight.position.set(120, 220, 90);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 650;
    const d = 140;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0001;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.radius = 2.5; // soft penumbra (PCF)

    this.scene.add(this.sunLight.target);
    this.scene.add(this.sunLight);

    // 2. Ambient & Hemisphere Light
    this.ambientLight = new THREE.AmbientLight(0xc4dcfa, 0.95);
    this.scene.add(this.ambientLight);

    this.hemisphereLight = new THREE.HemisphereLight(0xe8f4ff, 0x556e55, 0.85);
    this.scene.add(this.hemisphereLight);

    // 3. Atmospheric Depth Fog
    this.scene.fog = new THREE.FogExp2(0x94ccf6, 0.00045);
  }

  initWeatherParticles() {
    // Instanced Rain Particle System (attached around camera)
    const rainGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(this.rainCount * 3);
    const velocities = new Float32Array(this.rainCount * 3);

    for (let i = 0; i < this.rainCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 80;
      positions[i * 3 + 1] = Math.random() * 40;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 80;

      velocities[i * 3] = -0.4;
      velocities[i * 3 + 1] = -1.6 - Math.random() * 0.8;
      velocities[i * 3 + 2] = 0;
    }

    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainVelocities = velocities;

    const rainMat = new THREE.PointsMaterial({
      color: 0xaaccff,
      size: 0.18,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending
    });

    this.rainParticles = new THREE.Points(rainGeo, rainMat);
    this.rainParticles.visible = false;
    this.scene.add(this.rainParticles);
  }

  applyPreset(presetName, { loadSky = true } = {}) {
    this.currentPreset = presetName;
    const lensOverlay = document.getElementById('rain-lens-overlay');
    // Procedural sky and fill lights below are the look until the HDR sky has loaded
    // (or if it can't); the HDR sky then replaces background, fill light, fog colour and sun direction.
    this.skyMesh.visible = true;

    if (presetName === 'noon' || presetName === 'daylight') {
      // 1. NOON (Midday Clear Sun & Maximum Visibility)
      this.scene.background = new THREE.Color(0x64b5f6);
      this.skyMaterial.uniforms.topColor.value.setHex(0x1e88e5); // Radiant azure blue sky
      this.skyMaterial.uniforms.bottomColor.value.setHex(0xb5e0ff); // Luminous white-blue horizon
      this.skyMaterial.uniforms.offset.value = 15.0;
      this.skyMaterial.uniforms.exponent.value = 0.55;

      this.sunDirectionOffset.set(120, 220, 90);
      this.sunLight.color.setHex(0xffffff);
      this.sunLight.intensity = 2.4;

      this.ambientLight.color.setHex(0xc4dcfa);
      this.ambientLight.intensity = 0.95;
      if (this.hemisphereLight) {
        this.hemisphereLight.color.setHex(0xe8f4ff);
        this.hemisphereLight.groundColor.setHex(0x556e55);
        this.hemisphereLight.intensity = 0.85;
      }
      this.scene.fog.color.setHex(0x94ccf6);
      this.scene.fog.density = 0.00045;

      this.isRaining = false;
      this.rainParticles.visible = false;
      if (lensOverlay) lensOverlay.classList.remove('active');
      this.setRoadWetness(false);

      if (this.renderer) this.renderer.toneMappingExposure = 0.98;
      if (this.track && this.track.setStreetlightsActive) {
        this.track.setStreetlightsActive(false);
      }

    } else if (presetName === 'dusk' || presetName === 'sunset') {
      // 2. DUSK (Golden Hour Sunset & Cinematic Amber Haze)
      this.scene.background = new THREE.Color(0xb85220);
      this.skyMaterial.uniforms.topColor.value.setHex(0x180f33);
      this.skyMaterial.uniforms.bottomColor.value.setHex(0xff5511);
      this.skyMaterial.uniforms.offset.value = 25.0;
      this.skyMaterial.uniforms.exponent.value = 0.65;

      this.sunDirectionOffset.set(300, 55, 180);
      this.sunLight.color.setHex(0xff8833);
      this.sunLight.intensity = 2.2;

      this.ambientLight.color.setHex(0x663344);
      this.ambientLight.intensity = 0.85;
      if (this.hemisphereLight) {
        this.hemisphereLight.color.setHex(0xff8855);
        this.hemisphereLight.groundColor.setHex(0x281525);
        this.hemisphereLight.intensity = 0.75;
      }
      this.scene.fog.color.setHex(0xd06020);
      this.scene.fog.density = 0.0016;

      this.isRaining = false;
      this.rainParticles.visible = false;
      if (lensOverlay) lensOverlay.classList.remove('active');
      this.setRoadWetness(false);

      if (this.renderer) this.renderer.toneMappingExposure = 1.0;
      if (this.track && this.track.setStreetlightsActive) {
        this.track.setStreetlightsActive(true, 1.2);
      }

    } else if (presetName === 'night') {
      // 3. NIGHT (Midnight Moonlit Sky, Glowing Projector Headlights & Streetlamps)
      this.scene.background = new THREE.Color(0x03060e);
      this.skyMaterial.uniforms.topColor.value.setHex(0x010307);
      this.skyMaterial.uniforms.bottomColor.value.setHex(0x070e1c);
      this.skyMaterial.uniforms.offset.value = 35.0;
      this.skyMaterial.uniforms.exponent.value = 0.8;

      this.sunDirectionOffset.set(100, 200, 80);
      this.sunLight.color.setHex(0x5577aa);
      this.sunLight.intensity = 0.45;

      this.ambientLight.color.setHex(0x0f1522);
      this.ambientLight.intensity = 0.35;
      if (this.hemisphereLight) {
        this.hemisphereLight.color.setHex(0x182844);
        this.hemisphereLight.groundColor.setHex(0x080c14);
        this.hemisphereLight.intensity = 0.35;
      }
      this.scene.fog.color.setHex(0x040812);
      this.scene.fog.density = 0.0022;

      this.isRaining = false;
      this.rainParticles.visible = false;
      if (lensOverlay) lensOverlay.classList.remove('active');
      this.setRoadWetness(false);

      if (this.renderer) this.renderer.toneMappingExposure = 1.1;
      if (this.track && this.track.setStreetlightsActive) {
        this.track.setStreetlightsActive(true, 2.8);
      }

    } else if (presetName === 'rain') {
      // Bonus: Wet Rainy Night
      this.scene.background = new THREE.Color(0x04060d);
      this.skyMaterial.uniforms.topColor.value.setHex(0x04060d);
      this.skyMaterial.uniforms.bottomColor.value.setHex(0x0e1828);
      this.skyMaterial.uniforms.offset.value = 35.0;
      this.skyMaterial.uniforms.exponent.value = 0.8;
      this.sunDirectionOffset.set(100, 160, 100);
      this.sunLight.color.setHex(0x334466);
      this.sunLight.intensity = 0.6;
      this.ambientLight.color.setHex(0x142033);
      this.ambientLight.intensity = 0.6;
      if (this.hemisphereLight) {
        this.hemisphereLight.color.setHex(0x1c2c44);
        this.hemisphereLight.groundColor.setHex(0x080c14);
        this.hemisphereLight.intensity = 0.35;
      }
      if (this.renderer) this.renderer.toneMappingExposure = 1.1;
      this.scene.fog.color.setHex(0x090f1a);
      this.scene.fog.density = 0.0035;

      this.isRaining = true;
      this.rainParticles.visible = true;
      if (lensOverlay) lensOverlay.classList.add('active');
      this.setRoadWetness(true);

      if (this.track && this.track.setStreetlightsActive) {
        this.track.setStreetlightsActive(true, 2.8);
      }

    } else if (presetName === 'cyber') {
      // Bonus: Cyber Twilight
      this.scene.background = new THREE.Color(0x120320);
      this.skyMaterial.uniforms.topColor.value.setHex(0x28053f);
      this.skyMaterial.uniforms.bottomColor.value.setHex(0x05f0ff);
      this.skyMaterial.uniforms.offset.value = 25.0;
      this.skyMaterial.uniforms.exponent.value = 0.65;
      this.sunDirectionOffset.set(150, 140, 100);
      this.sunLight.color.setHex(0xff0088);
      this.sunLight.intensity = 2.2;
      this.ambientLight.color.setHex(0x330066);
      this.ambientLight.intensity = 0.9;
      if (this.hemisphereLight) {
        this.hemisphereLight.color.setHex(0xaa44ff);
        this.hemisphereLight.groundColor.setHex(0x1a0630);
        this.hemisphereLight.intensity = 0.6;
      }
      if (this.renderer) this.renderer.toneMappingExposure = 1.0;
      this.scene.fog.color.setHex(0x20053a);
      this.scene.fog.density = 0.002;

      this.isRaining = false;
      this.rainParticles.visible = false;
      if (lensOverlay) lensOverlay.classList.remove('active');
      this.setRoadWetness(false);

      if (this.track && this.track.setStreetlightsActive) {
        this.track.setStreetlightsActive(true, 2.0);
      }
    }

    // Physically based light levels for the HDR-lit scene
    const cfg = SKY_PRESETS[presetName === 'daylight' ? 'noon' : presetName === 'sunset' ? 'dusk' : presetName];
    if (cfg) {
      this.sunLight.intensity = cfg.sun;
      if (this.renderer) this.renderer.toneMappingExposure = cfg.exposure;
    }
    if (loadSky) this.loadSky(presetName);
  }

  setRoadWetness(isWet) {
    if (!this.track) return;
    if (this.track.setWetness) {
      this.track.setWetness(isWet);
    }
    if (!this.track.materials || !this.track.materials.road) return;
    const roadMat = this.track.materials.road;
    if (!roadMat.userData || !roadMat.userData.roadUniforms) {
      if (isWet) {
        roadMat.roughness = 0.28;
        roadMat.metalness = 0.04;
      } else {
        roadMat.roughness = 0.92;
        roadMat.metalness = 0.0;
      }
      roadMat.needsUpdate = true;
    }
  }

  emitSparks(pos, velocity) {
    const sparkCount = 8;
    const sparkGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(sparkCount * 3);
    const velList = [];

    for (let i = 0; i < sparkCount; i++) {
      positions[i * 3] = pos.x + (Math.random() - 0.5) * 0.4;
      positions[i * 3 + 1] = pos.y + 0.2 + Math.random() * 0.3;
      positions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.4;

      velList.push(new THREE.Vector3(
        (Math.random() - 0.5) * 6 - velocity.x * 0.2,
        Math.random() * 4 + 2,
        (Math.random() - 0.5) * 6 - velocity.z * 0.2
      ));
    }

    sparkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0xffcc33,
      size: 0.15,
      blending: THREE.AdditiveBlending
    });

    const sparkMesh = new THREE.Points(sparkGeo, sparkMat);
    this.scene.add(sparkMesh);

    this.sparkParticles.push({
      mesh: sparkMesh,
      velocities: velList,
      life: 0.4
    });
  }

  emitTireSmoke(pos, isDrifting, isWet) {
    if (!isDrifting) return;

    const smokeGeo = new THREE.SphereGeometry(isWet ? 0.2 : 0.35, 6, 6);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: isWet ? 0xaaccff : 0xd8d8d8,
      transparent: true,
      opacity: isWet ? 0.3 : 0.45,
      depthWrite: false
    });

    const smoke = new THREE.Mesh(smokeGeo, smokeMat);
    smoke.position.copy(pos);
    smoke.position.y += 0.2;
    this.scene.add(smoke);

    this.smokeParticles.push({
      mesh: smoke,
      life: 0.65,
      maxLife: 0.65,
      growSpeed: isWet ? 2.5 : 3.8
    });
  }

  update(dt, cameraPos, playerCarPos) {
    // 1. Follow camera with Sun & Sky so lighting is always centered and consistent
    if (cameraPos) {
      if (this.skyMesh) {
        this.skyMesh.position.copy(cameraPos);
      }
      if (this.sunLight) {
        this.sunLight.target.position.copy(cameraPos);
        if (this.sunDirectionOffset) {
          this.sunLight.position.copy(cameraPos).add(this.sunDirectionOffset);
        }
      }
    }

    // 2. Animate Rain Particles around camera
    if (this.isRaining && this.rainParticles && cameraPos) {
      this.rainParticles.position.copy(cameraPos);
      const posAttr = this.rainParticles.geometry.attributes.position;
      const pos = posAttr.array;
      const vels = this.rainVelocities;

      for (let i = 0; i < this.rainCount; i++) {
        pos[i * 3 + 1] += vels[i * 3 + 1] * dt * 60; // velocities are per 60 Hz frame
        if (pos[i * 3 + 1] < -5) {
          pos[i * 3 + 1] = 35 + Math.random() * 5;
          pos[i * 3] = (Math.random() - 0.5) * 80;
          pos[i * 3 + 2] = (Math.random() - 0.5) * 80;
        }
      }
      posAttr.needsUpdate = true;
    }

    // 3. Update Tire Smoke Particles
    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const sp = this.smokeParticles[i];
      sp.life -= dt;
      sp.mesh.position.y += dt * 1.2;
      const scale = 1.0 + (1.0 - sp.life / sp.maxLife) * sp.growSpeed;
      sp.mesh.scale.set(scale, scale, scale);
      sp.mesh.material.opacity = (sp.life / sp.maxLife) * 0.45;

      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        sp.mesh.material.dispose();
        this.smokeParticles.splice(i, 1);
      }
    }

    // 4. Update Sparks Particles
    for (let i = this.sparkParticles.length - 1; i >= 0; i--) {
      const sk = this.sparkParticles[i];
      sk.life -= dt;
      const posAttr = sk.mesh.geometry.attributes.position;
      const arr = posAttr.array;

      for (let j = 0; j < sk.velocities.length; j++) {
        const vel = sk.velocities[j];
        vel.y -= 9.8 * dt; // gravity
        arr[j * 3] += vel.x * dt;
        arr[j * 3 + 1] += vel.y * dt;
        arr[j * 3 + 2] += vel.z * dt;
      }
      posAttr.needsUpdate = true;

      if (sk.life <= 0) {
        this.scene.remove(sk.mesh);
        sk.mesh.geometry.dispose();
        sk.mesh.material.dispose();
        this.sparkParticles.splice(i, 1);
      }
    }
  }
}

window.EnvironmentSystem = EnvironmentSystem;
