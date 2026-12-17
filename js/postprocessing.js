/**
 * Antigravity Apex - Cinematic Post-Processing Pipeline
 * Linear HDR render with MSAA -> Unreal Bloom -> radial speed blur -> OutputPass (tone mapping + sRGB).
 * When disabled (Medium / Mobile quality) the renderer draws straight to the screen and applies
 * tone mapping itself.
 */

class PostProcessingManager {
  constructor(options = {}) {
    this.renderer = options.renderer;
    this.scene = options.scene;
    this.camera = options.camera;

    this.composer = null;
    this.bloomPass = null;
    this.speedBlurPass = null;
    this.isEnabled = true;
    this.isSupported = false;

    this.init();
  }

  init() {
    // Check if Three.js postprocessing classes are loaded
    if (typeof THREE.EffectComposer === 'undefined' || typeof THREE.RenderPass === 'undefined') {
      console.warn("Postprocessing libraries not loaded; using direct WebGL renderer.");
      this.isSupported = false;
      return;
    }

    try {
      const width = window.innerWidth;
      const height = window.innerHeight;

      // 1. Create Effect Composer: half-float HDR buffers with 4x MSAA. The renderer's own
      //    antialias flag does not apply to the composer's off-screen buffers.
      const pr = this.renderer.getPixelRatio();
      const target = new THREE.WebGLRenderTarget(width * pr, height * pr, {
        type: THREE.HalfFloatType,
        samples: 4
      });
      this.composer = new THREE.EffectComposer(this.renderer, target);

      // 2. Base Render Pass
      const renderPass = new THREE.RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      // 3. Unreal Bloom Pass (HDR emissive glow)
      if (typeof THREE.UnrealBloomPass !== 'undefined') {
        this.bloomPass = new THREE.UnrealBloomPass(
          new THREE.Vector2(width, height),
          0.35, // strength (crisp, non-blinding)
          0.30, // radius
          1.25  // threshold (only emissive elements > 1.25 glow; road & scenery never bloom)
        );
        this.composer.addPass(this.bloomPass);
      }

      // 4. Custom Radial Speed Blur Shader Pass
      this.initSpeedBlurPass();

      // 5. Output: tone mapping + sRGB conversion (the scene is rendered in linear HDR)
      this.composer.addPass(new THREE.OutputPass());

      this.isSupported = true;
    } catch (e) {
      console.warn("Error initializing postprocessing:", e);
      this.isSupported = false;
    }
  }

  initSpeedBlurPass() {
    if (typeof THREE.ShaderPass === 'undefined') return;

    const SpeedBlurShader = {
      uniforms: {
        tDiffuse: { value: null },
        strength: { value: 0.0 },
        center: { value: new THREE.Vector2(0.5, 0.56) },
        aspect: { value: window.innerWidth / Math.max(1, window.innerHeight) }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float strength;
        uniform vec2 center;
        uniform float aspect;
        varying vec2 vUv;

        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          if (strength < 0.001) {
            gl_FragColor = base;
            return;
          }

          // Streak toward the vanishing point; the centre of the screen (the car and the road
          // ahead) stays sharp and the blur grows toward the edges, like a fast camera shutter
          vec2 dir = vUv - center;
          float r = length(vec2(dir.x * aspect, dir.y));
          float mask = smoothstep(0.16, 0.78, r);
          float amount = strength * mask;
          if (amount < 0.0005) {
            gl_FragColor = base;
            return;
          }

          vec4 color = base;
          float total = 1.0;
          for (int i = 1; i < 12; i++) {
            float t = float(i) / 11.0;
            float w = 1.0 - t * 0.55;
            color += texture2D(tDiffuse, center + dir * (1.0 - amount * t)) * w;
            total += w;
          }
          color /= total;
          // Slight darkening at the frame edges sells the speed without hiding the road
          color.rgb *= 1.0 - mask * strength * 1.6;
          gl_FragColor = color;
        }
      `
    };

    this.speedBlurPass = new THREE.ShaderPass(SpeedBlurShader);
    this.composer.addPass(this.speedBlurPass);
  }

  setSize(width, height) {
    if (this.speedBlurPass) {
      this.speedBlurPass.uniforms.aspect.value = width / Math.max(1, height);
    }
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
  }

  setPixelRatio(ratio) {
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
    }
  }

  update(speedKmh, isNosActive, inCar = false) {
    if (!this.speedBlurPass) return;

    // Edge blur builds from ~110 km/h, so the speed is felt well before top speed; NOS surges it.
    // In-car views get less, since the dashboard already fills the edges.
    const kmh = Math.abs(speedKmh);
    let target = 0.0;
    if (kmh > 110) {
      target = Math.min(0.085, Math.pow((kmh - 110) / 210, 1.3) * 0.085);
    }
    if (isNosActive) target += 0.05;
    if (inCar) target *= 0.55;
    this.blurLevel = (this.blurLevel || 0) + (target - (this.blurLevel || 0)) * 0.08;

    this.speedBlurPass.uniforms.strength.value = this.blurLevel;
  }

  // Where the scene itself is drawn: the composer's HDR buffer, or the screen (null). Shaders are
  // built differently for each (tone mapping, colour space), so warm-up must compile for the right one.
  sceneTarget() {
    return (this.isSupported && this.isEnabled && this.composer) ? this.composer.readBuffer : null;
  }

  render() {
    if (this.isSupported && this.isEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  setBloomEnabled(enabled) {
    if (this.bloomPass) {
      this.bloomPass.enabled = enabled;
    }
  }

  // Bloom thresholds are in linear HDR units: sunlit white paint reaches ~3 at noon, so the
  // threshold sits above that by day and only lamps, lenses and neon (emissive) glow
  setTimeOfDay(time) {
    if (!this.bloomPass) return;
    if (time === 'noon' || time === 'daylight') {
      this.bloomPass.threshold = 3.2;
      this.bloomPass.strength = 0.35;
      this.bloomPass.radius = 0.3;
    } else if (time === 'dusk' || time === 'sunset') {
      this.bloomPass.threshold = 2.4;
      this.bloomPass.strength = 0.45;
      this.bloomPass.radius = 0.35;
    } else if (time === 'night' || time === 'rain' || time === 'cyber') {
      this.bloomPass.threshold = 1.0;
      this.bloomPass.strength = 0.45;
      this.bloomPass.radius = 0.3;
    }
  }

  togglePostProcessing() {
    this.isEnabled = !this.isEnabled;
    return this.isEnabled;
  }
}

window.PostProcessingManager = PostProcessingManager;
