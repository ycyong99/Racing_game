/**
 * Antigravity Apex - Core Game Engine & Orchestrator
 * High-performance game loop, multi-perspective cameras, race state machine, and settings.
 */

class GameEngine {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = null;
    this.scene = null;
    this.camera = null;

    // Subsystems
    this.track = null;
    this.playerPhysics = null;
    this.playerCar = null;
    this.aiManager = null;
    this.environment = null;
    this.postprocessing = null;
    this.hud = null;

    // Race State Machine
    this.raceState = {
      status: 'COUNTDOWN', // 'COUNTDOWN' | 'RACING' | 'FINISHED' | 'FREEROAM'
      currentLap: 1,
      totalLaps: 3,
      lapTime: 0,
      bestLapTime: Infinity,
      totalTime: 0,
      position: 1,
      countdownTimer: 3.5,
      lastWaypointU: 0.0,
      lineCrossings: 0 // net forward crossings of the start/finish line
    };

    // Camera Modes
    // 0: Chase (Dynamic Spring Arm)
    // 1: Cockpit (First Person)
    // 2: Hood / Bonnet
    // 3: Bumper
    // 4: Drone / Cinematic
    this.cameraMode = 0;
    this.cameraModesCount = 6;
    this.cameraModeNames = ["CHASE CAM", "COCKPIT CAM", "HOOD CAM", "BUMPER CAM", "DRONE CAM", "FAR CHASE CAM"];
    // Low chase rig state (mode 0): smoothed yaw, distance, FOV, roll and car-relative offset
    this.chaseRig = { yaw: null, dist: 5.6, fov: 62, roll: 0, time: 0, offset: new THREE.Vector3() };

    // Camera Spring State
    this.cameraTargetPos = new THREE.Vector3();
    this.cameraCurrentPos = new THREE.Vector3();
    this.cameraLookTarget = new THREE.Vector3();
    this.cameraCurrentLook = new THREE.Vector3();
    this.cameraShakeIntensity = 0;

    // Timing
    this.timer = new THREE.Timer(); // THREE.Clock is deprecated in r187
    this.isRunning = false;

    // Quality setting
    this.graphicsQuality = 'ultra'; // 'ultra' | 'high' | 'medium'

    // Circuit & Time of Day selection
    this.currentTrackId = 'alpine'; // 'alpine' | 'canyon' | 'city' | 'singapore'
    this.currentTimeOfDay = 'noon'; // 'noon' | 'dusk' | 'night'
  }

  init() {
    // 0. Load persistent preferences
    try {
      const savedTrack = localStorage.getItem('antigravity_track_id');
      if (savedTrack && ['alpine', 'canyon', 'city', 'singapore'].includes(savedTrack)) {
        this.currentTrackId = savedTrack;
      }
      const savedTime = localStorage.getItem('antigravity_time_of_day');
      if (savedTime && ['noon', 'dusk', 'night', 'rain', 'cyber', 'sunset', 'daylight'].includes(savedTime)) {
        this.currentTimeOfDay = (savedTime === 'daylight' ? 'noon' : (savedTime === 'sunset' ? 'dusk' : savedTime));
      } else {
        this.currentTimeOfDay = 'noon';
      }
    } catch (e) {}

    // 1. Initialize Three.js Scene & Renderer
    this.scene = new THREE.Scene();

    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 2800);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.0));
    // Neutral (Khronos PBR Neutral) keeps paint and kerb colours true; ACES/AgX washed them out with HDR skies
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r187; softness comes from shadow.radius

    // 2. Build Track
    this.track = new RaceTrack({ scene: this.scene, trackId: this.currentTrackId });

    // 3. Build Player Vehicle
    this.playerPhysics = new VehiclePhysics({ track: this.track });
    this.resetPlayerToGrid();

    let playerModel = 'porsche911';
    try {
      const saved = localStorage.getItem('apex_car_model');
      if (saved && (saved === 'concept' || window.CAR_MODELS[saved])) playerModel = saved;
    } catch (e) {}
    this.playerCar = new CarModel({
      scene: this.scene,
      isPlayer: true,
      primaryColor: 0xd40b1e,
      modelId: playerModel
    });

    // 4. Build AI Opponents
    this.aiManager = new AIManager({
      scene: this.scene,
      track: this.track
    });

    // 5. Build Environment & Dynamic Weather
    this.environment = new EnvironmentSystem({
      scene: this.scene,
      renderer: this.renderer,
      track: this.track
    });
    window.Environment = this.environment;
    this.environment.applyPreset(this.currentTimeOfDay);
    if (this.track && this.track.setTimeOfDay) {
      this.track.setTimeOfDay(this.currentTimeOfDay);
    }
    if (this.playerCar && this.playerCar.setHeadlightsMode) {
      this.playerCar.setHeadlightsMode(this.currentTimeOfDay);
    }

    // Tyre smoke, skid marks and wind streaks
    this.speedFx = new SpeedEffects({ scene: this.scene, quality: this.graphicsQuality || 'ultra' });
    this.speedFx.setTimeOfDay(this.currentTimeOfDay);

    // 6. Build Cinematic Post-Processing
    this.postprocessing = new PostProcessingManager({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera
    });
    if (this.postprocessing && this.postprocessing.setTimeOfDay) {
      this.postprocessing.setTimeOfDay(this.currentTimeOfDay);
    }

    // 7. Build HUD & Telemetry
    this.hud = new HUDController({ track: this.track });
    window.HUD = this.hud;

    // 8. Event Listeners & UI Bindings
    this.bindEvents();
    this.initSavedRecords();
    this.syncCompetitorUI();
    this.syncRivalSkillUI();
    this.applySavedGraphicsQuality();

    // 9. Position Camera Initially
    this.cameraCurrentPos.copy(this.playerPhysics.position).add(new THREE.Vector3(0, 5, -12));
    this.camera.position.copy(this.cameraCurrentPos);

    // 10. Start Loop
    this.initShaderWarmup();
    this.isRunning = true;

    // Every new game opens on the Race Setup screen (car, track, time, grid size); the start
    // lights hold until the player presses START RACE
    this.openRaceSetup();

    this.startCountdown();
    this.initPerfBenchmarkMode();
    this.animate();
  }

  // Opt-in telemetry badge & scenario loader active ONLY when ?perf=1 is in the URL
  initPerfBenchmarkMode() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('perf') !== '1') return;

    const trk = params.get('track');
    if (trk && ['alpine', 'canyon', 'city', 'singapore'].includes(trk) && trk !== this.currentTrackId) {
      this.loadTrack(trk);
    }
    const q = params.get('quality');
    if (q && ['ultra', 'high', 'medium', 'mobile'].includes(q)) {
      this.setGraphicsQuality(q, false);
    }
    const tod = params.get('time');
    if (tod) {
      this.setTimeOfDay(tod);
    }
    document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('active'));
    const cd = document.getElementById('countdown-overlay');
    if (cd) cd.style.display = 'none';
    this.raceState.status = 'FREEROAM';

    const uParam = parseFloat(params.get('u'));
    if (Number.isFinite(uParam) && this.track) {
      const p = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const f = this.track.surfacePose(uParam, 0.0, 0.38, p, quat);
      this.playerPhysics.reset(p, Math.atan2(f.tangent.x, f.tangent.z), true);
      for (let i = 0; i < 18; i++) this.updateCamera(0.05);
    }

    const badge = document.createElement('div');
    badge.id = 'perf-overlay';
    badge.style.cssText = 'position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:99999;background:rgba(6,10,18,0.88);color:#00ffcc;border:1px solid rgba(0,255,204,0.4);padding:4px 10px;border-radius:6px;font:700 11px monospace;pointer-events:none;';
    document.body.appendChild(badge);
    this._perfState = { el: badge, frames: 0, accMs: 0, lastT: performance.now() };
  }

  bestLapKey() {
    return `antigravity_best_lap_${this.currentTrackId}`;
  }

  loadBestLap() {
    this.raceState.bestLapTime = Infinity;
    try {
      const savedBest = parseFloat(localStorage.getItem(this.bestLapKey()));
      if (savedBest > 0) {
        this.raceState.bestLapTime = savedBest;
      }
    } catch (e) {}
  }

  initSavedRecords() {
    this.loadBestLap();
    try {
      const savedSens = localStorage.getItem('antigravity_steer_sens');
      if (savedSens) {
        this.setSteeringSensitivity(parseFloat(savedSens));
      } else {
        this.setSteeringSensitivity(0.55);
      }
    } catch (e) {
      this.setSteeringSensitivity(0.55);
    }
    this.syncTrackAndTimeUI();
  }

  startCountdown() {
    if (window.Sound) window.Sound.resume();
    // Phone tilt: however the player is holding the phone at the start becomes "straight, no pedal"
    if (window.Input) window.Input.calibrateTilt();
    this.requestWakeLock();
    this.raceState.status = 'COUNTDOWN';
    this.raceState.countdownTimer = 3.2;
    this.raceState.currentLap = 1;
    this.raceState.lapTime = 0;
    this.raceState.totalTime = 0;
    this.raceState.position = 1;
    this.raceState.lastWaypointU = 0;
    this.raceState.lineCrossings = 0;

    // Reset start lights and text left over from a previous countdown
    ['pod-1', 'pod-2', 'pod-3'].forEach(id => {
      const pod = document.getElementById(id);
      if (pod) pod.classList.remove('red', 'green');
    });
    const countText = document.getElementById('countdown-text');
    if (countText) {
      countText.innerText = "READY";
      countText.style.color = "";
    }

    const overlay = document.getElementById('countdown-overlay');
    if (overlay) {
      overlay.style.display = 'flex';
      overlay.onclick = () => {
        this.raceState.status = 'RACING';
        overlay.style.display = 'none';
        if (window.Sound) window.Sound.playCountdownBeep(true);
      };
    }
  }

  updateCountdown(dt) {
    if (this.raceState.status !== 'COUNTDOWN') return;
    if (this.isRaceSelectOpen()) return; // hold the lights while the player is choosing a race

    this.raceState.countdownTimer -= dt;
    const t = this.raceState.countdownTimer;

    const light1 = document.getElementById('pod-1');
    const light2 = document.getElementById('pod-2');
    const light3 = document.getElementById('pod-3');
    const countText = document.getElementById('countdown-text');

    if (t > 2.8) {
      if (light1 && !light1.classList.contains('red')) {
        light1.classList.add('red');
        if (window.Sound) window.Sound.playCountdownBeep(false);
      }
      if (countText) countText.innerText = "3";
    } else if (t > 1.8) {
      if (light2 && !light2.classList.contains('red')) {
        light2.classList.add('red');
        if (window.Sound) window.Sound.playCountdownBeep(false);
      }
      if (countText) countText.innerText = "2";
    } else if (t > 0.8) {
      if (light3 && !light3.classList.contains('red')) {
        light3.classList.add('red');
        if (window.Sound) window.Sound.playCountdownBeep(false);
      }
      if (countText) countText.innerText = "1";
    } else if (t > 0) {
      // GO!
      if (light1) { light1.classList.remove('red'); light1.classList.add('green'); }
      if (light2) { light2.classList.remove('red'); light2.classList.add('green'); }
      if (light3) { light3.classList.remove('red'); light3.classList.add('green'); }
      if (countText && countText.innerText !== "GO!") {
        countText.innerText = "GO!";
        countText.style.color = "#00ff66";
        if (window.Sound) window.Sound.playCountdownBeep(true);
      }
    } else {
      // Race Active!
      this.raceState.status = 'RACING';
      const overlay = document.getElementById('countdown-overlay');
      if (overlay) overlay.style.display = 'none';
    }
  }

  updateRaceProgress(dt) {
    if (this.raceState.status !== 'RACING') return;

    this.raceState.lapTime += dt;
    this.raceState.totalTime += dt;

    // Check lap completion via track spline progression
    const trackInfo = this.track.getTrackInfoAt(this.playerPhysics.position);
    if (!trackInfo) return;

    const currentU = trackInfo.progressU;
    const lastU = this.raceState.lastWaypointU;

    // Track net crossings of the start/finish line so that reversing over it
    // and driving forward again does not count as a completed lap
    if (lastU > 0.88 && currentU < 0.12) {
      this.raceState.lineCrossings++;
      if (this.raceState.lineCrossings >= this.raceState.currentLap) {
        this.onLapCompleted();
      }
    } else if (lastU < 0.12 && currentU > 0.88) {
      this.raceState.lineCrossings--;
    }
    this.raceState.lastWaypointU = currentU;

    // Compute player total distance traveled
    const playerTotalDist = (this.raceState.lineCrossings + currentU) * this.track.trackLength;

    // Compute real-time leaderboard position
    const leaderData = this.aiManager.getLeaderboard(playerTotalDist);
    this.raceState.position = leaderData.playerPosition;
    this.raceState.totalRacers = leaderData.totalRacers;
  }

  onLapCompleted() {
    const completedLapTime = this.raceState.lapTime;
    let isBest = false;

    if (completedLapTime < this.raceState.bestLapTime) {
      this.raceState.bestLapTime = completedLapTime;
      isBest = true;
      try {
        localStorage.setItem(this.bestLapKey(), completedLapTime.toString());
      } catch (e) {}
    }

    if (window.Sound) {
      window.Sound.playLapChime(isBest);
    }

    if (this.hud) {
      this.hud.showToast(isBest ? "NEW BEST LAP RECORD!" : `LAP ${this.raceState.currentLap} COMPLETED`);
    }

    if (this.raceState.currentLap >= this.raceState.totalLaps) {
      // Race Finished!
      this.finishRace();
    } else {
      this.raceState.currentLap++;
      this.raceState.lapTime = 0;
    }
  }

  finishRace() {
    this.raceState.status = 'FINISHED';

    const finishModal = document.getElementById('finish-modal');
    const posNum = document.getElementById('finish-pos-num');
    const timeVal = document.getElementById('finish-time-val');
    const bestVal = document.getElementById('finish-best-val');
    const driftVal = document.getElementById('finish-drift-val');

    if (posNum) {
      const suffixes = ["ST", "ND", "RD", "TH"];
      const s = suffixes[Math.min(3, this.raceState.position - 1)];
      posNum.innerText = `${this.raceState.position}${s}`;
    }
    if (timeVal) timeVal.innerText = this.hud.formatTime(this.raceState.totalTime);
    if (bestVal) bestVal.innerText = this.hud.formatTime(this.raceState.bestLapTime);
    if (driftVal) driftVal.innerText = `${this.playerPhysics.driftScore} PTS`;

    if (finishModal) finishModal.classList.add('active');
  }

  restartRace() {
    const finishModal = document.getElementById('finish-modal');
    if (finishModal) finishModal.classList.remove('active');

    this.resetPlayerToGrid();
    this.aiManager.resetAll();
    this.startCountdown();
  }

  resetPlayerToGrid() {
    const start = this.track.getStartPose();
    this.playerPhysics.reset(start.position.clone().add(new THREE.Vector3(0, 0.52, 0)), start.angle);
    if (this.speedFx) this.speedFx.reset();
    this.chaseRig.yaw = null;
  }

  bindPhoneControls() {
    const input = window.Input;
    const modeBtns = document.querySelectorAll('.btn-control-mode');
    const sensSlider = document.getElementById('slider-tilt-sens');
    const sensBadge = document.getElementById('val-tilt-sens');
    const btnInvert = document.getElementById('btn-tilt-invert');
    const btnCalibrate = document.getElementById('btn-tilt-calibrate');

    this.syncPhoneControlsUI = () => {
      modeBtns.forEach(b => b.classList.toggle('selected', b.getAttribute('data-mode') === input.controlMode));
      const pct = Math.round(input.tiltSensitivity * 100);
      if (sensSlider) sensSlider.value = pct;
      if (sensBadge) sensBadge.innerText = `${pct}%`;
      if (btnInvert) {
        btnInvert.textContent = `Invert Steering: ${input.tiltInvert ? 'On' : 'Off'}`;
        btnInvert.classList.toggle('selected', input.tiltInvert);
      }
    };

    modeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        input.setControlMode(btn.getAttribute('data-mode'));
        this.syncPhoneControlsUI();
        const names = { tilt: 'TILT STEER + PEDALS', 'tilt-full': 'FULL TILT', buttons: 'BUTTONS ONLY' };
        if (this.hud) this.hud.showToast(`CONTROLS: ${names[input.controlMode]}`);
      });
    });
    if (sensSlider) {
      sensSlider.addEventListener('input', (e) => {
        input.setTiltSensitivity(parseFloat(e.target.value) / 100);
        this.syncPhoneControlsUI();
      });
    }
    if (btnInvert) {
      btnInvert.addEventListener('click', () => {
        input.setTiltInvert(!input.tiltInvert);
        this.syncPhoneControlsUI();
      });
    }
    if (btnCalibrate) {
      btnCalibrate.addEventListener('click', () => {
        const ok = input.calibrateTilt();
        if (this.hud) this.hud.showToast(ok ? 'TILT RE-CENTRED' : 'TILT SENSOR NOT DETECTED');
      });
    }
    this.syncPhoneControlsUI();
  }

  // Live tilt read-out in Settings so players can check the sensor and tune sensitivity
  updateTiltMeter() {
    const settingsModal = document.getElementById('settings-modal');
    if (!settingsModal || !settingsModal.classList.contains('active')) return;
    const input = window.Input;
    const status = document.getElementById('tilt-status');
    if (status) {
      status.textContent = !input.tiltAvailable
        ? 'Tilt sensor: not detected (needs a phone and an https:// address)'
        : (input.controlMode === 'buttons' ? 'Tilt sensor: ready (off in Buttons Only mode)' : 'Tilt sensor: active');
    }
    const setBar = (id, value) => {
      const el = document.getElementById(id);
      if (!el) return;
      const v = Math.max(-1, Math.min(1, value));
      el.style.left = v < 0 ? `${50 + v * 50}%` : '50%';
      el.style.width = `${Math.abs(v) * 50}%`;
    };
    setBar('tilt-meter-steer', input.tiltSteer);
    setBar('tilt-meter-pedal', input.tiltThrottle - input.tiltBrake);
  }

  // Chrome offers to install the game as an app; surface that as an in-game button
  bindInstallPrompt() {
    const btn = document.getElementById('btn-install-app');
    if (!btn) return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      btn.style.display = '';
    });
    btn.addEventListener('click', () => {
      const prompt = this.deferredInstallPrompt;
      if (!prompt) return;
      prompt.prompt();
      prompt.userChoice.finally(() => {
        this.deferredInstallPrompt = null;
        btn.style.display = 'none';
      });
    });
    window.addEventListener('appinstalled', () => {
      btn.style.display = 'none';
      if (this.hud) this.hud.showToast('APEX RACER INSTALLED');
    });
  }

  // Keep the phone screen on during races (no touches happen when steering by tilt)
  requestWakeLock() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (this.wakeLock && !this.wakeLock.released) return;
    navigator.wakeLock.request('screen').then(lock => { this.wakeLock = lock; }).catch(() => {});
  }

  openRaceSetup() {
    const finishModal = document.getElementById('finish-modal');
    if (finishModal) finishModal.classList.remove('active');
    const trackModal = document.getElementById('race-select-modal');
    if (trackModal) trackModal.classList.add('active');
    if (this.syncCarModelUI) this.syncCarModelUI();
  }

  isRaceSelectOpen() {
    const trackModal = document.getElementById('race-select-modal');
    return !!(trackModal && trackModal.classList.contains('active'));
  }

  // Emergency respawn: put the car back on the centre line at its current track position
  respawnPlayerOnTrack() {
    const info = this.track.getTrackInfoAt(this.playerPhysics.position);
    if (!info) return;
    const wp = this.track.waypoints[info.waypointIndex];
    const angle = Math.atan2(info.tangent.x, info.tangent.z);
    this.playerPhysics.reset(wp.position.clone().add(new THREE.Vector3(0, 0.52, 0)), angle, true);
  }

  updateCamera(dt) {
    const p = this.playerPhysics;
    const forward = p.forward;
    const up = p.up;
    const right = p.right;
    const speedRatio = Math.min(1.0, Math.abs(p.speedKmh) / 320);

    // In-car views (cockpit, hood, bumper) are bolted to the car body. They used to follow on the
    // same spring as the chase cam, which left them trailing 1-2 m behind their mount at speed:
    // inside the nose, the bonnet or behind the driver's head.
    // eye: mount point in car-body space (x left/right, y up, z forward); pitch: look-down angle (rad)
    const IN_CAR_MOUNTS = {
      1: { eye: [-0.32, 0.90, -0.22], pitch: -0.02, fov: 64, fovGain: 8 },  // driver's eye line
      2: { eye: [0.0, 0.96, 1.0], pitch: -0.05, fov: 66, fovGain: 10 },     // above the bonnet, ahead of the windscreen
      3: { eye: [0.0, 0.22, 2.36], pitch: -0.01, fov: 72, fovGain: 12 }     // just ahead of the splitter
    };
    const mount = IN_CAR_MOUNTS[this.cameraMode];
    this.playerCar.setCockpitView(this.cameraMode === 1);
    if (mount) {
      // Follow the body's pitch (brake dive, squat) but keep the horizon level
      const body = this.playerCar.chassisGroup;
      this.playerCar.group.updateMatrixWorld(true);
      // Detailed car models bring their own driver's eye, bonnet and bumper positions
      const modelMounts = this.playerCar.cameraMounts;
      const [ex, ey, ez] = modelMounts ? modelMounts[['', 'cockpit', 'hood', 'bumper'][this.cameraMode]] : mount.eye;
      const eye = body.localToWorld(new THREE.Vector3(ex, ey, ez));
      const look = body.localToWorld(new THREE.Vector3(ex, ey + Math.tan(mount.pitch) * 30, ez + 30));

      this.camera.fov = mount.fov + speedRatio * mount.fovGain + (p.isNosActive ? 4 : 0);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(eye);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(look);

      // Keep the spring state in sync so switching back to an orbiting camera doesn't jump
      this.cameraCurrentPos.copy(eye);
      this.cameraCurrentLook.copy(look);
      return;
    }

    if (this.cameraMode === 0) {
      this.updateChaseRig(dt, speedRatio);
      return;
    }

    // Compute base camera position depending on mode
    let offset = new THREE.Vector3();
    let lookOffset = new THREE.Vector3();
    let fov = 65;
    let smoothSpeed = 12.0;

    switch (this.cameraMode) {
      case 5: // Far chase (the classic high spring arm)
        const chaseDist = 6.8 + speedRatio * 2.8;
        const chaseHeight = 2.4 - speedRatio * 0.4;
        offset = forward.clone().multiplyScalar(-chaseDist).add(up.clone().multiplyScalar(chaseHeight));
        lookOffset = forward.clone().multiplyScalar(12.0).add(up.clone().multiplyScalar(1.2));
        fov = 65 + speedRatio * 16;
        if (p.isNosActive) fov += 8;
        smoothSpeed = 14.0;
        break;

      case 4: // Drone Cam (High cinematic orbit)
        offset = forward.clone().multiplyScalar(-15.0).add(up.clone().multiplyScalar(7.5));
        lookOffset = forward.clone().multiplyScalar(4.0).add(up.clone().multiplyScalar(1.0));
        fov = 55;
        smoothSpeed = 5.0;
        break;
    }

    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();

    this.cameraTargetPos.copy(p.position).add(offset);
    this.cameraLookTarget.copy(p.position).add(lookOffset);

    // Apply Camera Shake from speed and rumble strips
    const shakeAmount = (speedRatio * 0.04) + (p.brakeDiscHeat > 0.4 ? 0.03 : 0);
    if (shakeAmount > 0.005) {
      this.cameraTargetPos.x += (Math.random() - 0.5) * shakeAmount;
      this.cameraTargetPos.y += (Math.random() - 0.5) * shakeAmount;
      this.cameraTargetPos.z += (Math.random() - 0.5) * shakeAmount;
    }

    // Smooth slerp camera position & look-at
    this.cameraCurrentPos.lerp(this.cameraTargetPos, Math.min(1.0, dt * smoothSpeed));
    this.cameraCurrentLook.lerp(this.cameraLookTarget, Math.min(1.0, dt * (smoothSpeed * 1.2)));

    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.cameraCurrentLook);
    this.chaseRig.yaw = null; // re-seed the low chase rig next time it is selected
  }

  // Low, close chase camera in the style of modern street racers:
  // - swings round toward the direction of travel, so a drift shows the car's flank
  // - leans into corners, widens its FOV with speed and NOS
  // - drops back under acceleration and closes in under braking
  // - smooth (not random) road buzz that grows with speed, kerb rumble and barrier jolts
  updateChaseRig(dt, speedRatio) {
    const p = this.playerPhysics;
    const rig = this.chaseRig;
    rig.time += dt;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    const carYaw = Math.atan2(p.forward.x, p.forward.z);
    const speedMs = Math.hypot(p.velocity.x, p.velocity.z);
    let targetYaw = carYaw;
    if (speedMs > 4 && p.velocity.dot(p.forward) > 0) {
      const velYaw = Math.atan2(p.velocity.x, p.velocity.z);
      // Look along the slide: up to ~26 degrees off the car's nose
      targetYaw = carYaw + clamp(wrap(velYaw - carYaw), -0.6, 0.6) * 0.75;
    }
    const firstFrame = rig.yaw === null;
    if (firstFrame) rig.yaw = targetYaw;
    const kYaw = 1 - Math.exp(-dt * (4.5 + speedRatio * 3.0));
    rig.yaw += wrap(targetYaw - rig.yaw) * kYaw;
    // Never let the car swing too far out of frame
    rig.yaw = carYaw + clamp(wrap(rig.yaw - carYaw), -0.7, 0.7);

    // Distance: speed pulls back a little, throttle stretches the gap, braking closes it
    const accelTerm = clamp(p.longAccel || 0, -14, 10) * 0.045;
    const targetDist = 5.35 + speedRatio * 0.95 + accelTerm + (p.isNosActive ? 0.45 : 0);
    rig.dist += (targetDist - rig.dist) * (1 - Math.exp(-dt * 3.0));
    const height = 1.5 - speedRatio * 0.18;

    // Follow the road's slope so hills don't push the car out of frame
    const slope = clamp(p.forward.y, -0.35, 0.35);
    const dirX = Math.sin(rig.yaw), dirZ = Math.cos(rig.yaw);
    const targetOffset = new THREE.Vector3(-dirX * rig.dist, height - slope * rig.dist, -dirZ * rig.dist);
    if (firstFrame) rig.offset.copy(targetOffset);
    // Smooth in car-relative space: no positional lag that grows with speed
    rig.offset.lerp(targetOffset, 1 - Math.exp(-dt * 10));

    // Road buzz: summed sines (smooth), scaled by speed squared, plus kerb rumble and impacts
    const t = rig.time;
    const buzz = speedRatio * speedRatio * 0.022 + (p.kerbRumble || 0) * 0.045 + (p.impactShake || 0) * 0.22;
    const shakeY = (Math.sin(t * 31.0) * 0.6 + Math.sin(t * 47.3 + 1.3) * 0.4) * buzz;
    const shakeX = (Math.sin(t * 23.7 + 0.7) * 0.6 + Math.sin(t * 39.1 + 2.1) * 0.4) * buzz;

    const camRight = new THREE.Vector3(-dirZ, 0, dirX); // right of the view direction (dir x up)
    const pos = p.position.clone().add(rig.offset)
      .addScaledVector(camRight, shakeX)
      .add(new THREE.Vector3(0, shakeY, 0));
    const look = p.position.clone()
      .add(new THREE.Vector3(dirX * 7.0, 0.95 + slope * 7.0, dirZ * 7.0));

    // FOV: 62 standing, ~83 flat out, NOS kicks it wider
    const fovTarget = 62 + Math.pow(speedRatio, 1.2) * 21 + (p.isNosActive ? 9 : 0);
    rig.fov += (fovTarget - rig.fov) * (1 - Math.exp(-dt * (p.isNosActive ? 4.0 : 2.5)));
    this.camera.fov = rig.fov;
    this.camera.updateProjectionMatrix();

    // Lean into the corner (a few degrees), plus a touch of roll from the buzz
    const rollTarget = clamp((p.lateralAccel || 0) * 0.0045, -0.055, 0.055);
    rig.roll += (rollTarget - rig.roll) * (1 - Math.exp(-dt * 4.0));
    const roll = rig.roll + shakeX * 0.15;
    this.camera.position.copy(pos);
    this.camera.up.set(0, 1, 0).addScaledVector(camRight, -Math.sin(roll)).normalize();
    this.camera.lookAt(look);

    // Keep the spring state in sync so other modes pick up from here without a jump
    this.cameraCurrentPos.copy(pos);
    this.cameraCurrentLook.copy(look);
  }

  toggleCamera() {
    this.cameraMode = (this.cameraMode + 1) % this.cameraModesCount;
    if (this.hud) {
      this.hud.showToast(this.cameraModeNames[this.cameraMode]);
    }
  }

  bindEvents() {
    // Resize handler
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.postprocessing) {
        this.postprocessing.setSize(w, h);
      }
    });

    // Top action buttons
    const btnCam = document.getElementById('btn-cam');
    if (btnCam) btnCam.addEventListener('click', () => this.toggleCamera());

    // Audio Mute Buttons & UI sync
    const btnAudioMute = document.getElementById('btn-audio-mute');
    const btnAudioText = document.getElementById('btn-audio-text');
    const audioWaves = document.getElementById('audio-icon-waves');
    const btnSettingsMute = document.getElementById('btn-settings-mute');

    this.updateAudioUI = (muted) => {
      if (btnAudioText) btnAudioText.textContent = muted ? "MUTED (M)" : "AUDIO (M)";
      if (btnAudioMute) {
        if (muted) btnAudioMute.classList.add('muted');
        else btnAudioMute.classList.remove('muted');
      }
      if (btnSettingsMute) {
        btnSettingsMute.textContent = muted ? "Unmute Audio (M)" : "Mute Audio (M)";
      }
      if (audioWaves) audioWaves.style.display = muted ? 'none' : 'block';
    };

    const handleAudioToggle = () => {
      if (window.Sound) {
        const muted = window.Sound.toggleMute();
        this.updateAudioUI(muted);
        if (this.hud) this.hud.showToast(muted ? "AUDIO MUTED" : "AUDIO ACTIVE");
      }
    };

    if (btnAudioMute) btnAudioMute.addEventListener('click', handleAudioToggle);
    if (btnSettingsMute) btnSettingsMute.addEventListener('click', handleAudioToggle);

    // Global user gesture audio unlock on first interaction
    const unlockAudio = () => {
      if (window.Sound) window.Sound.resume();
    };
    // Only these count as a user activation that may start audio (touchstart/pointerdown do not
    // on Android); keep listening, since Android can pause audio again later
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(evt => {
      window.addEventListener(evt, unlockAudio, { passive: true, capture: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') unlockAudio();
    });

    const btnSettings = document.getElementById('btn-settings');
    const settingsModal = document.getElementById('settings-modal');
    const btnCloseSettings = document.getElementById('btn-close-settings');
    const btnResume = document.getElementById('btn-resume');

    const toggleModal = () => {
      if (settingsModal) settingsModal.classList.toggle('active');
    };

    if (btnSettings) btnSettings.addEventListener('click', toggleModal);
    if (btnCloseSettings) btnCloseSettings.addEventListener('click', toggleModal);
    if (btnResume) btnResume.addEventListener('click', toggleModal);

    const btnRestart = document.getElementById('btn-restart');
    if (btnRestart) btnRestart.addEventListener('click', () => this.restartRace());
    const btnNewSetup = document.getElementById('btn-new-race-setup');
    if (btnNewSetup) btnNewSetup.addEventListener('click', () => this.openRaceSetup());

    // The screen wake lock is dropped whenever the app is hidden; take it again on return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.requestWakeLock();
    });

    this.bindPhoneControls();
    this.bindInstallPrompt();

    // Weather Preset selector buttons
    const weatherBtns = document.querySelectorAll('.btn-weather');
    weatherBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        weatherBtns.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        const preset = btn.getAttribute('data-weather');
        this.environment.applyPreset(preset);
      });
    });

    // Car model picker
    const carBtns = document.querySelectorAll('.btn-car-model');
    this.syncCarModelUI = () => carBtns.forEach(b => b.classList.toggle('selected', b.getAttribute('data-car') === this.playerCar.modelId));
    carBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-car');
        this.playerCar.setModel(id);
        try { localStorage.setItem('apex_car_model', id); } catch (e) {}
        this.syncCarModelUI();
        const label = btn.getAttribute('data-label') || btn.textContent.trim();
        if (this.hud) this.hud.showToast(`CAR: ${label.toUpperCase()}`);
      });
    });
    this.syncCarModelUI();

    // Car Paint Swatches
    const paintSwatches = document.querySelectorAll('.paint-swatch');
    paintSwatches.forEach(swatch => {
      swatch.addEventListener('click', () => {
        // Race Setup and Settings both have swatches: keep them in step
        const col = swatch.getAttribute('data-color');
        paintSwatches.forEach(s => s.classList.toggle('selected', s.getAttribute('data-color') === col));
        const colorHex = parseInt(col, 16);
        this.playerCar.setPaintColor(colorHex);
      });
    });

    // Speed Unit selector buttons
    const unitBtns = document.querySelectorAll('.btn-unit');
    unitBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        unitBtns.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        const unit = btn.getAttribute('data-unit');
        this.hud.setSpeedUnit(unit);
      });
    });

    // Quality selector buttons
    const qualityBtns = document.querySelectorAll('.btn-quality');
    qualityBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        qualityBtns.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        const q = btn.getAttribute('data-quality');
        this.setGraphicsQuality(q);
      });
    });

    // Steering Sensitivity Slider
    const sliderSens = document.getElementById('slider-steer-sens');
    if (sliderSens) {
      sliderSens.addEventListener('input', (e) => {
        this.setSteeringSensitivity(parseFloat(e.target.value) / 100);
      });
    }

    // Steering Sensitivity Preset Buttons
    const sensBtns = document.querySelectorAll('.btn-sens');
    sensBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const sens = parseFloat(btn.getAttribute('data-sens'));
        this.setSteeringSensitivity(sens);
        if (this.hud) {
          this.hud.showToast(`STEERING SENSITIVITY: ${Math.round(sens * 100)}%`);
        }
      });
    });

    // Track & Time Modal Handlers
    const trackModal = document.getElementById('race-select-modal');
    const btnOpenTrack = document.getElementById('btn-open-track-modal');
    const btnCloseTrack = document.getElementById('btn-close-track-modal');
    const btnStartRace = document.getElementById('btn-start-selected-race');

    const toggleTrackModal = () => {
      if (!trackModal) return;
      trackModal.classList.toggle('active');
      // Closed after a finished race without pressing START: begin a new race anyway
      if (!trackModal.classList.contains('active') && this.raceState.status === 'FINISHED') this.restartRace();
    };

    if (btnOpenTrack) btnOpenTrack.addEventListener('click', toggleTrackModal);
    if (btnCloseTrack) btnCloseTrack.addEventListener('click', toggleTrackModal);
    if (btnStartRace) {
      btnStartRace.addEventListener('click', () => {
        if (trackModal) trackModal.classList.remove('active');
        // Full restart: puts cars back on the grid, not just the timer
        this.restartRace();
      });
    }

    // Interactive Track Cards (Modal)
    const trackCards = document.querySelectorAll('.track-card');
    trackCards.forEach(card => {
      card.addEventListener('click', () => {
        const trk = card.getAttribute('data-track');
        this.loadTrack(trk);
      });
    });

    // Interactive Time Cards (Modal)
    const timeCards = document.querySelectorAll('.time-card');
    timeCards.forEach(card => {
      card.addEventListener('click', () => {
        const tm = card.getAttribute('data-time');
        this.setTimeOfDay(tm);
      });
    });

    // Settings Modal Track Option Buttons
    const trackBtns = document.querySelectorAll('.btn-track-opt');
    trackBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const trk = btn.getAttribute('data-track');
        this.loadTrack(trk);
      });
    });

    // Settings Modal Time Option Buttons
    const timeBtns = document.querySelectorAll('.btn-time-opt');
    timeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const tm = btn.getAttribute('data-time');
        this.setTimeOfDay(tm);
      });
    });

    // Grid Size Cards (Race Select Modal)
    const gridCards = document.querySelectorAll('.grid-size-card');
    gridCards.forEach(card => {
      card.addEventListener('click', () => {
        const count = parseInt(card.getAttribute('data-rivals'), 10);
        this.setCompetitorCount(count);
      });
    });

    // Rival skill slider and presets (Settings Modal)
    const skillSlider = document.getElementById('slider-ai-skill');
    if (skillSlider) {
      skillSlider.addEventListener('input', (e) => this.setRivalSkill(parseInt(e.target.value, 10), false));
      skillSlider.addEventListener('change', (e) => this.setRivalSkill(parseInt(e.target.value, 10), true));
    }
    document.querySelectorAll('.btn-ai-skill').forEach(btn => {
      btn.addEventListener('click', () => this.setRivalSkill(parseInt(btn.getAttribute('data-skill'), 10), true));
    });

    // Grid Size Buttons (Settings Modal)
    const rivalBtns = document.querySelectorAll('.btn-rivals-opt');
    rivalBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const count = parseInt(btn.getAttribute('data-rivals'), 10);
        this.setCompetitorCount(count);
      });
    });
  }

  loadTrack(trackId) {
    if (this.currentTrackId === trackId && this.track) {
      this.restartRace();
      return;
    }
    this.currentTrackId = trackId;
    try {
      localStorage.setItem('antigravity_track_id', trackId);
    } catch (e) {}
    this.loadBestLap();

    // 1. Dispose old track
    if (this.track) {
      this.track.dispose();
    }

    // 2. Build new track
    this.track = new RaceTrack({ scene: this.scene, trackId: trackId, quality: this.graphicsQuality });
    this.track.setGraphicsQuality(this.graphicsQuality);
    if (this.track.setTimeOfDay) this.track.setTimeOfDay(this.currentTimeOfDay);

    // 3. Update player physics and reset to new start line
    this.playerPhysics.track = this.track;
    this.resetPlayerToGrid();

    // 4. Update AI Rivals
    if (this.aiManager) {
      this.aiManager.setTrack(this.track);
    }

    // 5. Update Environment (re-apply the preset so the new track's road wetness and streetlights match)
    if (this.environment) {
      this.environment.track = this.track;
      this.environment.applyPreset(this.currentTimeOfDay);
    if (this.track && this.track.setTimeOfDay) {
      this.track.setTimeOfDay(this.currentTimeOfDay);
    }
    }

    // 6. Update HUD mini-map bounds & name toast
    if (this.hud) {
      this.hud.track = this.track;
      this.hud.initMinimapBounds();
      this.hud.showToast(`CIRCUIT: ${this.track.trackName.toUpperCase()}`);
    }

    this.syncTrackAndTimeUI();
    this.restartRace();
  }

  setTimeOfDay(time) {
    this.currentTimeOfDay = time;
    try {
      localStorage.setItem('antigravity_time_of_day', time);
    } catch (e) {}

    if (this.environment) {
      this.environment.applyPreset(time);
    }

    if (this.track && this.track.setTimeOfDay) {
      this.track.setTimeOfDay(time);
    }

    if (this.playerCar && this.playerCar.setHeadlightsMode) {
      this.playerCar.setHeadlightsMode(time);
    }

    if (this.postprocessing && this.postprocessing.setTimeOfDay) {
      this.postprocessing.setTimeOfDay(time);
    }
    if (this.speedFx) this.speedFx.setTimeOfDay(time);

    this.syncTrackAndTimeUI();

    const names = {
      noon: "NOON (MIDDAY)",
      dusk: "DUSK (SUNSET)",
      night: "NIGHT (MIDNIGHT)",
      rain: "RAINY NIGHT",
      cyber: "CYBER TWILIGHT"
    };
    if (this.hud) {
      this.hud.showToast(`TIME: ${names[time] || time.toUpperCase()}`);
    }
  }

  syncTrackAndTimeUI() {
    const trackCards = document.querySelectorAll('.track-card');
    trackCards.forEach(c => {
      c.classList.toggle('selected', c.getAttribute('data-track') === this.currentTrackId);
    });
    const trackBtns = document.querySelectorAll('.btn-track-opt');
    trackBtns.forEach(b => {
      b.classList.toggle('selected', b.getAttribute('data-track') === this.currentTrackId);
    });

    const timeCards = document.querySelectorAll('.time-card');
    timeCards.forEach(c => {
      c.classList.toggle('selected', c.getAttribute('data-time') === this.currentTimeOfDay);
    });
    const timeBtns = document.querySelectorAll('.btn-time-opt');
    timeBtns.forEach(b => {
      b.classList.toggle('selected', b.getAttribute('data-time') === this.currentTimeOfDay);
    });
  }

  setCompetitorCount(count) {
    if (this.aiManager) {
      this.aiManager.setRivalCount(count);
      this.raceState.totalRacers = this.aiManager.rivals.length + 1;
      this.syncCompetitorUI();
      if (this.hud) {
        this.hud.showToast(`GRID SIZE: ${this.raceState.totalRacers} CARS (${this.aiManager.rivals.length} RIVALS)`);
      }
    }
  }

  setRivalSkill(pct, announce) {
    if (!this.aiManager) return;
    this.aiManager.setSkill(pct);
    this.syncRivalSkillUI();
    if (announce && this.hud && window.aiSkillTier) {
      this.hud.showToast(`RIVALS: ${window.aiSkillTier(this.aiManager.skillPct).name.toUpperCase()} (${this.aiManager.skillPct}%)`);
    }
  }

  syncRivalSkillUI() {
    const pct = this.aiManager ? this.aiManager.skillPct : 50;
    const tier = window.aiSkillTier ? window.aiSkillTier(pct) : { name: 'Pro', desc: '' };
    const slider = document.getElementById('slider-ai-skill');
    const badge = document.getElementById('val-ai-skill');
    const desc = document.getElementById('ai-skill-desc');
    if (slider) slider.value = pct;
    if (badge) badge.innerText = `${tier.name.toUpperCase()} ${pct}%`;
    if (desc) desc.innerText = tier.desc;
    document.querySelectorAll('.btn-ai-skill').forEach(b => {
      b.classList.toggle('selected', window.aiSkillTier && window.aiSkillTier(parseInt(b.getAttribute('data-skill'), 10)).name === tier.name);
    });
  }

  syncCompetitorUI() {
    const rivalCount = this.aiManager ? this.aiManager.rivalCount : 7;
    const gridCards = document.querySelectorAll('.grid-size-card');
    gridCards.forEach(c => {
      c.classList.toggle('selected', parseInt(c.getAttribute('data-rivals'), 10) === rivalCount);
    });
    const rivalBtns = document.querySelectorAll('.btn-rivals-opt');
    rivalBtns.forEach(b => {
      b.classList.toggle('selected', parseInt(b.getAttribute('data-rivals'), 10) === rivalCount);
    });
    const posTotal = document.getElementById('hud-pos-total');
    if (posTotal) {
      posTotal.innerText = `/ ${rivalCount + 1}`;
    }
  }

  setSteeringSensitivity(val) {
    const clamped = Math.max(0.2, Math.min(1.4, Math.round(val * 100) / 100));
    if (this.playerPhysics) {
      this.playerPhysics.steerSensitivity = clamped;
    }
    try {
      localStorage.setItem('antigravity_steer_sens', clamped.toString());
    } catch (e) {}

    const slider = document.getElementById('slider-steer-sens');
    const badge = document.getElementById('val-steer-sens');
    const pct = Math.round(clamped * 100);
    if (slider) slider.value = pct;
    if (badge) badge.innerText = `${pct}%`;

    // Highlight matching preset button
    const sensBtns = document.querySelectorAll('.btn-sens');
    sensBtns.forEach(btn => {
      const bSens = parseFloat(btn.getAttribute('data-sens'));
      if (Math.abs(bSens - clamped) < 0.04) {
        btn.classList.add('selected');
      } else {
        btn.classList.remove('selected');
      }
    });
  }

  adjustSteeringSensitivity(delta) {
    const current = this.playerPhysics ? this.playerPhysics.steerSensitivity : 0.55;
    const nextVal = current + delta;
    this.setSteeringSensitivity(nextVal);
    if (this.hud) {
      const pct = Math.round((this.playerPhysics ? this.playerPhysics.steerSensitivity : nextVal) * 100);
      this.hud.showToast(`STEERING SENSITIVITY: ${pct}%`);
    }
  }

  // Restore the saved quality; phones default to the lightweight 'mobile' level
  applySavedGraphicsQuality() {
    const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    let q = isTouch ? 'mobile' : 'ultra';
    try {
      const saved = localStorage.getItem('apex_graphics_quality');
      if (['ultra', 'high', 'medium', 'mobile'].includes(saved)) q = saved;
    } catch (e) {}
    this.setGraphicsQuality(q, false);
  }

  // persist: false when applying a default, so a device's own default isn't locked in
  setGraphicsQuality(q, persist = true) {
    this.graphicsQuality = q;
    if (persist) {
      try { localStorage.setItem('apex_graphics_quality', q); } catch (e) {}
    }
    document.querySelectorAll('.btn-quality').forEach(b => b.classList.toggle('selected', b.getAttribute('data-quality') === q));
    // Mobile drops the dozens of streetlight/tunnel lights (lamps still glow) along with shadows and bloom
    if (this.track && this.track.setLowPowerLighting) this.track.setLowPowerLighting(q === 'mobile');
    //            pixel ratio cap      shadow map  bloom/MSAA/blur  HDR sky  view dist
    const TIERS = {
      ultra:  { pixelRatio: 2.0,  shadows: 4096, post: true,  sky: '2k', far: 2800 },  // desktop default
      high:   { pixelRatio: 1.5,  shadows: 2048, post: true,  sky: '2k', far: 2650 },
      medium: { pixelRatio: 1.0,  shadows: 1024, post: false, sky: '1k', far: 2150 },
      mobile: { pixelRatio: 1.25, shadows: 0,    post: false, sky: '1k', far: 1600 }   // phone default
    };
    const tier = TIERS[q] || TIERS.ultra;
    if (this.camera && this.camera.far !== tier.far) {
      this.camera.far = tier.far;
      this.camera.updateProjectionMatrix();
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, tier.pixelRatio));
    this.renderer.shadowMap.enabled = tier.shadows > 0;
    if (this.environment) {
      if (tier.shadows > 0) this.environment.setShadowMapSize(tier.shadows);
      this.environment.setSkyResolution(tier.sky);
    }
    if (this.postprocessing) this.postprocessing.isEnabled = tier.post;
    // Detailed car models & track PBR/scenery assets: full detail on Ultra/High, light versions on Medium/Mobile
    const assetLod = (q === 'ultra' || q === 'high') ? 'hi' : 'lo';
    CarModel.setLod(assetLod);
    if (window.TrackAssets) window.TrackAssets.setLod(assetLod);
    if (this.track && this.track.setGraphicsQuality) this.track.setGraphicsQuality(q);
    // Shadow-map toggles need materials recompiled, and the composer must match the new pixel ratio
    this.scene.traverse(obj => {
      if (obj.material) {
        (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => { m.needsUpdate = true; });
      }
    });
    if (this.postprocessing) {
      this.postprocessing.setPixelRatio(this.renderer.getPixelRatio());
    }
  }

  // ---------------------------------------------------------------------------------------
  // Shader warm-up
  // The first time a material is drawn, its shader is compiled and the page freezes until the
  // graphics driver finishes: about 0.1 s each on Windows, and a race needs ~100 of them, so the
  // game used to lock up for 10-20 s while cars, sky and scenery arrived. New shaders are now
  // compiled in the background (renderer.compileAsync, which uses KHR_parallel_shader_compile)
  // and the game holds its frame until they are ready, so the menus never freeze.
  // A check runs whenever something is added to the scene, a light is switched, or the sky/fog or
  // graphics settings change. Outside a race it also runs every 2 s as a catch-all (e.g. a material
  // swapped in place); a full check costs ~7 ms on desktop, too much to repeat while racing.
  // ---------------------------------------------------------------------------------------
  initShaderWarmup() {
    this.warm = { version: 1, checkedVersion: 0, key: '', timer: 0, pending: false, since: 0, lights: [] };
    const warm = this.warm;
    const add = THREE.Object3D.prototype.add;
    THREE.Object3D.prototype.add = function (...objects) {
      warm.version++;
      return add.apply(this, objects);
    };
    const el = document.createElement('div');
    el.id = 'shader-warmup-status';
    el.textContent = 'Preparing graphics\u2026';
    el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;' +
      'padding:6px 14px;border-radius:14px;background:rgba(5,8,14,0.72);color:#cfe9ff;' +
      'font:600 13px/1.2 system-ui,sans-serif;letter-spacing:0.04em;pointer-events:none;display:none';
    document.body.appendChild(el);
    this.warm.el = el;
  }

  // Everything other than the materials themselves that changes which shaders are needed
  shaderStateKey() {
    const w = this.warm, sc = this.scene;
    let k = (sc.environment ? sc.environment.uuid : '-') + (sc.fog ? (sc.fog.isFogExp2 ? 'e' : 'f') : 'n') +
      (this.renderer.shadowMap.enabled ? 'S' : 's') + this.renderer.toneMapping +
      (this.postprocessing && this.postprocessing.sceneTarget() ? 'P' : 'p') + '|';
    for (let i = 0; i < w.lights.length; i++) {
      const l = w.lights[i];
      let o = l, root = l;
      for (; o; o = o.parent) { if (!o.visible) break; root = o; }
      if (!o && root === sc) k += l.castShadow ? l.type[0] + '*' : l.type[0];
    }
    return k;
  }

  // Returns true while new shaders are still compiling (the frame should not be drawn yet)
  updateShaderWarmup(dt) {
    const w = this.warm;
    if (!w) return false;
    if (w.pending) {
      if (performance.now() - w.since > 300) w.el.style.display = 'block';
      return true;
    }
    w.el.style.display = 'none';
    if (w.version !== w.checkedVersion) {
      w.lights.length = 0;
      this.scene.traverse(o => { if (o.isLight && !o.isAmbientLight && !o.isHemisphereLight) w.lights.push(o); });
    }
    const st = this.raceState && this.raceState.status;
    if (st !== 'RACING' && st !== 'FREEROAM') w.timer -= dt;
    const key = this.shaderStateKey();
    if (w.version === w.checkedVersion && key === w.key && w.timer > 0) return false;
    w.checkedVersion = w.version;
    w.key = key;
    w.timer = 2.0;

    const r = this.renderer;
    const before = r.info.programs.length;
    const prevTarget = r.getRenderTarget();
    r.setRenderTarget(this.postprocessing ? this.postprocessing.sceneTarget() : null);
    const ready = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(prevTarget);
    if (r.info.programs.length === before) return false; // nothing new to build

    w.pending = true;
    w.since = performance.now();
    const token = (w.token = (w.token || 0) + 1);
    const done = () => { if (w.token === token) w.pending = false; };
    ready.then(done);
    setTimeout(done, 20000); // never hold the game for long, whatever happens
    return true;
  }

  animate() {
    if (!this.isRunning) return;
    requestAnimationFrame(() => this.animate());

    this.timer.update();
    const dt = Math.min(0.045, this.timer.getDelta());

    // Hold the game (logic and drawing) while new shaders compile in the background
    if (this.updateShaderWarmup(dt)) return;

    // 1. Process Input
    window.Input.update();

    if (window.Input.consumeCameraToggle()) {
      this.toggleCamera();
    }
    if (window.Input.consumeResetCar()) {
      this.respawnPlayerOnTrack();
    }
    if (window.Input.consumeToggleSettings()) {
      const settingsModal = document.getElementById('settings-modal');
      if (settingsModal) settingsModal.classList.toggle('active');
    }
    if (window.Input.consumeToggleTrackModal()) {
      const trackModal = document.getElementById('race-select-modal');
      if (trackModal) trackModal.classList.toggle('active');
    }

    // 2. State & Race Updates
    this.updateCountdown(dt);
    this.updateRaceProgress(dt);

    // Allow instant launch if player hits gas/brake or starts steering
    // (pedals/keys only: tipping the phone in full-tilt mode must not jump the start)
    if (this.raceState.status === 'COUNTDOWN' && !this.isRaceSelectOpen() &&
        (window.Input.manualThrottle > 0 || window.Input.manualBrake > 0)) {
      this.raceState.status = 'RACING';
      const overlay = document.getElementById('countdown-overlay');
      if (overlay) overlay.style.display = 'none';
      if (window.Sound) window.Sound.playCountdownBeep(true);
    }

    const canDrive = (this.raceState.status === 'RACING' || this.raceState.status === 'FREEROAM');
    const effectiveInput = {
      steering: window.Input.steering,
      throttle: canDrive ? window.Input.throttle : 0,
      brake: canDrive ? window.Input.brake : 0,
      handbrake: window.Input.handbrake,
      nos: canDrive ? window.Input.nos : false
    };

    // 3. Step Vehicle Physics
    this.playerPhysics.step(dt, effectiveInput);

    // 4. Update AI Racers & Resolve Car-to-Car Collisions
    if (canDrive) {
      this.aiManager.update(dt, this.playerPhysics);
      // Re-clamp player to barriers and road surface elevation after any rival contact push
      this.playerPhysics.handleTrackAlignmentAndCollisions(dt, true);
    }

    // 5. Update 3D Visual Car Model (synced after all physics and collision resolution)
    this.playerCar.update(this.playerPhysics, dt);

    // 6. Update Audio Engine
    if (window.Sound) {
      window.Sound.keepAlive();
      window.Sound.update({
        rpm: this.playerPhysics.rpm,
        throttle: effectiveInput.throttle,
        speedKmh: this.playerPhysics.speedKmh,
        slip: Math.abs(this.playerPhysics.driftAngle),
        isNosActive: this.playerPhysics.isNosActive,
        gear: this.playerPhysics.currentGear
      });
    }

    // 7. Update Environment & Dynamic Weather Particles
    if (this.environment) {
      this.environment.update(dt, this.camera.position, this.playerPhysics.position);
    }

    // 8. Update Camera & Post-Processing
    this.updateCamera(dt);
    if (this.speedFx) {
      const pxScale = (window.innerHeight * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5));
      this.speedFx.update(dt, {
        physics: this.playerPhysics,
        track: this.track,
        camera: this.camera,
        cameraMode: this.cameraMode,
        isWet: !!(this.environment && this.environment.isRaining),
        pxScale
      });
    }
    if (this.track && this.track.update) {
      this.track.update(this.camera.position);
    }
    if (this.postprocessing) {
      this.postprocessing.update(this.playerPhysics.speedKmh, this.playerPhysics.isNosActive, this.cameraMode >= 1 && this.cameraMode <= 3);
    }

    // 9. Update HUD & Telemetry
    if (this.hud) {
      this.hud.update(this.playerPhysics, this.raceState, this.aiManager);
    }
    this.updateTiltMeter();

    // 10. Render Scene
    const tRender0 = this._perfState ? performance.now() : 0;
    if (this._perfState) {
      this.renderer.info.autoReset = false;
      this.renderer.info.reset();
    }
    if (this.postprocessing) {
      this.postprocessing.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (this._perfState) {
      this.renderer.info.autoReset = true;
      const now = performance.now();
      this._perfState.frames++;
      this._perfState.accMs += (now - tRender0);
      const wall = now - this._perfState.lastT;
      if (wall >= 450) {
        const fps = Math.round((this._perfState.frames * 1000) / wall);
        const cpuMs = (this._perfState.accMs / this._perfState.frames).toFixed(2);
        const info = this.renderer.info;
        const lod = window.TrackAssets ? TrackAssets.lod : 'n/a';
        this._perfState.el.textContent =
          `FPS:${fps} | cpuRender:${cpuMs}ms | calls:${info.render.calls} | tris:${info.render.triangles} | tex:${info.memory.textures} | lod:${lod} | q:${this.graphicsQuality}`;
        this._perfState.frames = 0;
        this._perfState.accMs = 0;
        this._perfState.lastT = now;
      }
    }
  }
}

// Bootstrap on DOMContentLoaded
window.addEventListener('DOMContentLoaded', () => {
  window.Game = new GameEngine();
  window.Game.init();
});
