/**
 * Antigravity Apex - Car models
 * Detailed glTF cars (built by tools/process_car.py from the models credited in CREDITS.md), with the
 * original procedural hypercar as the "Apex Concept" option and as the stand-in while a model loads.
 */

// The physics position sits this far above the road surface. Everything visual hangs from a root
// group lowered by this amount, so tyres touch the road (the procedural car used to float 38 cm up).
const CAR_RIDE_OFFSET = 0.38;

// Detailed models: <file>.glb for desktop, <file>_lo.glb for phones.
// mounts: in-car camera positions in car space (x left, y up from the ground, z forward)
const CAR_MODELS = {
  porsche911: {
    file: 'porsche911',
    label: 'GT Coupe',
    taillight: { base: 1.0, brake: 4.0 },
    mounts: { cockpit: [0.36, 1.04, -0.05], hood: [0.0, 1.08, 0.55], bumper: [0.0, 0.36, 2.3] },
    // Cabin interior for the cockpit view (the source model has none): windscreen base, dashboard
    // rear edge, half the cabin width, floor height (car space, metres)
    cabin: { screenY: 0.86, screenZ: 0.78, dashY: 0.80, dashZ: 0.45, halfWidth: 0.66, floorY: 0.22 }
  },
  bmw_e30: {
    file: 'bmw_e30',
    label: 'Touring Classic',
    // The source lights were white behind a red see-through lens; plain glass loses the red, so tint the glow
    taillight: { color: 0xff1a10, base: 0.8, brake: 4.0 },
    mounts: { cockpit: [0.36, 1.18, -0.28], hood: [0.0, 1.16, 0.6], bumper: [0.0, 0.4, 2.28] },
    // The model's own (blacked-out) dashboard peaks at about 0.97 m; the fitted one sits over it
    cabin: { screenY: 0.89, screenZ: 0.81, dashY: 0.97, dashZ: 0.30, halfWidth: 0.62, floorY: 0.25 }
  },
  s2000: {
    file: 's2000',
    label: 'Sport Roadster',
    // Plain red lenses with no glow of their own
    taillight: { color: 0xff1a10, base: 0.7, brake: 4.0 },
    // Open-top, left-hand drive; the model's own dashboard, wheel and seats serve the cockpit view
    mounts: { cockpit: [0.36, 1.03, -0.42], hood: [0.0, 0.98, 0.6], bumper: [0.0, 0.34, 2.02] }
  },
  rx7: {
    file: 'rx7',
    label: 'Rotary Coupe',
    taillight: { base: 0.6, brake: 3.5 },
    // Right-hand drive. The source has no cabin behind its blacked-out glass, so the fitted one is used
    mounts: { cockpit: [-0.36, 1.03, -0.32], hood: [0.0, 1.0, 0.75], bumper: [0.0, 0.36, 2.06] },
    cabin: { screenY: 0.84, screenZ: 0.62, dashY: 0.88, dashZ: 0.28, halfWidth: 0.64, floorY: 0.24 }
  },
  r34: {
    file: 'r34',
    label: 'Twin-Turbo GT',
    taillight: { color: 0xff1a10, base: 0.8, brake: 4.0 },
    // Right-hand drive, with the model's own dashboard, roll cage and seats
    mounts: { cockpit: [-0.36, 1.1, -0.18], hood: [0.0, 1.1, 0.75], bumper: [0.0, 0.38, 2.3] }
  }
};
const CAR_CONCEPT = 'concept'; // the procedural car

class CarModel {
  // Shared, cached model loading: every car of a type reuses one download and one set of geometry
  static lod = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 'lo' : 'hi';
  static instances = new Set();
  static cache = new Map();
  static loader = null;
  static worldUp = new THREE.Vector3(0, 1, 0);
  static tilt = new THREE.Quaternion();

  static loadSource(id, lod) {
    const key = `${id}_${lod}`;
    if (!this.cache.has(key)) {
      if (!this.loader) {
        const draco = new THREE.DRACOLoader();
        draco.setDecoderPath('vendor/three-r187/addons/libs/draco/gltf/');
        this.loader = new THREE.GLTFLoader();
        this.loader.setDRACOLoader(draco);
      }
      const file = CAR_MODELS[id].file + (lod === 'lo' ? '_lo' : '');
      this.cache.set(key, this.loader.loadAsync(`assets/cars/${file}.glb`).then(gltf => {
        gltf.scene.traverse(o => {
          o.userData.sharedModel = true;
          // Single-sided panels vanish when seen from inside the cabin (the roof, door cards)
          if (o.isMesh) o.material.side = THREE.DoubleSide;
        });
        return gltf.scene;
      }));
    }
    return this.cache.get(key);
  }

  // Graphics quality changed: swap every car to the matching level of detail
  static setLod(lod) {
    if (lod === this.lod) return;
    this.lod = lod;
    this.instances.forEach(car => car.setModel(car.modelId));
  }

  constructor(options = {}) {
    this.scene = options.scene;
    this.isPlayer = options.isPlayer !== false;
    this.primaryColor = options.primaryColor || 0xd40b1e; // Default Rosso Corsa
    this.accentColor = options.accentColor || 0x111111; // Carbon black

    this.group = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.wheels = []; // [FL, FR, RL, RR]
    this.brakeDiscs = [];
    this.headlights = [];
    this.volumetricCones = [];
    this.taillightMeshes = [];
    this.exhaustFlames = [];

    // Animated components
    this.steeringWheel = null;
    this.activeRearWing = null;
    this.leftHeadlightSpot = null;
    this.rightHeadlightSpot = null;

    // Materials dictionary for dynamic styling
    this.materials = {};

    this.buildMaterials();
    this.buildCar();

    // Lower everything to road level (see CAR_RIDE_OFFSET)
    this.root = new THREE.Group();
    this.root.position.y = -CAR_RIDE_OFFSET;
    [...this.group.children].forEach(child => this.root.add(child));
    this.group.add(this.root);
    this.proceduralWheels = this.wheels;

    if (this.scene) {
      this.scene.add(this.group);
    }

    CarModel.instances.add(this);
    this.setModel(options.modelId || CAR_CONCEPT);
  }

  // Show a detailed model (or the procedural concept car). Loads in the background; the current
  // look stays until the model is ready.
  setModel(id) {
    this.modelId = CAR_MODELS[id] ? id : CAR_CONCEPT;
    const request = (this.modelRequest = (this.modelRequest || 0) + 1);
    if (this.modelId === CAR_CONCEPT) {
      this.showProcedural(true);
      this.removeModel();
      this.cameraMounts = null;
      return;
    }
    CarModel.loadSource(this.modelId, CarModel.lod)
      .then(src => {
        if (this.disposed || request !== this.modelRequest) return;
        this.applyModel(src.clone(true));
      })
      .catch(err => console.warn(`Car model ${this.modelId} failed to load; keeping the concept car.`, err));
  }

  applyModel(model) {
    this.removeModel();
    this.showProcedural(false);
    const cfg = CAR_MODELS[this.modelId];
    this.cameraMounts = cfg.mounts;

    // Per-car materials: paint (recoloured per car) and taillights (brake-light glow per car)
    const srcPaint = (() => { let m = null; model.traverse(o => { if (o.isMesh && o.material.name === 'paint') m = o.material; }); return m; })();
    this.modelPaint = new THREE.MeshPhysicalMaterial({
      name: 'paint',
      color: this.primaryColor,
      metalness: srcPaint ? srcPaint.metalness : 0.6,
      roughness: srcPaint ? Math.min(srcPaint.roughness, 0.45) : 0.3,
      metalnessMap: srcPaint ? srcPaint.metalnessMap : null,
      roughnessMap: srcPaint ? srcPaint.roughnessMap : null,
      aoMap: srcPaint ? srcPaint.aoMap : null,
      normalMap: srcPaint ? srcPaint.normalMap : null,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });
    this.modelTaillights = [];
    this.modelGlass = [];
    const castShadows = CarModel.lod === 'hi';
    model.traverse(o => {
      if (!o.isMesh) return;
      if (/window|glass/i.test(o.material.name)) this.modelGlass.push(o);
      o.castShadow = castShadows;
      o.receiveShadow = castShadows;
      if (o.material.name === 'paint') {
        o.material = this.modelPaint;
      } else if (o.material.name === 'taillight') {
        o.material = o.material.clone();
        if (cfg.taillight.color) o.material.emissive.setHex(cfg.taillight.color);
        o.material.userData.baseEmissive = cfg.taillight.base;
        o.material.userData.brakeEmissive = cfg.taillight.brake;
        this.modelTaillights.push(o.material);
      }
    });

    // Body pitches and rolls with the chassis; wheels hang from the lowered root and steer/spin
    const body = model.getObjectByName('body');
    if (body) this.chassisGroup.add(body);
    this.modelParts = body ? [body] : [];
    this.wheels = [];
    ['FL', 'FR', 'RL', 'RR'].forEach(key => {
      const pivot = model.getObjectByName(`wheel_${key}`);
      const spin = model.getObjectByName(`wheel_${key}_spin`);
      if (!pivot || !spin) return;
      this.root.add(pivot);
      this.modelParts.push(pivot);
      this.wheels.push({ assembly: pivot, spinGroup: spin, isFront: key[0] === 'F', isLeft: key[1] === 'L' });
    });

    if (this.isPlayer && cfg.cabin) this.buildModelCabin(cfg);
  }

  // Dashboard, instrument binnacle with live gauges, steering wheel, console and door tops, shown
  // only in the cockpit view. Sized from the model's driver's eye and windscreen base.
  buildModelCabin(cfg) {
    const c = cfg.cabin;
    const [ex, ey, ez] = cfg.mounts.cockpit;
    const kit = new THREE.Group();
    kit.visible = false;
    const mats = {
      dash: new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.85 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.55, metalness: 0.2 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.3, metalness: 1.0 }),
      grip: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
      stripe: new THREE.MeshStandardMaterial({ color: 0xffb000, roughness: 0.6, emissive: 0x332200 })
    };

    // Dashboard: side profile (z, y) extruded across the cabin
    const profile = [
      [c.screenZ + 0.06, c.screenY - 0.03],   // tucked under the windscreen
      [c.dashZ + 0.12, c.dashY + 0.01],      // gently crowned top
      [c.dashZ, c.dashY - 0.02],             // rounded rear lip
      [c.dashZ + 0.03, c.dashY - 0.2],       // fascia
      [c.dashZ + 0.18, c.floorY + 0.3],      // knee room
      [c.screenZ + 0.06, c.floorY + 0.3]
    ];
    // Shape x = -z so that rotating the extrusion +90 deg about Y lays it along the car's X axis
    const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
    const dashGeo = new THREE.ExtrudeGeometry(shape, { depth: c.halfWidth * 2, bevelEnabled: false });
    dashGeo.rotateY(Math.PI / 2);
    dashGeo.translate(-c.halfWidth, 0, 0);
    kit.add(new THREE.Mesh(dashGeo, mats.dash));

    // Brushed-metal trim strip along the fascia
    const strip = new THREE.Mesh(new THREE.BoxGeometry(c.halfWidth * 2 - 0.1, 0.018, 0.01), mats.metal);
    strip.position.set(0, c.dashY - 0.09, c.dashZ + 0.01);
    kit.add(strip);

    // Instrument binnacle on top of the dashboard, seen over the steering wheel rim
    const gaugeY = c.dashY + 0.07, gaugeZ = c.dashZ + 0.08;
    const cowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.13, 24, 1, true, Math.PI * 0.62, Math.PI * 0.76), mats.trim.clone());
    cowl.material.side = THREE.DoubleSide;
    cowl.rotation.x = Math.PI / 2; // axis along the car, arc on top
    cowl.scale.set(1, 1, 0.95);
    cowl.position.set(ex, gaugeY - 0.065, gaugeZ - 0.03);
    kit.add(cowl);
    // Pod body behind the dial face, filling down into the dashboard
    const cowlBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.18), mats.trim);
    cowlBase.position.set(ex, gaugeY - 0.04, gaugeZ + 0.11);
    kit.add(cowlBase);

    this.gaugeCanvas = document.createElement('canvas');
    this.gaugeCanvas.width = 512;
    this.gaugeCanvas.height = 256;
    this.gaugeTexture = new THREE.CanvasTexture(this.gaugeCanvas);
    this.gaugeTexture.colorSpace = THREE.SRGBColorSpace;
    this.gaugeTexture.anisotropy = 4;
    const gaugeMat = new THREE.MeshStandardMaterial({
      color: 0x000000, map: this.gaugeTexture, transparent: true, alphaTest: 0.05, // round dials, no backing plate
      emissive: 0xffffff, emissiveMap: this.gaugeTexture, emissiveIntensity: 1.1, roughness: 0.4
    });
    const gauges = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.135), gaugeMat);
    gauges.position.set(ex, gaugeY, gaugeZ);
    gauges.rotation.set(-0.2, Math.PI, 0, 'YXZ'); // face the driver, leaning back
    kit.add(gauges);
    mats.gauges = gaugeMat;

    // Steering wheel on its column; the inner group turns with the steering
    const wheel = new THREE.Group();
    wheel.position.set(ex, ey - 0.37, ez + 0.43);
    wheel.rotation.x = 0.42; // face tilted up toward the driver
    const turn = new THREE.Group();
    turn.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 10, 40), mats.grip));
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.042), mats.stripe);
    top.position.y = 0.17;
    turn.add(top);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 20), mats.trim);
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.03;
    turn.add(hub);
    [[0.11, 0.0, 0.0], [-0.11, 0.0, 0.0], [0.0, -0.1, Math.PI / 2]].forEach(([x, y, rz]) => {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.014), mats.metal);
      spoke.position.set(x, y, 0.02);
      spoke.rotation.z = rz;
      turn.add(spoke);
    });
    wheel.add(turn);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 12), mats.trim);
    column.rotation.x = Math.PI / 2;
    column.position.z = 0.2;
    wheel.add(column);
    kit.add(wheel);
    this.cabinWheel = turn;

    // Centre console with a gear lever
    const consoleTop = c.dashY - 0.26;
    const consoleLen = c.dashZ + 0.1 - (ez - 0.45);
    const cons = new THREE.Mesh(new THREE.BoxGeometry(0.26, consoleTop - c.floorY, consoleLen), mats.trim);
    cons.position.set(0, (consoleTop + c.floorY) / 2, c.dashZ + 0.1 - consoleLen / 2);
    kit.add(cons);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 8), mats.metal);
    lever.position.set(0, consoleTop + 0.08, ez + 0.12);
    kit.add(lever);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mats.grip);
    knob.position.set(0, consoleTop + 0.17, ez + 0.12);
    kit.add(knob);

    // Door tops (window sills) on both sides
    [1, -1].forEach(side => {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, c.dashZ - ez + 0.9), mats.dash);
      sill.position.set(side * (c.halfWidth - 0.03), c.screenY - 0.05, (c.dashZ + ez - 0.9) / 2 + 0.05);
      kit.add(sill);
    });

    this.cabin = kit;
    this.cabinMaterials = Object.values(mats);
    this.chassisGroup.add(kit);
    this.gaugeTimer = 0;
    this.drawGauges(0, 0, 'N', 8600);
  }

  removeModelCabin() {
    if (!this.cabin) return;
    this.cabin.parent && this.cabin.parent.remove(this.cabin);
    this.cabin.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isMesh && o.material !== undefined && !this.cabinMaterials.includes(o.material)) o.material.dispose(); });
    this.cabinMaterials.forEach(m => m.dispose());
    if (this.gaugeTexture) this.gaugeTexture.dispose();
    this.cabin = null;
    this.cabinWheel = null;
    this.gaugeTexture = null;
  }

  // Rev counter (left) and speedometer (right), backlit like a real cluster
  drawGauges(rpm, speedKmh, gear, redline) {
    const g = this.gaugeCanvas.getContext('2d');
    const W = this.gaugeCanvas.width, H = this.gaugeCanvas.height;
    g.clearRect(0, 0, W, H);
    const dial = (cx, value, max, step, label, redFrom) => {
      const cy = 128, r = 108;
      g.fillStyle = '#07080b';
      g.beginPath(); g.arc(cx, cy, r + 16, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#7d828c';
      g.lineWidth = 5;
      g.beginPath(); g.arc(cx, cy, r + 14, 0, Math.PI * 2); g.stroke();
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      const ang = v => a0 + (a1 - a0) * Math.min(1, Math.max(0, v / max));
      g.lineWidth = 6;
      g.strokeStyle = '#2a2e36';
      g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
      if (redFrom) {
        g.strokeStyle = '#ff2a2a';
        g.beginPath(); g.arc(cx, cy, r, ang(redFrom), a1); g.stroke();
      }
      g.fillStyle = '#e8ecf2';
      g.font = 'bold 22px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let v = 0; v <= max + 1e-6; v += step) {
        const a = ang(v);
        g.strokeStyle = redFrom && v >= redFrom ? '#ff2a2a' : '#e8ecf2';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
        g.lineTo(cx + Math.cos(a) * (r - 18), cy + Math.sin(a) * (r - 18));
        g.stroke();
        g.fillText(label(v), cx + Math.cos(a) * (r - 38), cy + Math.sin(a) * (r - 38));
      }
      const a = ang(value);
      g.strokeStyle = '#ff5a1f';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(cx - Math.cos(a) * 14, cy - Math.sin(a) * 14);
      g.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
      g.stroke();
      g.fillStyle = '#1a1d22';
      g.beginPath(); g.arc(cx, cy, 14, 0, Math.PI * 2); g.fill();
    };
    dial(128, rpm, 9000, 1000, v => String(v / 1000), redline);
    dial(384, speedKmh, 340, 40, v => String(v), 0);
    g.fillStyle = gear === 'R' ? '#ff4444' : '#00ffcc';
    g.font = 'bold 46px sans-serif';
    g.fillText(gear, 128, 196);
    g.fillStyle = '#e8ecf2';
    g.font = 'bold 34px sans-serif';
    g.fillText(String(Math.round(speedKmh)), 384, 196);
    this.gaugeTexture.needsUpdate = true;
  }

  // Cockpit view: the tinted windows (dark so they look right from outside) would black out the
  // driver's view, so the player's own glass is hidden while looking out from inside
  setCockpitView(inCockpit) {
    (this.modelGlass || []).forEach(o => { o.visible = !inCockpit; });
    if (this.cabin) this.cabin.visible = inCockpit;
  }

  removeModel() {
    this.removeModelCabin();
    (this.modelParts || []).forEach(part => part.parent && part.parent.remove(part));
    this.modelParts = [];
    if (this.modelPaint) this.modelPaint.dispose();
    (this.modelTaillights || []).forEach(m => m.dispose());
    this.modelPaint = null;
    this.modelTaillights = [];
    this.wheels = this.proceduralWheels;
  }

  // The procedural body and wheels; exhaust flames and headlights stay with every model
  showProcedural(visible) {
    this.chassisGroup.children.forEach(o => {
      if (o.isLight || this.exhaustFlames.includes(o) || (this.modelParts || []).includes(o)) return;
      o.visible = visible;
    });
    (this.proceduralWheels || []).forEach(w => { w.assembly.visible = visible; });
  }

  dispose() {
    this.disposed = true;
    this.removeModelCabin();
    CarModel.instances.delete(this);
    if (this.modelPaint) this.modelPaint.dispose();
    (this.modelTaillights || []).forEach(m => m.dispose());
    if (this.group && this.scene) {
      this.scene.remove(this.group);
      this.group.traverse(child => {
        if (child.userData.sharedModel) return; // geometry/materials shared with other cars
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
    }
  }

  buildMaterials() {
    // 1. Procedural Carbon Fiber Texture
    const carbonCanvas = document.createElement('canvas');
    carbonCanvas.width = 64;
    carbonCanvas.height = 64;
    const ctx = carbonCanvas.getContext('2d');
    ctx.fillStyle = '#181818';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#282828';
    for (let x = 0; x < 64; x += 8) {
      for (let y = 0; y < 64; y += 8) {
        if ((x + y) % 16 === 0) {
          ctx.fillRect(x, y, 8, 8);
        }
      }
    }
    const carbonTex = new THREE.CanvasTexture(carbonCanvas);
    carbonTex.colorSpace = THREE.SRGBColorSpace;
    carbonTex.wrapS = THREE.RepeatWrapping;
    carbonTex.wrapT = THREE.RepeatWrapping;
    carbonTex.repeat.set(12, 12);

    // 2. Procedural Tire Tread Texture
    const tireCanvas = document.createElement('canvas');
    tireCanvas.width = 128;
    tireCanvas.height = 128;
    const tctx = tireCanvas.getContext('2d');
    tctx.fillStyle = '#1c1c1e';
    tctx.fillRect(0, 0, 128, 128);
    tctx.strokeStyle = '#0e0e10';
    tctx.lineWidth = 6;
    for (let y = 10; y < 128; y += 24) {
      tctx.beginPath();
      tctx.moveTo(0, y);
      tctx.lineTo(128, y);
      tctx.stroke();
    }
    const tireTex = new THREE.CanvasTexture(tireCanvas);
    tireTex.colorSpace = THREE.SRGBColorSpace;
    tireTex.wrapS = THREE.RepeatWrapping;
    tireTex.wrapT = THREE.RepeatWrapping;
    tireTex.repeat.set(1, 4);

    // PBR Clearcoat Automotive Body Paint
    this.materials.bodyPaint = new THREE.MeshPhysicalMaterial({
      color: this.primaryColor,
      metalness: 0.85,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.95
    });

    // Carbon Fiber Aero Material
    this.materials.carbonFiber = new THREE.MeshStandardMaterial({
      map: carbonTex,
      color: 0x222222,
      metalness: 0.4,
      roughness: 0.35
    });

    // Automotive Glass (Tinted Windshield & Canopy)
    this.materials.glass = new THREE.MeshPhysicalMaterial({
      color: 0x081018,
      metalness: 0.2,
      roughness: 0.05,
      transmission: 0.75,
      transparent: true,
      opacity: 0.45,
      reflectivity: 0.95
    });

    // Dark Interior Cockpit
    this.materials.interior = new THREE.MeshStandardMaterial({
      color: 0x141416,
      roughness: 0.85,
      metalness: 0.1
    });

    // Alloy Wheel Rims
    this.materials.alloyRims = new THREE.MeshStandardMaterial({
      color: 0xd8d8dd,
      metalness: 0.92,
      roughness: 0.22
    });

    // Rubber Tires
    this.materials.tireRubber = new THREE.MeshStandardMaterial({
      map: tireTex,
      color: 0x18181a,
      roughness: 0.85,
      metalness: 0.08
    });

    // Ventilated Brake Discs (with dynamic emissive glow)
    this.materials.brakeDisc = new THREE.MeshStandardMaterial({
      color: 0x666666,
      metalness: 0.9,
      roughness: 0.3,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0.0
    });

    // Brake Calipers (Brembo Racing Yellow/Red)
    this.materials.brakeCaliper = new THREE.MeshStandardMaterial({
      color: 0xffcc00,
      metalness: 0.6,
      roughness: 0.3
    });

    // Projector LED Headlights
    this.materials.headlightLens = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xe0f4ff),
      emissiveIntensity: 3.0,
      roughness: 0.1
    });

    // LED Taillights (Neon Red)
    this.materials.taillightLens = new THREE.MeshStandardMaterial({
      color: 0x200002,
      emissive: new THREE.Color(0xff0a24),
      emissiveIntensity: 3.5,
      roughness: 0.1
    });

    // Exhaust Pipe Metal
    this.materials.exhaustMetal = new THREE.MeshStandardMaterial({
      color: 0x444450,
      metalness: 0.95,
      roughness: 0.15
    });

    // Exhaust Jet Flame Material
    this.materials.exhaustFlame = new THREE.MeshBasicMaterial({
      color: 0x00d4ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending
    });
  }

  setPaintColor(hexColor) {
    this.primaryColor = hexColor;
    if (this.materials.bodyPaint) {
      this.materials.bodyPaint.color.setHex(hexColor);
    }
    if (this.modelPaint) {
      this.modelPaint.color.setHex(hexColor);
    }
  }

  buildCar() {
    this.group.add(this.chassisGroup);

    // 1. Lower Chassis & Aerodynamic Floorpan
    const floorGeo = new THREE.BoxGeometry(1.82, 0.12, 4.3);
    const floorMesh = new THREE.Mesh(floorGeo, this.materials.carbonFiber);
    floorMesh.position.set(0, 0.14, 0);
    floorMesh.castShadow = true;
    floorMesh.receiveShadow = true;
    this.chassisGroup.add(floorMesh);

    // 2. Sculpted Main Monocoque Body
    this.buildBodywork();

    // 3. Cabin & Glass Canopy
    this.buildCabin();

    // 4. Cockpit Interior & Steering Wheel
    this.buildInterior();

    // 5. Aerodynamic Elements: Front Splitter, Rear Diffuser, Active Wing
    this.buildAero();

    // 6. Projector Headlights & Taillights
    this.buildLighting();

    // 7. Quad Exhaust & Flame FX
    this.buildExhaust();

    // 8. 4 Independent High-Fidelity Wheels & Brakes
    this.buildWheels();
  }

  buildBodywork() {
    // Central Main Torso
    const torsoGeo = new THREE.BoxGeometry(1.78, 0.52, 2.6);
    const torsoMesh = new THREE.Mesh(torsoGeo, this.materials.bodyPaint);
    torsoMesh.position.set(0, 0.42, -0.1);
    torsoMesh.castShadow = true;
    this.chassisGroup.add(torsoMesh);

    // Sloping Front Hood (Nose cone)
    // Square the 4-sided pyramid about its own axis first, then tip it forward.
    // (Rotating Y after X swung the nose 45 deg sideways, leaving a fin sticking out the right.)
    const hoodGeo = new THREE.ConeGeometry(0.9, 1.4, 4);
    hoodGeo.rotateY(Math.PI * 0.25);
    hoodGeo.rotateX(Math.PI * 0.5);
    hoodGeo.scale(1.4, 0.36, 1.0); // half-width 0.89, flush with the torso sides
    const hoodMesh = new THREE.Mesh(hoodGeo, this.materials.bodyPaint);
    hoodMesh.position.set(0, 0.38, 1.6);
    hoodMesh.castShadow = true;
    this.chassisGroup.add(hoodMesh);

    // Sculpted Hood Heat Extraction Vents
    const ventGeo = new THREE.BoxGeometry(0.45, 0.04, 0.6);
    const ventLeft = new THREE.Mesh(ventGeo, this.materials.carbonFiber);
    ventLeft.position.set(-0.42, 0.53, 1.35);
    ventLeft.rotation.x = -0.15;
    const ventRight = ventLeft.clone();
    ventRight.position.x = 0.42;
    this.chassisGroup.add(ventLeft, ventRight);

    // Flared Front Fenders (Left and Right)
    const fenderGeo = new THREE.BoxGeometry(0.24, 0.46, 1.1);
    const fFenderL = new THREE.Mesh(fenderGeo, this.materials.bodyPaint);
    fFenderL.position.set(-0.84, 0.44, 1.3);
    fFenderL.castShadow = true;
    const fFenderR = fFenderL.clone();
    fFenderR.position.x = 0.84;
    this.chassisGroup.add(fFenderL, fFenderR);

    // Flared Muscular Rear Fenders (Haunches)
    const rFenderGeo = new THREE.BoxGeometry(0.28, 0.56, 1.3);
    const rFenderL = new THREE.Mesh(rFenderGeo, this.materials.bodyPaint);
    rFenderL.position.set(-0.88, 0.5, -1.35);
    rFenderL.castShadow = true;
    const rFenderR = rFenderL.clone();
    rFenderR.position.x = 0.88;
    this.chassisGroup.add(rFenderL, rFenderR);

    // Aerodynamic Side Skirts with Air Intakes
    const skirtGeo = new THREE.BoxGeometry(0.18, 0.22, 1.7);
    const skirtL = new THREE.Mesh(skirtGeo, this.materials.carbonFiber);
    skirtL.position.set(-0.89, 0.2, -0.05);
    const skirtR = skirtL.clone();
    skirtR.position.x = 0.89;
    this.chassisGroup.add(skirtL, skirtR);
  }

  buildCabin() {
    // Teardrop Glass Canopy
    const cabinGeo = new THREE.BoxGeometry(1.3, 0.44, 1.8);
    // Skew vertices slightly for aerodynamic rake
    const cabinMesh = new THREE.Mesh(cabinGeo, this.materials.glass);
    cabinMesh.position.set(0, 0.82, -0.15);
    cabinMesh.castShadow = true;
    this.chassisGroup.add(cabinMesh);

    // Carbon Fiber Roof Strip & Scoop. The front edge (windscreen header) sits just above and ahead
    // of the driver's head so it stays out of the cockpit camera's view.
    const roofGeo = new THREE.BoxGeometry(1.0, 0.08, 0.9);
    const roofMesh = new THREE.Mesh(roofGeo, this.materials.carbonFiber);
    roofMesh.position.set(0, 1.05, -0.5);
    roofMesh.castShadow = true;
    this.chassisGroup.add(roofMesh);

    // A-Pillars, raked from the scuttle (z 0.65, y 0.62) back to the roof header (z -0.05, y 1.03)
    const pillarGeo = new THREE.BoxGeometry(0.06, 0.81, 0.06);
    const pillarFL = new THREE.Mesh(pillarGeo, this.materials.carbonFiber);
    pillarFL.position.set(-0.6, 0.825, 0.3);
    pillarFL.rotation.x = -1.04;
    const pillarFR = pillarFL.clone();
    pillarFR.position.x = 0.6;
    this.chassisGroup.add(pillarFL, pillarFR);

    // Side Mirrors with Reflective Glass
    const mirrorStemGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.16);
    const mirrorBodyGeo = new THREE.BoxGeometry(0.18, 0.08, 0.1);

    const mirrorL = new THREE.Group();
    const stemL = new THREE.Mesh(mirrorStemGeo, this.materials.carbonFiber);
    stemL.rotation.z = Math.PI * 0.35;
    const mBodyL = new THREE.Mesh(mirrorBodyGeo, this.materials.bodyPaint);
    mBodyL.position.set(-0.12, 0.06, 0);
    mirrorL.add(stemL, mBodyL);
    mirrorL.position.set(-0.76, 0.72, 0.55);

    const mirrorR = mirrorL.clone();
    mirrorR.position.x = 0.76;
    mirrorR.scale.x = -1;
    this.chassisGroup.add(mirrorL, mirrorR);
  }

  buildInterior() {
    // Low dark dashboard (top at y 0.72, well below the cockpit camera's eye line at 0.86)
    const dashGeo = new THREE.BoxGeometry(1.15, 0.12, 0.42);
    const dashMesh = new THREE.Mesh(dashGeo, this.materials.interior);
    dashMesh.position.set(0, 0.66, 0.43);
    this.chassisGroup.add(dashMesh);

    // Digital Instrument Cluster glowing screen, angled up toward the driver
    const screenGeo = new THREE.PlaneGeometry(0.26, 0.09);
    const screenMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(-0.32, 0.745, 0.3);
    screenMesh.rotation.x = -0.6;
    screenMesh.rotation.y = Math.PI;
    this.chassisGroup.add(screenMesh);

    // Formula-Style Racing Steering Wheel
    const wheelGroup = new THREE.Group();
    const rimGeo = new THREE.TorusGeometry(0.14, 0.022, 8, 20);
    const rimMesh = new THREE.Mesh(rimGeo, this.materials.carbonFiber);
    const centerGeo = new THREE.BoxGeometry(0.1, 0.06, 0.02);
    const centerMesh = new THREE.Mesh(centerGeo, this.materials.interior);
    wheelGroup.add(rimMesh, centerMesh);
    wheelGroup.position.set(-0.32, 0.64, 0.12); // rim top sits below the driver's sight line
    wheelGroup.rotation.x = 0.35;
    this.steeringWheel = wheelGroup;
    this.chassisGroup.add(wheelGroup);

    // Racing Bucket Seats (Driver & Passenger)
    const seatGeo = new THREE.BoxGeometry(0.42, 0.55, 0.4);
    const seatDriver = new THREE.Mesh(seatGeo, this.materials.interior);
    seatDriver.position.set(-0.32, 0.52, -0.18);
    const seatPassenger = seatDriver.clone();
    seatPassenger.position.x = 0.32;
    this.chassisGroup.add(seatDriver, seatPassenger);
  }

  buildAero() {
    // 1. Low Front Carbon Splitter
    const splitterGeo = new THREE.BoxGeometry(1.9, 0.05, 0.6);
    const splitter = new THREE.Mesh(splitterGeo, this.materials.carbonFiber);
    splitter.position.set(0, 0.08, 2.1);
    splitter.castShadow = true;

    // Splitter Endplates
    const endplateGeo = new THREE.BoxGeometry(0.04, 0.16, 0.4);
    const endplateL = new THREE.Mesh(endplateGeo, this.materials.carbonFiber);
    endplateL.position.set(-0.95, 0.14, 2.1);
    const endplateR = endplateL.clone();
    endplateR.position.x = 0.95;
    this.chassisGroup.add(splitter, endplateL, endplateR);

    // 2. Rear Aerodynamic Diffuser with 6 Vertical Strakes
    const diffuserGeo = new THREE.BoxGeometry(1.8, 0.12, 0.7);
    const diffuser = new THREE.Mesh(diffuserGeo, this.materials.carbonFiber);
    diffuser.position.set(0, 0.16, -2.1);
    diffuser.rotation.x = -0.15;
    this.chassisGroup.add(diffuser);

    for (let i = -2; i <= 2; i++) {
      const strakeGeo = new THREE.BoxGeometry(0.03, 0.15, 0.65);
      const strake = new THREE.Mesh(strakeGeo, this.materials.carbonFiber);
      strake.position.set(i * 0.32, 0.16, -2.1);
      strake.rotation.x = -0.15;
      this.chassisGroup.add(strake);
    }

    // 3. Active Rear Aerodynamic Wing
    const wingGroup = new THREE.Group();
    const wingBladeGeo = new THREE.BoxGeometry(1.95, 0.04, 0.42);
    const wingBlade = new THREE.Mesh(wingBladeGeo, this.materials.carbonFiber);
    wingBlade.castShadow = true;

    // Wing Swan-neck Pylons
    const pylonGeo = new THREE.BoxGeometry(0.04, 0.38, 0.16);
    const pylonL = new THREE.Mesh(pylonGeo, this.materials.carbonFiber);
    pylonL.position.set(-0.55, -0.15, 0);
    pylonL.rotation.x = -0.2;
    const pylonR = pylonL.clone();
    pylonR.position.x = 0.55;
    wingGroup.add(wingBlade, pylonL, pylonR);

    wingGroup.position.set(0, 0.88, -1.95);
    this.activeRearWing = wingGroup;
    this.chassisGroup.add(wingGroup);
  }

  buildLighting() {
    // Projector Matrix LED Headlights (Left & Right)
    const headGeo = new THREE.BoxGeometry(0.38, 0.08, 0.15);
    const headL = new THREE.Mesh(headGeo, this.materials.headlightLens);
    headL.position.set(-0.65, 0.46, 2.05);
    headL.rotation.y = -0.2;

    const headR = new THREE.Mesh(headGeo, this.materials.headlightLens);
    headR.position.set(0.65, 0.46, 2.05);
    headR.rotation.y = 0.2;
    this.chassisGroup.add(headL, headR);

    // Three.js Real Spotlights casting onto the road (Player car only)
    if (this.isPlayer) {
      // Narrow, bright beams aimed far down the road (candela, physical falloff). The old wide 32 deg
      // cone lit the road right under the bumper: a blinding pool in the hood and bumper views, and
      // little light further out.
      this.leftHeadlightSpot = new THREE.SpotLight(0xffffff, 8000, 150, THREE.MathUtils.degToRad(8), 0.8, 2);
      this.leftHeadlightSpot.position.set(-0.65, 0.46, 2.1);
      const targetL = new THREE.Object3D();
      targetL.position.set(-0.55, 0.2, 60);
      this.chassisGroup.add(targetL);
      this.leftHeadlightSpot.target = targetL;
      this.chassisGroup.add(this.leftHeadlightSpot);

      this.rightHeadlightSpot = new THREE.SpotLight(0xffffff, 8000, 150, THREE.MathUtils.degToRad(8), 0.8, 2);
      this.rightHeadlightSpot.position.set(0.65, 0.46, 2.1);
      const targetR = new THREE.Object3D();
      targetR.position.set(0.55, 0.2, 60);
      this.chassisGroup.add(targetR);
      this.rightHeadlightSpot.target = targetR;
      this.chassisGroup.add(this.rightHeadlightSpot);
      // (The old fake "volumetric" beam cones are gone: under physical lighting they read as a glass
      //  bubble in front of the car, and the real spotlights now light the road convincingly.)
    }

    // Rear Edge-to-Edge LED Lightbar Taillight
    const tailBarGeo = new THREE.BoxGeometry(1.7, 0.06, 0.08);
    const tailBarMesh = new THREE.Mesh(tailBarGeo, this.materials.taillightLens);
    tailBarMesh.position.set(0, 0.58, -2.15);
    this.taillightMeshes.push(tailBarMesh);
    this.chassisGroup.add(tailBarMesh);
  }

  setHeadlightsMode(timeOfDay) {
    const isNight = (timeOfDay === 'night' || timeOfDay === 'rain'); // rain preset is a rainy night
    const isDusk = (timeOfDay === 'dusk' || timeOfDay === 'sunset' || timeOfDay === 'cyber');
    if (this.leftHeadlightSpot && this.rightHeadlightSpot) {
      if (isNight) {
        this.leftHeadlightSpot.visible = true;
        this.rightHeadlightSpot.visible = true;
        this.leftHeadlightSpot.intensity = 8000;
        this.rightHeadlightSpot.intensity = 8000;
      } else if (isDusk) {
        this.leftHeadlightSpot.visible = true;
        this.rightHeadlightSpot.visible = true;
        this.leftHeadlightSpot.intensity = 4000;
        this.rightHeadlightSpot.intensity = 4000;
      } else {
        // Noon (midday): Headlight spotlights off
        this.leftHeadlightSpot.visible = false;
        this.rightHeadlightSpot.visible = false;
        this.leftHeadlightSpot.intensity = 0.0;
        this.rightHeadlightSpot.intensity = 0.0;
      }
    }
    if (this.materials.headlightLens) {
      this.materials.headlightLens.emissiveIntensity = isNight ? 4.5 : (isDusk ? 3.0 : 1.2);
    }
  }

  buildExhaust() {
    // Dual titanium exhaust pipes
    const pipeGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.25, 16);
    pipeGeo.rotateX(Math.PI * 0.5);

    const pipeL = new THREE.Mesh(pipeGeo, this.materials.exhaustMetal);
    pipeL.position.set(-0.25, 0.32, -2.18);
    const pipeR = new THREE.Mesh(pipeGeo, this.materials.exhaustMetal);
    pipeR.position.set(0.25, 0.32, -2.18);
    this.chassisGroup.add(pipeL, pipeR);

    // Dynamic Flame Cones
    const flameGeo = new THREE.ConeGeometry(0.09, 0.6, 8);
    flameGeo.rotateX(Math.PI * 0.5);
    flameGeo.translate(0, 0, -0.3);

    const flameL = new THREE.Mesh(flameGeo, this.materials.exhaustFlame.clone());
    flameL.position.set(-0.25, 0.32, -2.25);
    const flameR = new THREE.Mesh(flameGeo, this.materials.exhaustFlame.clone());
    flameR.position.set(0.25, 0.32, -2.25);

    this.exhaustFlames.push(flameL, flameR);
    this.chassisGroup.add(flameL, flameR);
  }

  buildWheels() {
    // 4 Wheels: FL, FR, RL, RR
    const wheelPositions = [
      new THREE.Vector3(-0.92, 0.34, 1.35),  // FL
      new THREE.Vector3(0.92, 0.34, 1.35),   // FR
      new THREE.Vector3(-0.95, 0.36, -1.35), // RL
      new THREE.Vector3(0.95, 0.36, -1.35)  // RR
    ];

    wheelPositions.forEach((pos, idx) => {
      const isFront = idx < 2;
      const isLeft = idx % 2 === 0;

      // Master wheel assembly group (handles steering yaw on front wheels)
      const wheelAssembly = new THREE.Group();
      wheelAssembly.position.copy(pos);

      // Spin group (handles rolling rotation)
      const spinGroup = new THREE.Group();

      // Tire Geometry
      const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 24);
      tireGeo.rotateZ(Math.PI * 0.5);
      const tireMesh = new THREE.Mesh(tireGeo, this.materials.tireRubber);
      tireMesh.castShadow = true;
      spinGroup.add(tireMesh);

      // Alloy Rim Hub & 5 Double-Spokes
      const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.285, 20);
      rimGeo.rotateZ(Math.PI * 0.5);
      const rimMesh = new THREE.Mesh(rimGeo, this.materials.alloyRims);
      spinGroup.add(rimMesh);

      for (let s = 0; s < 5; s++) {
        const spokeGeo = new THREE.BoxGeometry(0.04, 0.42, 0.05);
        spokeGeo.rotateX(s * (Math.PI / 2.5));
        const spokeMesh = new THREE.Mesh(spokeGeo, this.materials.alloyRims);
        spinGroup.add(spokeMesh);
      }

      // Slotted Brake Rotor Disc
      const discGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.04, 20);
      discGeo.rotateZ(Math.PI * 0.5);
      const discMat = this.materials.brakeDisc.clone();
      const discMesh = new THREE.Mesh(discGeo, discMat);
      discMesh.position.x = isLeft ? 0.05 : -0.05;
      spinGroup.add(discMesh);
      this.brakeDiscs.push(discMat);

      wheelAssembly.add(spinGroup);

      // Brake Caliper (Stationary relative to spin, mounts on assembly)
      const caliperGeo = new THREE.BoxGeometry(0.08, 0.14, 0.14);
      const caliperMesh = new THREE.Mesh(caliperGeo, this.materials.brakeCaliper);
      caliperMesh.position.set(isLeft ? 0.06 : -0.06, 0.12, 0);
      wheelAssembly.add(caliperMesh);

      this.group.add(wheelAssembly);
      this.wheels.push({
        assembly: wheelAssembly,
        spinGroup: spinGroup,
        basePos: pos.clone(),
        isFront: isFront,
        isLeft: isLeft
      });
    });
  }

  /**
   * Sync visual model with physics state every frame
   */
  update(physics, dt) {
    // 1. Sync Root Position and Base Orientation
    // Tilt the body to the road surface (slope and banking); physics itself only yaws
    this.group.position.copy(physics.position);
    this.group.quaternion.copy(physics.quaternion);
    if (physics.groundNormal) {
      this.group.quaternion.premultiply(CarModel.tilt.setFromUnitVectors(CarModel.worldUp, physics.groundNormal));
    }

    // 2. Chassis Pitch, Roll, and Squat/Dive
    // Accelerating squats the rear and lifts the nose; braking dives the nose (rotation about +X
    // dips the front, hence the minus). Scaled down: full-size models made the old value look extreme.
    this.chassisGroup.rotation.x = -physics.pitchAngle * 0.6;
    this.chassisGroup.rotation.z = physics.rollAngle;

    // 3. Wheel Rotations & Steering
    this.wheels.forEach((w) => {
      // Rolling spin
      w.spinGroup.rotation.x = physics.wheelSpinAngle;

      // Front wheel steering angle
      // Positive steerAngle yaws the car toward -X (see VehiclePhysics.step), so the wheels turn the same way
      if (w.isFront) {
        w.assembly.rotation.y = -physics.steerAngle;
      }
    });

    // 4. Cockpit Steering Wheel Sync
    if (this.steeringWheel) {
      this.steeringWheel.rotation.z = physics.steerAngle * 2.2;
    }
    if (this.cabin && this.cabin.visible) {
      // About 7:1 from road wheels to steering wheel; the gauges redraw at 20 Hz
      this.cabinWheel.rotation.z = physics.steerAngle * 7.0;
      this.gaugeTimer -= dt;
      if (this.gaugeTimer <= 0) {
        this.gaugeTimer = 0.05;
        const speed = Math.abs(physics.speedKmh);
        const gear = physics.currentGear === -1 ? 'R' : (speed < 1 && physics.rpm < 1200 ? 'N' : String(physics.currentGear));
        this.drawGauges(physics.rpm, speed, gear, physics.redlineRpm - 1000);
      }
    }

    // 5. Active Rear Aerodynamic Wing Tilt
    if (this.activeRearWing) {
      this.activeRearWing.rotation.x = physics.wingAngle;
    }

    // 6. Brake Disc Glowing Heat Effect
    const heat = physics.brakeDiscHeat || 0;
    this.brakeDiscs.forEach((mat) => {
      if (heat > 0.05) {
        mat.emissive.setRGB(heat * 1.5, heat * 0.2, 0.0);
        mat.emissiveIntensity = heat * 3.5;
      } else {
        mat.emissiveIntensity = 0;
      }
    });

    // 7. Taillight / Brake Light Intensity
    // Use the live brake state; disc heat lingers for seconds after the pedal is released
    const isBraking = !!physics.isBraking;
    this.materials.taillightLens.emissiveIntensity = isBraking ? 6.0 : 2.5;
    (this.modelTaillights || []).forEach(m => {
      m.emissiveIntensity = isBraking ? m.userData.brakeEmissive : m.userData.baseEmissive;
    });

    // 8. Dynamic Exhaust Flames (Gear shifts and NOS)
    const isNos = physics.isNosActive;
    const isPop = physics.rpm > 7000 && Math.random() < 0.25;

    this.exhaustFlames.forEach((flame) => {
      if (isNos) {
        flame.material.opacity = 0.9;
        flame.material.color.setHex(0x00f0ff); // Electric cyan plasma
        flame.scale.set(1 + Math.random() * 0.4, 1 + Math.random() * 0.4, 1.2 + Math.random() * 0.8);
      } else if (isPop) {
        flame.material.opacity = 0.8;
        flame.material.color.setHex(0xffaa00); // Orange fireball
        flame.scale.set(0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.5, 0.7 + Math.random() * 0.5);
      } else {
        flame.material.opacity = 0.0;
      }
    });
  }
}

window.CarModel = CarModel;
window.CAR_MODELS = CAR_MODELS;
window.CAR_RIDE_OFFSET = CAR_RIDE_OFFSET;
