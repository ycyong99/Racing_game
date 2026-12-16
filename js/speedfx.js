/**
 * Apex Racer - speed and tyre effects
 *  - pooled tyre smoke (one Points draw call, soft sprites that billow and fade)
 *  - skid marks laid by the rear tyres while they slide (one InstancedMesh ring buffer)
 *  - wind streaks rushing past the camera at high speed (one LineSegments draw call)
 * Everything is allocated once; nothing is created or disposed per frame.
 */

class SpeedEffects {
  constructor({ scene, quality = 'ultra' }) {
    this.scene = scene;
    this.quality = quality;
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpM = new THREE.Matrix4();
    this._tmpQ = new THREE.Quaternion();
    this._tmpS = new THREE.Vector3();
    this._yAxis = new THREE.Vector3(0, 1, 0);

    this.initSmoke();
    this.initSkids();
    this.initStreaks();
    this.setTimeOfDay('noon');
  }

  // ---------------------------------------------------------------- smoke
  initSmoke() {
    const N = this.smokeCount = 220;
    const geo = new THREE.BufferGeometry();
    this.smokePos = new Float32Array(N * 3);
    this.smokeSize = new Float32Array(N);
    this.smokeAlpha = new Float32Array(N);
    this.smokeRot = new Float32Array(N);
    this.smokeVel = new Float32Array(N * 3);
    this.smokeLife = new Float32Array(N);
    this.smokeMaxLife = new Float32Array(N);
    this.smokeGrow = new Float32Array(N);
    this.smokeNext = 0;
    geo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.smokeSize, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.smokeAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aRot', new THREE.BufferAttribute(this.smokeRot, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    // Soft, lumpy puff sprite
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const rnd = (s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; })(7);
    for (let k = 0; k < 14; k++) {
      const x = 64 + (rnd() - 0.5) * 44, y = 64 + (rnd() - 0.5) * 44, r = 22 + rnd() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.32)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex },
        tint: { value: new THREE.Color(0.85, 0.85, 0.86) },
        pxScale: { value: 600 }
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aRot;
        uniform float pxScale;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vAlpha = aAlpha;
          vRot = aRot;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.0 ? aSize * pxScale / max(0.5, -mv.z) : 0.0;
        }
      `,
      fragmentShader: `
        uniform sampler2D map;
        uniform vec3 tint;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float s = sin(vRot), c = cos(vRot);
          p = mat2(c, -s, s, c) * p + 0.5;
          vec4 t = texture2D(map, p);
          float a = t.a * vAlpha;
          if (a < 0.003) discard;
          gl_FragColor = vec4(tint, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false
    });
    this.smoke = new THREE.Points(geo, this.smokeMat);
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 5;
    this.scene.add(this.smoke);
  }

  emitPuff(pos, carVel, strength, wet) {
    const i = this.smokeNext;
    this.smokeNext = (i + 1) % this.smokeCount;
    this.smokePos[i * 3] = pos.x + (Math.random() - 0.5) * 0.3;
    this.smokePos[i * 3 + 1] = pos.y + 0.15;
    this.smokePos[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.3;
    // Puffs keep a little of the car's motion, then drift and rise
    this.smokeVel[i * 3] = carVel.x * 0.5 + (Math.random() - 0.5) * 1.6;
    this.smokeVel[i * 3 + 1] = 0.5 + Math.random() * 0.8;
    this.smokeVel[i * 3 + 2] = carVel.z * 0.5 + (Math.random() - 0.5) * 1.6;
    const life = (wet ? 0.7 : 1.5 + strength * 1.2) * (0.8 + Math.random() * 0.4);
    this.smokeLife[i] = life;
    this.smokeMaxLife[i] = life;
    this.smokeSize[i] = wet ? 0.8 : 1.3;
    this.smokeGrow[i] = wet ? 2.2 : 3.2 + strength * 2.5;
    this.smokeRot[i] = Math.random() * Math.PI * 2;
    this.smokeAlpha[i] = 0.001;
    this.smokeWet = wet;
  }

  updateSmoke(dt) {
    let any = false;
    for (let i = 0; i < this.smokeCount; i++) {
      if (this.smokeLife[i] <= 0) { this.smokeAlpha[i] = 0; continue; }
      any = true;
      this.smokeLife[i] -= dt;
      const t = 1 - Math.max(0, this.smokeLife[i]) / this.smokeMaxLife[i]; // 0 -> 1 over the life
      const drag = Math.pow(0.5, dt);
      this.smokeVel[i * 3] *= drag;
      this.smokeVel[i * 3 + 2] *= drag;
      this.smokePos[i * 3] += this.smokeVel[i * 3] * dt;
      this.smokePos[i * 3 + 1] += this.smokeVel[i * 3 + 1] * dt;
      this.smokePos[i * 3 + 2] += this.smokeVel[i * 3 + 2] * dt;
      this.smokeSize[i] += this.smokeGrow[i] * dt * (1 - t * 0.6);
      this.smokeRot[i] += dt * 0.4;
      // Quick fade in, long fade out
      const fade = Math.min(1, t * 8) * (1 - t) * (1 - t);
      this.smokeAlpha[i] = (this.smokeWet ? 0.45 : 0.95) * fade + 0.0001;
      if (this.smokeLife[i] <= 0) this.smokeAlpha[i] = 0;
    }
    if (any || this._smokeWasActive) {
      const g = this.smoke.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true;
      g.attributes.aRot.needsUpdate = true;
    }
    this._smokeWasActive = any;
  }

  // ---------------------------------------------------------------- skid marks
  initSkids() {
    const N = this.skidCount = (this.quality === 'mobile') ? 500 : 1400;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 8;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0.0, 'rgba(255,255,255,0)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.82, 'rgba(255,255,255,0.85)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 8);
    // Tread grooves
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    [16, 28, 36, 48].forEach(x => ctx.fillRect(x, 0, 2, 8));
    const alpha = new THREE.CanvasTexture(c);

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2); // lie flat, length along +Z
    const mat = new THREE.MeshBasicMaterial({
      color: 0x060606,
      alphaMap: alpha,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
    this.skids = new THREE.InstancedMesh(geo, mat, N);
    this.skids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skids.count = 0;
    this.skids.frustumCulled = false;
    this.skids.renderOrder = 1;
    this.scene.add(this.skids);
    this.skidNext = 0;
    this.skidLast = [null, null]; // last contact point per rear tyre
  }

  laySkid(wheel, point, width) {
    const last = this.skidLast[wheel];
    if (!last) { this.skidLast[wheel] = point.clone(); return; }
    const dx = point.x - last.x, dz = point.z - last.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) return;
    if (len > 4) { last.copy(point); return; } // respawned or teleported
    this._tmpA.set((point.x + last.x) * 0.5, (point.y + last.y) * 0.5, (point.z + last.z) * 0.5);
    this._tmpQ.setFromAxisAngle(this._yAxis, Math.atan2(dx, dz));
    this._tmpS.set(width, 1, len + 0.04);
    this._tmpM.compose(this._tmpA, this._tmpQ, this._tmpS);
    this.skids.setMatrixAt(this.skidNext, this._tmpM);
    this.skidNext = (this.skidNext + 1) % this.skidCount;
    this.skids.count = Math.max(this.skids.count, this.skidNext === 0 ? this.skidCount : this.skidNext);
    this.skids.instanceMatrix.needsUpdate = true;
    last.copy(point);
  }

  // ---------------------------------------------------------------- wind streaks
  initStreaks() {
    const N = this.streakCount = 110;
    this.streakData = new Float32Array(N * 3); // x, y, z in camera space
    const pos = new Float32Array(N * 6);
    const col = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      this.respawnStreak(i, true);
      // Bright head, faded tail
      col[i * 6] = col[i * 6 + 1] = col[i * 6 + 2] = 1.0;
      col[i * 6 + 3] = col[i * 6 + 4] = col[i * 6 + 5] = 0.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.streakMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    this.streaks = new THREE.LineSegments(geo, this.streakMat);
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 10;
    this.streaks.visible = false;
    this.scene.add(this.streaks);
  }

  respawnStreak(i, anywhere) {
    // A ring around the view axis, kept away from the car and the road straight ahead
    const a = Math.random() * Math.PI * 2;
    const r = 3.2 + Math.random() * 7.5;
    let x = Math.cos(a) * r * 1.5;
    let y = Math.sin(a) * r;
    if (y < -1.2) y = -1.2 - Math.random() * 0.6; // hug the road surface at the bottom
    this.streakData[i * 3] = x;
    this.streakData[i * 3 + 1] = y;
    this.streakData[i * 3 + 2] = anywhere ? -4 - Math.random() * 70 : -55 - Math.random() * 25;
  }

  updateStreaks(dt, camera, speedKmh, nos, enabled) {
    const kmh = Math.abs(speedKmh);
    const target = (enabled && kmh > 120) ? Math.min(1, Math.pow((kmh - 120) / 200, 1.15)) * this.streakStrength + (nos ? 0.12 : 0) : 0;
    this.streakMat.opacity += (target - this.streakMat.opacity) * Math.min(1, dt * 4);
    this.streaks.visible = this.streakMat.opacity > 0.005;
    if (!this.streaks.visible) return;

    this.streaks.position.copy(camera.position);
    this.streaks.quaternion.copy(camera.quaternion);
    const speed = kmh / 3.6;
    const advance = speed * dt * 1.25;
    const tail = 1.5 + speed * 0.085 * (nos ? 1.5 : 1);
    const pos = this.streaks.geometry.attributes.position.array;
    for (let i = 0; i < this.streakCount; i++) {
      let z = this.streakData[i * 3 + 2] + advance;
      if (z > -2.5) { this.respawnStreak(i, false); z = this.streakData[i * 3 + 2]; }
      this.streakData[i * 3 + 2] = z;
      const x = this.streakData[i * 3], y = this.streakData[i * 3 + 1];
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x; pos[i * 6 + 4] = y; pos[i * 6 + 5] = z - tail;
    }
    this.streaks.geometry.attributes.position.needsUpdate = true;
  }

  // ---------------------------------------------------------------- per frame
  update(dt, { physics, track, camera, cameraMode, isWet, pxScale }) {
    const p = physics;
    if (pxScale) this.smokeMat.uniforms.pxScale.value = pxScale;

    const kmh = Math.abs(p.speedKmh);
    const slip = p.wheelSlip || 0;
    const sliding = slip > 0.32 && kmh > 18;

    // Rear tyre contact points
    for (let w = 0; w < 2; w++) {
      const side = w === 0 ? -1 : 1;
      const pt = this._tmpB.copy(p.position)
        .addScaledVector(p.right, side * 0.78)
        .addScaledVector(p.forward, -1.32);
      let groundY = p.position.y - 0.38;
      if (track && sliding) {
        const info = track.getTrackInfoAt(pt);
        if (info) groundY = info.elevation;
      }
      pt.y = groundY + 0.03;

      if (sliding) {
        if (!isWet) this.laySkid(w, pt, 0.24);
        // Smoke rate scales with slip and speed (puffs per second per tyre)
        this._smokeAcc = (this._smokeAcc || 0);
        const rate = (isWet ? 14 : 18 + slip * 26) * Math.min(1, kmh / 90);
        if (Math.random() < rate * dt) this.emitPuff(pt, p.velocity, slip, isWet);
      } else {
        this.skidLast[w] = null;
      }
    }

    this.updateSmoke(dt);
    this.updateStreaks(dt, camera, p.speedKmh, p.isNosActive, cameraMode !== 4);
  }

  // Smoke colour and streak brightness follow the light
  setTimeOfDay(time) {
    const tint = this.smokeMat.uniforms.tint.value;
    if (time === 'night' || time === 'cyber') { tint.setRGB(0.22, 0.23, 0.26); this.streakStrength = 0.42; }
    else if (time === 'rain') { tint.setRGB(0.55, 0.58, 0.62); this.streakStrength = 0.3; }
    else if (time === 'dusk' || time === 'sunset') { tint.setRGB(0.75, 0.68, 0.62); this.streakStrength = 0.26; }
    else { tint.setRGB(0.9, 0.9, 0.9); this.streakStrength = 0.2; }
  }

  reset() {
    this.skids.count = 0;
    this.skidNext = 0;
    this.skidLast = [null, null];
    this.smokeLife.fill(0);
    this.smokeAlpha.fill(0);
    this._smokeWasActive = true;
  }
}

window.SpeedEffects = SpeedEffects;
