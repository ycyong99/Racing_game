/**
 * Antigravity Apex - AI Rival Racers
 * Autonomous opponent hypercars with dynamic pathfinding, pack overtaking, and collision avoidance.
 */

// Full Roster of 9 Unique Rival Hypercars
const RIVAL_ROSTER = [
  { name: "Apex Phantom", color: 0xffaa00, aggression: 1.05 },
  { name: "Veloce Cyber", color: 0x00f0ff, aggression: 1.03 },
  { name: "Crimson Fury", color: 0xff003c, aggression: 1.04 },
  { name: "Cobalt Beast", color: 0x2563eb, aggression: 1.01 },
  { name: "Viper Green",  color: 0x39ff14, aggression: 0.99 },
  { name: "Shadow GT",    color: 0x22252c, aggression: 0.98 },
  { name: "Hyper Violet", color: 0xa855f7, aggression: 0.96 },
  { name: "Solar Flare",  color: 0xff5500, aggression: 0.95 },
  { name: "Silver Arrow", color: 0xe2e8f0, aggression: 0.94 }
];

// Rival skill: 0 = Rookie ... 1 = Legend. Saved with the other settings.
const AI_SKILL_KEY = 'antigravity_ai_skill';
const AI_SKILL_DEFAULT = 50;

// Skill tiers shown in Settings (percent thresholds)
const AI_SKILL_TIERS = [
  { min: 0,  name: 'Rookie',  desc: 'Slow and forgiving. Brakes early, makes mistakes and waits for you.' },
  { min: 20, name: 'Amateur', desc: 'Steady club racers. Some mistakes, a little catch-up when you get away.' },
  { min: 40, name: 'Pro',     desc: 'Brake late, carry real corner speed and chase you down after you pass.' },
  { min: 60, name: 'Expert',  desc: 'Fast, rarely wrong. They defend the inside and fight back hard.' },
  { min: 80, name: 'Legend',  desc: 'Near-perfect lines and late braking. Relentless catch-up: every lap is a fight.' }
];
function aiSkillTier(pct) {
  let t = AI_SKILL_TIERS[0];
  AI_SKILL_TIERS.forEach(x => { if (pct >= x.min) t = x; });
  return t;
}

// Curvature of the circuit as 1/R (per metre), sampled every ~4 m and cached on the track.
// RaceTrack.calculateCurvature() is unitless, so rivals could not tell a hairpin from a kink.
// The window is about a road width long: a driver straightens the corner by using the whole road.
function getCurvatureProfile(track) {
  if (track._aiCurv && track._aiCurv.curve === track.curve) return track._aiCurv;
  const L = track.trackLength || track.curve.getLength();
  const N = Math.max(64, Math.round(L / 4));
  const step = L / N;
  const head = new Float32Array(N);
  const t = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    track.curve.getTangentAt(i / N, t);
    head[i] = Math.atan2(t.x, t.z);
  }
  const half = Math.max(2, Math.round(Math.max(16, (track.roadWidth || 16) * 1.3) / step / 2));
  const k = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let dh = head[(i + half) % N] - head[(i - half + N) % N];
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    k[i] = Math.abs(dh) / (2 * half * step);
  }
  track._aiCurv = { curve: track.curve, N, step, k };
  return track._aiCurv;
}

const smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

class AIRacer {
  constructor(options = {}) {
    this.scene = options.scene;
    this.track = options.track;
    this.name = options.name || "Rival";
    this.color = options.color || 0xff3300;
    this.laneOffset = options.laneOffset || 0;
    this.initialStartU = options.startU || 0.04;
    this.initialLaneOffset = this.laneOffset;
    this.aggression = options.aggression || 1.0;
    this.maxLaneOffset = 4.8;
    this.skill = (options.skill !== undefined) ? options.skill : AI_SKILL_DEFAULT / 100;
    this.rollPersonality();

    // AI 3D Car Model
    this.car = new CarModel({
      scene: this.scene,
      isPlayer: false,
      primaryColor: this.color,
      modelId: options.modelId
    });

    // AI Physics & State
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.speedKmh = 0;
    this.speedMs = 0;
    this.targetSpeedKmh = 260;

    // Spline progress
    this.progressU = this.initialStartU;
    this.lap = 1;
    this.totalDistance = 0;

    // Wheel spin and steering angles for visuals
    this.steerAngle = 0;
    this.wheelSpinAngle = 0;

    // Collision radius
    this.radius = 2.2;
  }

  dispose() {
    if (this.car && this.car.dispose) {
      this.car.dispose();
    }
  }

  // Individual driving style. Each race re-rolls the details so the field never settles into
  // the same nose-to-tail train; the skill setting then scales how good the whole field is.
  rollPersonality() {
    const r = () => Math.random();
    this.traits = { pace: r(), grip: r(), brake: r(), launch: r(), line: r(), bias: r(), lane: r(),
                    wobble: r(), freq: r(), phase: r(), mistakes: r(), bold: r(), defend: r() };
    this.applySkill();
  }

  setSkill(skill) {
    this.skill = Math.max(0, Math.min(1, skill));
    this.applySkill();
  }

  applySkill() {
    const t = this.traits;
    const s = this.skill;
    const lerp = (a, b, x) => a + (b - a) * x;
    const spread = this.aggression - 1; // roster rank: -0.06 (back markers) .. +0.05 (front runners)
    this.style = {
      // Player car: 365 km/h, 415 on nitro, ~1.35 g of grip
      topSpeedKmh: lerp(255, 356, s) * (1 + spread * 0.5) + lerp(-6, 6, t.pace),
      gripMs2: lerp(7.0, 12.2, s) * (1 + spread * 0.8) * lerp(0.97, 1.03, t.grip), // lateral grip in corners
      brakeMs2: lerp(6.5, 14, s) * lerp(0.92, 1.08, t.brake),                    // how late they brake
      accelMs2: lerp(6.2, 10.5, s) * (1 + spread),
      launchDelay: lerp(0.06, 0.25, t.launch) + (1 - s) * lerp(0.1, 0.45, t.launch),
      lineCommit: lerp(0.35, 1.0, s) * lerp(0.8, 1.0, t.line),  // how fully they use outside-apex-outside
      laneBias: lerp(-0.65, 0.65, t.bias) * (1 - 0.5 * s),        // preferred side of the road
      laneChangeRate: lerp(2.4, 3.6, t.lane) + 1.6 * s,           // m/s sideways
      paceWobble: lerp(0.008, 0.03, t.wobble) * (1.6 - s),        // lap-to-lap inconsistency
      paceFreq: lerp(0.12, 0.35, t.freq),
      pacePhase: t.phase * Math.PI * 2,
      mistakesPerMin: (0.1 + 1.8 * Math.pow(1 - s, 1.5)) * lerp(0.6, 1.4, t.mistakes) / this.aggression,
      boldness: Math.max(0, Math.min(1, 0.15 + 0.75 * s + spread * 3 + lerp(-0.15, 0.15, t.bold))),
      defend: s < 0.35 ? 0 : Math.max(0, Math.min(1, (s - 0.35) / 0.65 + lerp(-0.1, 0.1, t.defend))),
      catchUp: 0.03 + 0.11 * s,           // most extra pace when far behind the player
      easeOff: 0.12 * Math.pow(1 - s, 1.5) // most pace given up when far ahead of the player
    };
    this.buildSpeedProfile();
  }

  // Fastest speed (as v^2) at each point of the lap: the corner limit v^2 = grip * R, then a
  // backward pass so the driver is already braking for the next corner when they get there.
  buildSpeedProfile() {
    if (!this.track || !this.track.curve) { this.speedProfile = null; return; }
    const P = getCurvatureProfile(this.track);
    const st = this.style;
    const N = P.N;
    const v2 = new Float32Array(N);
    const vMax2 = 130 * 130;
    for (let i = 0; i < N; i++) v2[i] = Math.min(vMax2, st.gripMs2 / Math.max(P.k[i], 1e-5));
    const dv2 = 2 * st.brakeMs2 * P.step;
    for (let pass = 0; pass < 2; pass++) { // closed circuit: the second pass carries braking across the line
      for (let i = N - 1; i >= 0; i--) {
        const next = v2[(i + 1) % N] + dv2;
        if (next < v2[i]) v2[i] = next;
      }
    }
    this.speedProfile = v2;
  }

  speedLimitAt(u) {
    const v2 = this.speedProfile;
    const N = v2.length;
    const x = (((u % 1) + 1) % 1) * N;
    const i = Math.floor(x) % N;
    const f = x - Math.floor(x);
    return Math.sqrt(v2[i] * (1 - f) + v2[(i + 1) % N] * f);
  }

  reset(startU, laneOffset) {
    this.progressU = (startU !== undefined) ? startU : this.initialStartU;
    this.laneOffset = (laneOffset !== undefined) ? laneOffset : this.initialLaneOffset;
    this.gridLane = this.laneOffset;
    this.lap = 1;
    this.totalDistance = 0;
    this.speedKmh = 0;
    this.speedMs = 0;
    this.raceTime = 0;
    this.mistakeTimer = 0;
    this.overtakeSide = 0;
    this.overtakeTimer = 0;
    this.defendTimer = 0;
    this.defendCooldown = 0;
    this.catchUpBoost = 0;
    this.rollPersonality();

    if (!this.track || !this.track.curve) return;

    // On the (banked, sloped) road surface, like the player's car
    this.track.surfacePose(this.progressU, this.laneOffset, window.CAR_RIDE_OFFSET, this.position, this.quaternion);

    // Sync visual model immediately on the starting grid
    if (this.car && this.car.group) {
      this.car.group.position.copy(this.position);
      this.car.group.quaternion.copy(this.quaternion);
    }
  }

  update(dt, playerCar, otherAIs, playerDistance) {
    if (!this.track || !this.track.curve) return;
    if (!this.speedProfile || this._profileCurve !== this.track.curve) {
      this.buildSpeedProfile();
      this._profileCurve = this.track.curve;
    }

    const st = this.style;
    const L = this.track.trackLength || 2500;
    this.raceTime += dt;
    const w = this.maxLaneOffset;
    const curvAt = (u) => (this.track.calculateCurvature ? this.track.calculateCurvature(((u % 1.0) + 1.0) % 1.0) : 0);
    const cNow = curvAt(this.progressU);
    const cAhead = curvAt(this.progressU + 60 / L);

    // 1. Race craft against the player: a rival that falls behind digs deeper (catch-up); a weak
    //    rival that gets away eases off so the race stays close. Both grow with the gap.
    let boost = 0;
    if (playerDistance !== undefined && playerDistance !== null && this.raceTime > 4) {
      const gap = playerDistance - this.totalDistance; // > 0: the player is ahead of us
      boost = gap > 0 ? st.catchUp * smooth01(gap / 180) : -st.easeOff * smooth01(-gap / 220);
    }
    this.catchUpBoost += (boost - this.catchUpBoost) * Math.min(1, dt * 0.8); // no sudden surges
    const m = 1 + this.catchUpBoost;

    // Speed: the braking-aware limit a little ahead (reaction), capped by top speed
    const pace = 1.0 + st.paceWobble * Math.sin(this.raceTime * st.paceFreq + st.pacePhase);
    const vTop = st.topSpeedKmh / 3.6 * m * pace;
    const lookU = this.progressU + (4 + this.speedMs * 0.12) / L;
    let targetMs = Math.min(vTop, this.speedLimitAt(lookU) * m);

    // Occasional driver error: lifts or runs a little wide for a moment
    if (this.mistakeTimer > 0) {
      this.mistakeTimer -= dt;
      targetMs *= 0.8;
    } else if (this.raceTime > 5 && Math.random() < (st.mistakesPerMin / 60) * dt) {
      this.mistakeTimer = 0.5 + Math.random() * 0.9;
    }
    this.targetSpeedKmh = targetMs * 3.6;

    // 2. Personal racing line: outside on the approach, clip the apex, plus a preferred side.
    //    Positive curvature turns toward negative lane offset (see RaceTrack.calculateCurvature).
    const norm = (c) => Math.max(-1, Math.min(1, c / 0.03));
    let laneTarget = w * (st.laneBias + st.lineCommit * 0.7 * (norm(cAhead) - 1.4 * norm(cNow)));
    // Off the line, hold the grid slot for a few seconds instead of all funnelling to one lane
    const gridBlend = Math.min(1, this.raceTime / 6);
    laneTarget = this.gridLane + (laneTarget - this.gridLane) * gridBlend;

    // 3. Traffic: only a car actually in our lane blocks us. Commit to a side to pass it, take a
    //    tow in its slipstream, and sit behind only if we can't (or won't) go for the gap.
    const forward = this.getForward();
    const laneRight = this.getRight().negate(); // direction of increasing laneOffset
    let blocker = null, blockerAhead = Infinity, blockerLateral = 0;
    const consider = (pos, speedKmh) => {
      const to = pos.clone().sub(this.position);
      const ahead = to.dot(forward);
      const lateral = to.dot(laneRight);
      if (ahead > 0 && ahead < 30 && Math.abs(lateral) < 2.6 && ahead < blockerAhead) {
        blocker = { speedKmh }; blockerAhead = ahead; blockerLateral = lateral;
      }
    };
    if (playerCar) consider(playerCar.position, playerCar.speedKmh);
    if (otherAIs) otherAIs.forEach(o => { if (o !== this) consider(o.position, o.speedKmh); });

    if (this.overtakeTimer > 0) this.overtakeTimer -= dt;
    if (blocker) {
      // Slipstream tow (skilled drivers use it better)
      this.targetSpeedKmh *= 1.0 + (0.03 + 0.03 * this.skill) * (1 - blockerAhead / 30);
      if (this.overtakeTimer <= 0) {
        // Pick the side with more road, nudged by our own preference
        const roomPlus = w - (this.laneOffset + blockerLateral);
        const roomMinus = w + (this.laneOffset + blockerLateral);
        this.overtakeSide = (roomPlus + st.laneBias * 2 > roomMinus) ? 1 : -1;
        this.overtakeTimer = 1.5 + Math.random() * 1.5;
        this.goingForGap = Math.random() < 0.35 + st.boldness * 0.6; // decided once per attempt
      }
      if (this.goingForGap || blockerAhead > 12) {
        laneTarget = this.laneOffset + blockerLateral + this.overtakeSide * 3.2;
      }
      if (blockerAhead < 7) {
        this.targetSpeedKmh = Math.min(this.targetSpeedKmh, Math.max(0, blocker.speedKmh * (0.97 + st.boldness * 0.02)));
      }
    } else if (this.overtakeTimer > 0) {
      // Finish the move before drifting back to our line
      laneTarget = this.laneOffset + this.overtakeSide * 0.5;
    }

    // Defending: a skilled rival with the player right behind covers the player's line.
    // One move, then hold it, then a cool-down: no weaving.
    if (this.defendCooldown > 0) this.defendCooldown -= dt;
    if (this.defendTimer > 0) {
      this.defendTimer -= dt;
      laneTarget = this.defendLane;
      if (this.defendTimer <= 0) this.defendCooldown = 3 + Math.random() * 2;
    } else if (playerCar && st.defend > 0 && !blocker && this.defendCooldown <= 0 && this.raceTime > 6) {
      const to = playerCar.position.clone().sub(this.position);
      const behind = -to.dot(forward);
      const lat = to.dot(laneRight);
      const closing = playerCar.speedKmh > this.speedKmh - 5;
      if (behind > 3 && behind < 24 && Math.abs(lat) < 5.5 && closing && Math.random() < st.defend * dt * 1.5) {
        this.defendLane = Math.max(-w, Math.min(w, this.laneOffset + lat * (0.5 + 0.4 * st.defend)));
        this.defendTimer = 1.6 + st.defend * 1.2;
      }
    }

    laneTarget = Math.max(-w, Math.min(w, laneTarget));
    const laneStep = st.laneChangeRate * dt;
    this.laneOffset += Math.max(-laneStep, Math.min(laneStep, laneTarget - this.laneOffset));

    // Physical separation from other rivals in road-lane space so cars never clip into each other
    if (otherAIs) {
      const Lsep = L;
      for (let i = 0; i < otherAIs.length; i++) {
        const other = otherAIs[i];
        if (other === this) continue;
        let dU = this.progressU - other.progressU;
        if (dU > 0.5) dU -= 1.0;
        else if (dU < -0.5) dU += 1.0;
        const longSep = Math.abs(dU * Lsep);
        const latSep = this.laneOffset - other.laneOffset;
        if (longSep < 4.5 && Math.abs(latSep) < 2.15) {
          const push = (2.15 - Math.abs(latSep)) * 0.5 * (latSep >= 0 ? 1 : -1);
          this.laneOffset = Math.max(-w, Math.min(w, this.laneOffset + push * Math.min(1, dt * 10)));
          other.laneOffset = Math.max(-w, Math.min(w, other.laneOffset - push * Math.min(1, dt * 10)));
        }
      }
    }

    // 4. Accelerate / brake towards target speed (after each driver's own launch reaction)
    let target = this.targetSpeedKmh / 3.6;
    if (this.raceTime < st.launchDelay) target = 0;
    if (this.speedMs < target) {
      // Engine pull fades towards top speed, like the player's car
      const pull = Math.max(0.08, 1 - Math.pow(this.speedMs / (st.topSpeedKmh / 3.6 * m * 1.08), 2));
      this.speedMs = Math.min(target, this.speedMs + st.accelMs2 * m * pull * dt);
    } else {
      this.speedMs = Math.max(target, this.speedMs - st.brakeMs2 * 1.25 * m * dt);
    }
    this.speedKmh = this.speedMs * 3.6;

    // 5. Advance spline position
    const deltaU = (this.speedMs * dt) / (this.track.trackLength || 2500);
    const oldU = this.progressU;
    this.progressU = (((this.progressU + deltaU) % 1.0) + 1.0) % 1.0;

    // Lap crossing detection
    if (oldU > 0.85 && this.progressU < 0.15) {
      this.lap++;
    }
    this.totalDistance = (this.lap - 1) * this.track.trackLength + this.progressU * this.track.trackLength;

    // 6. Update World Position & Orientation along track spline
    //    Sit on the road surface itself: the old code put every car at the centre line's height, so
    //    on banked corners cars on the low side sank into the road and those on the high side floated.
    const targetQuat = this._targetQuat || (this._targetQuat = new THREE.Quaternion());
    this.track.surfacePose(this.progressU, this.laneOffset, window.CAR_RIDE_OFFSET, this.position, targetQuat);

    // Turn smoothly to follow the road
    this.quaternion.slerp(targetQuat, Math.min(1, dt * 8));

    // 7. Visual updates
    this.wheelSpinAngle += (this.speedMs / 0.34) * dt;

    if (this.car && this.car.group) {
      this.car.group.position.copy(this.position);
      this.car.group.quaternion.copy(this.quaternion);

      if (this.car.wheels) {
        this.car.wheels.forEach(w => {
          if (w.spinGroup) w.spinGroup.rotation.x = this.wheelSpinAngle;
        });
      }
    }

    // 8. Check collision with Player Car
    if (this._hitCooldown > 0) this._hitCooldown -= dt;
    if (playerCar) {
      this.checkPlayerCollision(playerCar);
    }
  }

  getForward() {
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.quaternion);
  }

  getRight() {
    return new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
  }

  checkPlayerCollision(player) {
    // Ignore cars on a separate bridge / tunnel elevation deck
    const dy = player.position.y - this.position.y;
    if (Math.abs(dy) > 2.2) return;

    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    if (dx * dx + dz * dz > 24.0) return;

    // Strictly horizontal 2D Oriented Bounding Box (SAT) collision in the XZ plane.
    // Prevents any vertical impulse from driving the player car down into the road surface.
    const aiFwd3 = this.getForward();
    const afLen = Math.hypot(aiFwd3.x, aiFwd3.z) || 1.0;
    const afX = aiFwd3.x / afLen, afZ = aiFwd3.z / afLen;
    const arX = afZ, arZ = -afX;

    const plLen = Math.hypot(player.forward.x, player.forward.z) || 1.0;
    const pfX = player.forward.x / plLen, pfZ = player.forward.z / plLen;
    const prX = pfZ, prZ = -pfX;

    const HW = 0.96; // half-width (m)
    const HL = 2.16; // half-length (m)
    const axes = [
      [arX, arZ],
      [afX, afZ],
      [prX, prZ],
      [pfX, pfZ]
    ];

    let minOverlap = Infinity;
    let nx = 0, nz = 1;
    for (let i = 0; i < 4; i++) {
      const ux = axes[i][0];
      const uz = axes[i][1];
      const centerProj = dx * ux + dz * uz;
      const extentAI = HW * Math.abs(arX * ux + arZ * uz) + HL * Math.abs(afX * ux + afZ * uz);
      const extentPl = HW * Math.abs(prX * ux + prZ * uz) + HL * Math.abs(pfX * ux + pfZ * uz);
      const overlap = (extentAI + extentPl) - Math.abs(centerProj);
      if (overlap <= 0) return;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        const sign = centerProj >= 0 ? 1 : -1;
        nx = ux * sign;
        nz = uz * sign;
      }
    }

    // 1. Horizontal positional separation (never modifies player.position.y)
    const playerShare = 0.58;
    const aiShare = 0.42;
    player.position.x += nx * minOverlap * playerShare;
    player.position.z += nz * minOverlap * playerShare;

    // Move rival cleanly in road-spline coordinates so it does not snap back onto the player next frame
    const aiPushX = -nx * minOverlap * aiShare;
    const aiPushZ = -nz * minOverlap * aiShare;
    const laneDirX = -afZ, laneDirZ = afX; // direction of increasing laneOffset (tangent x up)
    this.laneOffset = Math.max(
      -this.maxLaneOffset,
      Math.min(this.maxLaneOffset, this.laneOffset + (aiPushX * laneDirX + aiPushZ * laneDirZ))
    );
    const L = this.track.trackLength || 2500;
    const aiPushFwd = aiPushX * afX + aiPushZ * afZ;
    this.progressU = (((this.progressU + aiPushFwd / L) % 1.0) + 1.0) % 1.0;

    const targetQuat = this._targetQuat || (this._targetQuat = new THREE.Quaternion());
    this.track.surfacePose(this.progressU, this.laneOffset, window.CAR_RIDE_OFFSET, this.position, targetQuat);
    if (this.car && this.car.group) {
      this.car.group.position.copy(this.position);
    }

    // 2. Horizontal rigid-body velocity exchange (only when closing into each other: vn < 0)
    const aiVx = afX * this.speedMs;
    const aiVz = afZ * this.speedMs;
    const relVx = player.velocity.x - aiVx;
    const relVz = player.velocity.z - aiVz;
    const vn = relVx * nx + relVz * nz;

    if (vn < 0) {
      const closingSpeed = -vn;
      const restitution = 0.22;
      const impulse = closingSpeed * (1.0 + restitution);

      player.velocity.x += nx * impulse * playerShare;
      player.velocity.z += nz * impulse * playerShare;
      player.velocity.y = 0;

      // Slight contact rubbing friction along collision tangent
      const tx = -nz, tz = nx;
      const vt = relVx * tx + relVz * tz;
      const frictionImpulse = Math.max(-closingSpeed * 0.15, Math.min(closingSpeed * 0.15, vt * 0.12));
      player.velocity.x -= tx * frictionImpulse;
      player.velocity.z -= tz * frictionImpulse;

      // Transfer longitudinal momentum to rival
      const aiFwdDelta = -(nx * afX + nz * afZ) * impulse * aiShare;
      this.speedMs = Math.max(0, Math.min(115, this.speedMs + aiFwdDelta));
      this.speedKmh = this.speedMs * 3.6;

      if (closingSpeed > 2.2 && (!this._hitCooldown || this._hitCooldown <= 0)) {
        this._hitCooldown = 0.14;
        if (window.Sound) window.Sound.playCollisionSound(Math.min(1.0, closingSpeed / 14));
        if (window.Environment) {
          const contactPt = new THREE.Vector3(
            (this.position.x + player.position.x) * 0.5,
            player.position.y,
            (this.position.z + player.position.z) * 0.5
          );
          window.Environment.emitSparks(contactPt, player.velocity);
        }
      }
    } else {
      player.velocity.y = 0;
    }
  }
}

// Rivals take the detailed models in turn
const RIVAL_MODELS = ['porsche911', 'r34', 'bmw_e30', 'rx7', 's2000'];

class AIManager {
  constructor(options = {}) {
    this.scene = options.scene;
    this.track = options.track;
    this.rivals = [];

    // Default: 7 AI Rivals (8 cars total on starting grid)
    let savedCount = 7;
    try {
      const stored = localStorage.getItem('antigravity_rival_count');
      if (stored) {
        const parsed = parseInt(stored, 10);
        if ([3, 5, 7, 9].includes(parsed)) savedCount = parsed;
      }
    } catch (e) {}

    this.rivalCount = savedCount;
    this.skillPct = AI_SKILL_DEFAULT;
    try {
      const storedSkill = parseInt(localStorage.getItem(AI_SKILL_KEY), 10);
      if (!isNaN(storedSkill)) this.skillPct = Math.max(0, Math.min(100, storedSkill));
    } catch (e) {}
    this.playerDistance = null;
    this.initRivals(this.rivalCount);
    this.resetAll();
  }

  initRivals(count = 7) {
    // Dispose previous rival cars
    this.dispose();

    this.rivalCount = Math.max(1, Math.min(RIVAL_ROSTER.length, count));

    for (let i = 0; i < this.rivalCount; i++) {
      const cfg = RIVAL_ROSTER[i];
      const racer = new AIRacer({
        scene: this.scene,
        track: this.track,
        name: cfg.name,
        color: cfg.color,
        aggression: cfg.aggression,
        skill: this.skillPct / 100,
        modelId: RIVAL_MODELS[i % RIVAL_MODELS.length] // cycle through the detailed models
      });
      this.rivals.push(racer);
    }
  }

  setRivalCount(count) {
    this.rivalCount = Math.max(1, Math.min(RIVAL_ROSTER.length, count));
    try {
      localStorage.setItem('antigravity_rival_count', this.rivalCount.toString());
    } catch (e) {}

    this.initRivals(this.rivalCount);
    this.resetAll();
  }

  // 0-100: how fast, clever and competitive the rivals are. Applies at once, even mid-race.
  setSkill(pct) {
    this.skillPct = Math.max(0, Math.min(100, Math.round(pct)));
    try { localStorage.setItem(AI_SKILL_KEY, String(this.skillPct)); } catch (e) {}
    this.rivals.forEach(r => r.setSkill(this.skillPct / 100));
  }

  setTrack(newTrack) {
    this.track = newTrack;
    this.rivals.forEach(r => {
      r.track = newTrack;
    });
    this.resetAll();
  }

  resetAll() {
    if (!this.track || !this.track.curve) return;

    const L = Math.max(1000, this.track.trackLength || 2500);
    // Distance between rows (~11.5 meters along track)
    const rowSpacingU = 11.5 / L;
    const roadHalfWidth = (this.track.roadWidth || 16.0) * 0.5;
    const sideOffset = Math.min(3.4, roadHalfWidth - 2.0);

    const N = this.rivals.length;
    this.rivals.forEach((r, idx) => {
      // Staggered starting grid slots ahead of player
      // Top seeds start in rows ahead
      const row = Math.floor((N - 1 - idx) / 2);
      const isLeft = (idx % 2 === 0);
      const startU = 0.008 + (row + 1) * rowSpacingU;
      const laneOffset = isLeft ? -sideOffset : sideOffset;

      r.maxLaneOffset = roadHalfWidth - 1.8;
      r.reset(startU, laneOffset);
    });
  }

  update(dt, playerCar) {
    this.rivals.forEach(r => {
      r.update(dt, playerCar, this.rivals, this.playerDistance);
    });
  }

  dispose() {
    this.rivals.forEach(r => r.dispose());
    this.rivals = [];
  }

  /**
   * Calculate race standings: returns array sorted by race progress
   */
  getLeaderboard(playerTotalDist) {
    this.playerDistance = playerTotalDist; // rivals race against this
    const list = [
      { name: "Player", distance: playerTotalDist, isPlayer: true }
    ];

    this.rivals.forEach(r => {
      list.push({
        name: r.name,
        distance: r.totalDistance,
        isPlayer: false
      });
    });

    list.sort((a, b) => b.distance - a.distance);

    // Find player position
    const playerIndex = list.findIndex(item => item.isPlayer);
    return {
      playerPosition: playerIndex + 1,
      totalRacers: list.length,
      standings: list
    };
  }
}

window.AIManager = AIManager;
window.aiSkillTier = aiSkillTier;
