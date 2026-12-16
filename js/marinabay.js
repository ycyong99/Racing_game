/**
 * Apex Racer - Marina Bay Street Circuit scenery (Singapore-inspired night street race)
 * Water (Marina Bay + the Singapore River), procedural landmarks (three-tower hotel with a sky
 * deck, observation wheel, the twin spiky theatre domes, the colonnaded riverside hotel, the
 * floating grandstand, garden "supertrees"), the Anderson-style arch bridge, pit building and
 * grandstand, rain trees and a dense skyline of city blocks. All procedural; nothing is loaded.
 */

// ---------------------------------------------------------------------------- water layout
// Marina Bay: a rounded-square basin south of the Raffles Avenue / Esplanade stretch
const BAY = { cx: 0, cz: 540, a: 440, b: 345, edge: 26 };
// Singapore River: flows east under the Anderson bridge, round the Fullerton hairpin and out
// under the Esplanade bridge into the bay
const RIVER = [
  [-1350, 250], [-1000, 300], [-780, 330], [-660, 355], [-570, 362],
  [-495, 345], [-425, 312], [-340, 318], [-230, 400]
];
const RIVER_HALF_WIDTH = 24;
const RIVER_EDGE = 8;

function smooth01(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

function bayMask(x, z) {
  const nx = Math.abs(x - BAY.cx) / BAY.a;
  const nz = Math.abs(z - BAY.cz) / BAY.b;
  const r = Math.cbrt(nx * nx * nx + nz * nz * nz); // superellipse "radius": 1 at the shore
  // distance-ish (m) inside the shore line
  const inside = (1 - r) * Math.min(BAY.a, BAY.b);
  return smooth01(inside / BAY.edge);
}

function riverDist(x, z) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * t - x, pz = az + dz * t - z;
    best = Math.min(best, Math.hypot(px, pz));
  }
  return best;
}

function riverMask(x, z) {
  const d = riverDist(x, z);
  return smooth01((RIVER_HALF_WIDTH + RIVER_EDGE - d) / RIVER_EDGE);
}

function waterMask(x, z) {
  return Math.max(bayMask(x, z), riverMask(x, z));
}

// ---------------------------------------------------------------------------- helpers
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

// Box whose UVs tile a facade texture every `tile` metres (BoxGeometry maps 0..1 per face)
function facadeBoxGeometry(w, h, d, tile = 32) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // Face order: +x, -x, +y, -y, +z, -z (4 vertices each)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      if (f === 2 || f === 3) {
        uv.setXY(i, 0.01 + uv.getX(i) * 0.1, 0.01 + uv.getY(i) * 0.03); // roofs: dark spandrel strip
      } else {
        uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
      }
    }
  }
  return g;
}

function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  return t;
}

function addInstanced(group, geo, mat, matrices, { shadow = false, colors = null } = {}) {
  if (!matrices.length) return null;
  const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((m, i) => inst.setMatrixAt(i, m));
  if (colors) {
    const c = new THREE.Color();
    colors.forEach((rgb, i) => inst.setColorAt(i, c.setRGB(rgb[0], rgb[1], rgb[2])));
  }
  inst.castShadow = shadow;
  inst.receiveShadow = true;
  group.add(inst);
  return inst;
}

function glowMaterial(controller, color, baseGlow, extra = {}) {
  const m = new THREE.MeshStandardMaterial(Object.assign({
    color: 0x20242a,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.05,
    roughness: 0.4
  }, extra));
  m.userData.baseGlow = baseGlow;
  controller.nightWindowMaterials.push(m);
  return m;
}

// Keep-out zones for the generic city blocks and trees (landmarks, parks, pits)
const KEEP_OUT = [
  { x: 560, z: 120, r: 120 },   // observation wheel
  { x: -235, z: 165, r: 95 },   // theatre domes
  { x: -575, z: 530, r: 85 },   // riverside hotel
  { x: 400, z: 920, r: 190 },   // three-tower hotel
  { x: 760, z: 1040, r: 170 },  // supertree garden
  { x: 110, z: 270, r: 90 }     // floating grandstand
];
const PARKS = [
  { x0: -910, x1: -712, z0: -95, z1: 200 } // the Padang
];
function inKeepOut(x, z, pad = 0) {
  if (KEEP_OUT.some(k => Math.hypot(x - k.x, z - k.z) < k.r + pad)) return true;
  return PARKS.some(p => x > p.x0 - pad && x < p.x1 + pad && z > p.z0 - pad && z < p.z1 + pad);
}

// ---------------------------------------------------------------------------- builders
function buildWater(track) {
  const geo = new THREE.PlaneGeometry(6400, 6400);
  geo.rotateX(-Math.PI * 0.5);
  const mat = TrackScenery.createRipplingBayWaterMaterial();
  // Pushed back in depth so the land just above it never flickers through at long range
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 4;
  mat.polygonOffsetUnits = 8;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, -2.1, 250);
  mesh.receiveShadow = true;
  track.group.add(mesh);
}

function buildCityBlocks(track, controller) {
  const TS = TrackScenery;
  const rng = TS.mulberry32(6502);
  const hw = track.roadWidth * 0.5;
  const isMobile = track.quality === 'mobile';
  const palettes = [
    { frame: '#c9ccd0', spandrelTrim: '#9aa3ad', glass: '#3d5a74', windowLights: ['#ffe6b8', '#fff3dc', '#cfeaff', '#ffd38a'] },
    { frame: '#2a3440', spandrelTrim: '#405063', glass: '#2c4a66', windowLights: ['#fff0d0', '#bfe4ff', '#ffd9a0', '#ffffff'] },
    { frame: '#e8e2d6', spandrelTrim: '#b9ae9c', glass: '#4a6378', windowLights: ['#ffdca0', '#ffeccc', '#fff8ea', '#ffc870'] }
  ];
  const mats = palettes.map((p, i) => {
    const m = TS.createSkyscraperFacadeMaterial(7300 + i * 31, p);
    m.userData.baseGlow = 0.9;
    controller.nightWindowMaterials.push(m);
    return m;
  });
  const buckets = palettes.map(() => ({ verts: [], normals: [], uvs: [], indices: [] }));
  const roofMats = [];
  const beacons = [];

  const step = isMobile ? 78 : 62;
  for (let gx = -1250; gx <= 1250; gx += step) {
    for (let gz = -1000; gz <= 1500; gz += step) {
      const x = gx + (rng() - 0.5) * step * 0.6;
      const z = gz + (rng() - 0.5) * step * 0.6;
      const w = 22 + rng() * 26, d = 22 + rng() * 26;
      const half = Math.hypot(w, d) * 0.5;
      if (inKeepOut(x, z, half)) continue;
      if (waterMask(x, z) > 0 || waterMask(x + half, z) > 0 || waterMask(x - half, z) > 0 ||
          waterMask(x, z + half) > 0 || waterMask(x, z - half) > 0) continue;
      const q = track.queryRoad(x, z, 3);
      if (q.dist < hw + 24 + half) continue;

      // Height by district: the financial district (south-west across the river and south of the
      // bay) towers over everything; the civic district north of the river stays low
      const cbd = (x < -560 && z > 420) || (x > -200 && x < 260 && z > 930);
      const civic = (x < -500 && z < 300);
      let h;
      if (cbd) h = 110 + Math.pow(rng(), 0.8) * 150;
      else if (civic) h = 18 + rng() * 26;
      else h = 28 + Math.pow(rng(), 1.6) * 95;
      // Thin out the far fringes a little
      if (Math.hypot(x, z - 250) > 1150 && rng() < 0.35) continue;

      const yaw = Math.atan2(q.waypoint.tangent.x, q.waypoint.tangent.z) + (rng() < 0.5 ? 0 : Math.PI / 2);
      const b = buckets[Math.floor(rng() * 3)];
      const baseY = -0.8;
      if (h > 90 && rng() < 0.6) {
        // podium + tower + crown
        TS.mergeBoxIntoArrays(b, x, baseY + 9, z, w * 1.25, 18, d * 1.25, yaw);
        TS.mergeBoxIntoArrays(b, x, baseY + 18 + (h - 18) * 0.5, z, w, h - 18, d, yaw);
        TS.mergeBoxIntoArrays(b, x, baseY + h + 6, z, w * 0.7, 12, d * 0.7, yaw);
        beacons.push(new THREE.Vector3(x, baseY + h + 13, z));
      } else {
        TS.mergeBoxIntoArrays(b, x, baseY + h * 0.5, z, w, h, d, yaw);
        if (h > 60) beacons.push(new THREE.Vector3(x, baseY + h + 1, z));
      }
      if (rng() < 0.5) {
        _q.setFromEuler(_e.set(0, yaw, 0));
        _m4.compose(_v.set(x, baseY + h + 1.4, z), _q, _s.set(w * 0.3, 2.8, d * 0.3));
        roofMats.push(_m4.clone());
      }
    }
  }

  buckets.forEach((arr, i) => {
    if (!arr.verts.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr.verts, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(arr.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(arr.uvs, 2));
    g.setIndex(arr.indices);
    const mesh = new THREE.Mesh(g, mats[i]);
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = true;
    track.group.add(mesh);
  });
  addInstanced(track.group, new THREE.BoxGeometry(1, 1, 1), track.materials.concrete, roofMats);
  const bMat = new THREE.MeshStandardMaterial({ color: 0xff1122, emissive: 0xff1122, emissiveIntensity: 3.5 });
  addInstanced(track.group, new THREE.SphereGeometry(0.7, 8, 6), bMat,
    beacons.map(p => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
}

// Three hotel towers joined by a long sky deck that overhangs the northern tower
function buildSkyDeckHotel(track, controller) {
  const TS = TrackScenery;
  const mat = TS.createSkyscraperFacadeMaterial(9101, {
    frame: '#d9dde2', spandrelTrim: '#aeb6bf', glass: '#4f6f8c',
    windowLights: ['#ffe8c0', '#fff4e0', '#ffd79a', '#e8f4ff']
  });
  mat.userData.baseGlow = 1.0;
  controller.nightWindowMaterials.push(mat);

  const g = new THREE.Group();
  g.position.set(400, -0.8, 920);
  // Facing the bay (north-west): local +Z toward the water, towers in a row along local X
  g.rotation.y = Math.atan2(0 - 400, 540 - 920);
  const H = 190;
  [-105, 0, 105].forEach((tx) => {
    // Each tower: a straight slab and a curving slab that leans in to meet it at the top
    const a = new THREE.Mesh(facadeBoxGeometry(22, H, 34, 24), mat);
    a.position.set(tx - 13, H / 2, 0);
    const bLeg = new THREE.Mesh(facadeBoxGeometry(22, H * 1.02, 34, 24), mat);
    bLeg.position.set(tx + 17, H / 2 - 1, 0);
    bLeg.rotation.z = 0.06;
    a.castShadow = bLeg.castShadow = true;
    g.add(a, bLeg);
  });
  // Sky deck: long and slim, running the length of all three towers and overhanging one end
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xc8ced6, roughness: 0.35, metalness: 0.4 });
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-190, -15); deckShape.lineTo(150, -19); deckShape.quadraticCurveTo(205, 0, 150, 19);
  deckShape.lineTo(-190, 15); deckShape.lineTo(-190, -15);
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 7, bevelEnabled: false });
  deckGeo.rotateX(Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(30, H + 9, 0);
  deck.castShadow = true;
  g.add(deck);
  // Deck-edge lights
  const edge = new THREE.Mesh(new THREE.BoxGeometry(360, 0.8, 40), glowMaterial(controller, 0x9fd8ff, 2.2));
  edge.position.set(0, H + 2.4, 0);
  g.add(edge);
  // Low podium (shopping arcade) along the waterfront
  const pod = new THREE.Mesh(facadeBoxGeometry(330, 16, 60, 16), mat);
  pod.position.set(0, 8, 55);
  pod.receiveShadow = true;
  g.add(pod);
  track.group.add(g);
}

// Giant observation wheel inside the circuit loop
function buildObservationWheel(track, controller) {
  const g = new THREE.Group();
  g.position.set(560, -0.6, 120);
  g.rotation.y = 0.75; // seen three-quarter-on from the pit straight and the bayfront
  const R = 75, hubY = 90;
  const steel = new THREE.MeshStandardMaterial({ color: 0xe6e9ee, roughness: 0.35, metalness: 0.7 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 1.1, 8, 120), steel);
  rim.position.y = hubY;
  const rim2 = rim.clone();
  rim.position.z = 2.5; rim2.position.z = -2.5;
  g.add(rim, rim2);
  const lights = new THREE.Mesh(new THREE.TorusGeometry(R + 1.4, 0.35, 6, 160), glowMaterial(controller, 0x6fd6ff, 3.0));
  lights.position.y = hubY;
  g.add(lights);
  // Spokes
  const sv = [];
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    for (const zz of [-2.5, 2.5]) {
      sv.push(0, hubY, zz, Math.cos(a) * R, hubY + Math.sin(a) * R, zz);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3));
  g.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xcfd6de })));
  // Hub and A-frame legs
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 9, 16), steel);
  hub.rotation.x = Math.PI / 2;
  hub.position.y = hubY;
  g.add(hub);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 1, 8), steel);
      const foot = new THREE.Vector3(sx * 28, 0, sz * 22);
      const top = new THREE.Vector3(0, hubY, sz * 4);
      const mid = foot.clone().add(top).multiplyScalar(0.5);
      leg.position.copy(mid);
      leg.scale.y = foot.distanceTo(top);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
      g.add(leg);
    }
  }
  // Capsules round the rim
  const caps = [];
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    _m4.makeTranslation(Math.cos(a) * (R + 3.5), hubY + Math.sin(a) * (R + 3.5), 0);
    caps.push(_m4.clone());
  }
  addInstanced(g, new THREE.CapsuleGeometry(2.2, 5, 4, 8).rotateZ(Math.PI / 2),
    glowMaterial(controller, 0xfff0d0, 1.2, { color: 0xdfe8f0, roughness: 0.15, metalness: 0.3 }), caps);
  // Terminal building under the wheel
  const term = new THREE.Mesh(new THREE.BoxGeometry(150, 14, 46),
    new THREE.MeshStandardMaterial({ color: 0x8fa3b5, roughness: 0.3, metalness: 0.5 }));
  term.position.set(0, 7, 0);
  term.castShadow = term.receiveShadow = true;
  g.add(term);
  track.group.add(g);
}

// Twin theatre domes clad in triangular sunshades
function buildTheatreDomes(track, controller) {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5d646c';
    ctx.fillRect(0, 0, w, h);
    const n = 8;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const x = c * w / n + (r % 2 ? w / n / 2 : 0), y = r * h / n;
        const g = ctx.createLinearGradient(x, y, x + w / n, y + h / n);
        g.addColorStop(0, '#c7ccd2');
        g.addColorStop(1, '#8c949c');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + h / n - 2);
        ctx.lineTo(x + w / n / 2, y + 3);
        ctx.lineTo(x + w / n - 2, y + h / n - 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  });
  tex.repeat.set(26, 9);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.65, emissive: 0xffc070, emissiveIntensity: 0.02 });
  mat.userData.baseGlow = 0.25;
  controller.nightWindowMaterials.push(mat);
  const geo = new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  [[-278, 178, 54, 32, 40, 0.5], [-192, 150, 44, 27, 34, 0.9]].forEach(([x, z, sx, sy, sz, yaw]) => {
    const dome = new THREE.Mesh(geo, mat);
    dome.position.set(x, -0.8, z);
    dome.scale.set(sx, sy, sz);
    dome.rotation.y = yaw;
    dome.castShadow = dome.receiveShadow = true;
    track.group.add(dome);
  });
}

// Colonnaded riverside hotel (a grand former post office) by the hairpin
function buildRiversideHotel(track, controller) {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e9dfc8';
    ctx.fillRect(0, 0, w, h);
    // Columns
    for (let c = 0; c < 8; c++) {
      const x = c * 32 + 10;
      const g = ctx.createLinearGradient(x, 0, x + 12, 0);
      g.addColorStop(0, '#d2c6ab'); g.addColorStop(0.5, '#f6efde'); g.addColorStop(1, '#c4b796');
      ctx.fillStyle = g;
      ctx.fillRect(x, 40, 12, 190);
    }
    // Windows between columns
    ctx.fillStyle = '#3c4048';
    for (let c = 0; c < 8; c++) for (let r = 0; r < 3; r++) ctx.fillRect(c * 32 + 25, 60 + r * 58, 12, 34);
    // Cornice bands
    ctx.fillStyle = '#d6cbb2';
    ctx.fillRect(0, 22, w, 16);
    ctx.fillRect(0, 232, w, 24);
  });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffd8a0, emissiveMap: tex, emissiveIntensity: 0.02 });
  mat.userData.baseGlow = 0.35; // floodlit facade
  controller.nightWindowMaterials.push(mat);
  const g = new THREE.Group();
  g.position.set(-575, -0.8, 530);
  g.rotation.y = 0.35;
  const body = new THREE.Mesh(facadeBoxGeometry(105, 30, 78, 30), mat);
  body.position.y = 15;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(96, 4, 70), new THREE.MeshStandardMaterial({ color: 0x8c8678, roughness: 0.9 }));
  roof.position.y = 32;
  body.castShadow = body.receiveShadow = true;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 14, 6), track.materials.guardrail);
  pole.position.set(0, 41, 0);
  g.add(body, roof, pole);
  track.group.add(g);
}

// Floating platform with a grandstand facing the track
function buildFloatingGrandstand(track, controller) {
  const g = new THREE.Group();
  g.position.set(110, 0, 275);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(130, 1.4, 90), track.materials.concrete);
  deck.position.y = -0.9;
  deck.receiveShadow = true;
  g.add(deck);
  addGrandstand(g, track, controller, 120, 9, 0x2f6fb8, Math.PI); // seats rise to the south, facing north
  g.position.z += 8;
  track.group.add(g);
}

// Stepped grandstand along local X, facing local -Z when rotY = 0 (rotY rotates the stand)
function addGrandstand(parent, track, controller, length, rows, seatColor, rotY = 0, at = new THREE.Vector3()) {
  const g = new THREE.Group();
  g.position.copy(at);
  g.rotation.y = rotY;
  const seatMat = new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.6 });
  for (let r = 0; r < rows; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(length, 0.9 + r * 0.9, 1.6), r % 2 ? seatMat : track.materials.concrete);
    step.position.set(0, (0.9 + r * 0.9) / 2, -r * 1.6);
    step.castShadow = step.receiveShadow = true;
    g.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 4, 0.5, rows * 1.6 + 4), track.materials.guardrail);
  roof.position.set(0, rows * 0.9 + 6, -rows * 0.8 + 1);
  roof.rotation.x = -0.06;
  roof.castShadow = true;
  g.add(roof);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(length, 0.3, 0.3), glowMaterial(controller, 0xffffff, 2.5));
  strip.position.set(0, rows * 0.9 + 5.6, 1.5);
  g.add(strip);
  for (let k = -1; k <= 1; k += 2) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, rows * 0.9 + 6, 0.6), track.materials.guardrail);
    col.position.set(k * (length / 2 - 2), (rows * 0.9 + 6) / 2, -rows * 1.6 + 0.5);
    g.add(col);
  }
  parent.add(g);
  return g;
}

// Pit building on the inside of the pit straight, grandstand on the outside
function buildPitsAndGrandstand(track, controller) {
  const hw = track.roadWidth * 0.5;
  const u = track.uNear(700, -60);
  const f = track.bankFrameAt(u);
  const yaw = Math.atan2(f.tangent.x, f.tangent.z);
  const tex = canvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e8ebee';
    ctx.fillRect(0, 0, w, h);
    const teams = ['#c8102e', '#1e4fd8', '#ff8a00', '#00a19b', '#6a1fb5', '#111418', '#e6c200', '#0f7b3a'];
    for (let k = 0; k < 8; k++) {
      ctx.fillStyle = '#2c3036';
      ctx.fillRect(k * 64 + 6, 40, 52, 88); // garage door
      ctx.fillStyle = teams[k];
      ctx.fillRect(k * 64 + 6, 30, 52, 8);
    }
    ctx.fillStyle = '#9aa6b2';
    ctx.fillRect(0, 0, w, 22); // paddock club glazing
  });
  tex.repeat.set(1, 1);
  const pitMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.02 });
  pitMat.userData.baseGlow = 0.5;
  controller.nightWindowMaterials.push(pitMat);

  const g = new THREE.Group();
  g.position.copy(f.pt).addScaledVector(f.right, -(hw + 22));
  g.position.y = f.pt.y - 0.6;
  g.rotation.y = yaw + Math.PI;
  // Long garage block: local Z runs along the straight, its face (+X) looks at the track
  const geo = new THREE.BoxGeometry(18, 12, 250);
  const uv = geo.attributes.uv;
  for (let k = 0; k < 4; k++) uv.setX(k, uv.getX(k) * 6); // +x face: repeat the garage strip
  const pit = new THREE.Mesh(geo, [pitMat, track.materials.concrete, track.materials.concrete, track.materials.concrete, track.materials.concrete, track.materials.concrete]);
  pitMat.map.wrapS = THREE.RepeatWrapping;
  pit.position.y = 6;
  pit.castShadow = pit.receiveShadow = true;
  g.add(pit);
  track.group.add(g);

  // Main grandstand opposite
  // Front row 9 m outside the road edge, seats rising away from the track
  const toTrack = f.right.clone().negate();
  addGrandstand(track.group, track, controller, 200, 12, 0xc8102e, Math.atan2(toTrack.x, toTrack.z),
    f.pt.clone().addScaledVector(f.right, hw + 9).setY(f.pt.y - 0.6));
}

// Tree-shaped vertical gardens in the bay-side park
function buildSupertrees(track, controller) {
  const rng = TrackScenery.mulberry32(777);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4a6e, roughness: 0.7, metalness: 0.2 });
  const canopyMat = glowMaterial(controller, 0xd04cff, 1.6, { color: 0x6b5a7a, roughness: 0.6, side: THREE.DoubleSide });
  const trunks = [], canopies = [];
  for (let k = 0; k < 12; k++) {
    const a = rng() * Math.PI * 2, r = 20 + rng() * 120;
    const x = 760 + Math.cos(a) * r, z = 1040 + Math.sin(a) * r;
    const h = 25 + rng() * 25;
    _m4.compose(_v.set(x, -0.8 + h / 2, z), _q.identity(), _s.set(1, h, 1));
    trunks.push(_m4.clone());
    _m4.compose(_v.set(x, -0.8 + h + 3, z), _q.identity(), _s.set(1, 1, 1));
    canopies.push(_m4.clone());
  }
  addInstanced(track.group, new THREE.CylinderGeometry(2.2, 3.4, 1, 10), trunkMat, trunks, { shadow: true });
  addInstanced(track.group, new THREE.CylinderGeometry(12, 2.4, 7, 16, 1, true), canopyMat, canopies);
}

// Steel arch girders over the road where it crosses the river first (the Anderson-style bridge)
function buildArchBridge(track) {
  const segs = track.segments;
  const hw = track.roadWidth * 0.5;
  let span = null;
  for (let i = 0; i < segs; i++) {
    const p = track.curve.getPointAt(i / segs);
    if (riverMask(p.x, p.z) > 0.6) {
      if (!span) span = [i, i];
      else if (i === span[1] + 1) span[1] = i;
      else break;
    } else if (span) break;
  }
  if (!span) return;
  const iMid = (span[0] + span[1]) / 2;
  const halfLen = 46;
  const steel = new THREE.MeshStandardMaterial({ color: 0x6f7d8a, roughness: 0.45, metalness: 0.75 });
  const hangers = [];
  for (const side of [-1, 1]) {
    for (const lat of [hw + 2.6]) {
      const pts = [];
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        const s = (t - 0.5) * 2 * halfLen;
        const u = ((iMid + s / (track.trackLength / segs)) / segs + 1) % 1;
        const f = track.bankFrameAt(u);
        const rise = 10 * (1 - Math.pow(2 * t - 1, 2));
        pts.push(f.pt.clone().addScaledVector(f.right, side * lat).add(new THREE.Vector3(0, 0.2 + rise, 0)));
        if (k > 1 && k < 23 && k % 2 === 0) {
          const foot = f.pt.clone().addScaledVector(f.right, side * lat).add(new THREE.Vector3(0, 0.2, 0));
          const len = rise;
          _m4.compose(foot.clone().add(new THREE.Vector3(0, len / 2, 0)), _q.identity(), _s.set(1, len, 1));
          hangers.push(_m4.clone());
        }
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const arch = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.55, 6, false), steel);
      arch.castShadow = true;
      track.group.add(arch);
    }
  }
  addInstanced(track.group, new THREE.CylinderGeometry(0.09, 0.09, 1, 5), steel, hangers);
}

// Broad-canopied rain trees along the streets and through the parks
function buildRainTrees(track) {
  const rng = TrackScenery.mulberry32(4242);
  const hw = track.roadWidth * 0.5;
  const L = track.trackLength;
  const trunks = [], canopies = [], colors = [];
  const isMobile = track.quality === 'mobile';
  const add = (x, z, scale) => {
    const h = (6 + rng() * 3) * scale;
    const yaw = rng() * Math.PI * 2;
    _q.setFromEuler(_e.set(0, yaw, 0));
    _m4.compose(_v.set(x, -0.6 + h * 0.5, z), _q, _s.set(scale, h, scale));
    trunks.push(_m4.clone());
    const cw = (3.2 + rng() * 1.6) * scale;
    _m4.compose(_v.set(x, -0.6 + h + cw * 0.18, z), _q, _s.set(cw, cw * (0.38 + rng() * 0.12), cw * (0.85 + rng() * 0.3)));
    canopies.push(_m4.clone());
    const v = 0.75 + rng() * 0.35;
    colors.push([0.32 * v, 0.52 * v, 0.24 * v]);
  };
  // Street trees on both sides of the circuit
  const spacing = isMobile ? 30 : 19;
  const n = Math.floor(L / spacing);
  for (let k = 0; k < n; k++) {
    const u = (k + rng() * 0.5) / n;
    const f = track.bankFrameAt(u);
    for (const side of [-1, 1]) {
      if (rng() < 0.18) continue;
      const off = hw + 6.0 + rng() * 1.5;
      const x = f.pt.x + f.right.x * side * off, z = f.pt.z + f.right.z * side * off;
      if (track.queryRoad(x, z, 2).dist < hw + 4.2) continue;
      if (waterMask(x, z) > 0.02 || inKeepOut(x, z, -40)) continue;
      add(x, z, 0.9 + rng() * 0.4);
    }
  }
  // Park trees: the Padang's edges, the riverside promenades and the bayfront park
  const parkCount = isMobile ? 160 : 360;
  for (let k = 0; k < parkCount; k++) {
    const x = -1000 + rng() * 2000, z = -500 + rng() * 1600;
    if (waterMask(x, z) > 0) continue;
    const nearWater = waterMask(x + 30, z) > 0 || waterMask(x - 30, z) > 0 || waterMask(x, z + 30) > 0 || waterMask(x, z - 30) > 0;
    const inPadangEdge = x > -915 && x < -700 && z > -100 && z < 205 && (x < -895 || x > -722 || z < -80 || z > 185);
    if (!nearWater && !inPadangEdge && rng() < 0.85) continue;
    if (track.queryRoad(x, z, 3).dist < hw + 6) continue;
    if (inKeepOut(x, z, -10) && !inPadangEdge) continue;
    add(x, z, 1.0 + rng() * 0.5);
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4d4034, roughness: 0.95 });
  addInstanced(track.group, new THREE.CylinderGeometry(0.22, 0.34, 1, 6), trunkMat, trunks, { shadow: !isMobile });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  // Lumpy, irregular crown. The jitter depends only on the vertex position, so the faces of the
  // (non-indexed) icosahedron stay joined; normals point out from the centre for soft shading.
  const canopyGeo = new THREE.IcosahedronGeometry(1, 2);
  const cpos = canopyGeo.attributes.position;
  const cnor = canopyGeo.attributes.normal;
  for (let i = 0; i < cpos.count; i++) {
    _v.fromBufferAttribute(cpos, i);
    const k = 0.86 + 0.14 * Math.sin(_v.x * 7.3 + _v.z * 3.1) * Math.cos(_v.y * 5.7)
      + 0.1 * Math.sin(_v.x * 5.1) * Math.cos(_v.z * 4.3);
    cnor.setXYZ(i, _v.x, _v.y, _v.z);
    cpos.setXYZ(i, _v.x * k, _v.y * k * (_v.y < 0 ? 0.55 : 1), _v.z * k);
  }
  addInstanced(track.group, canopyGeo, canopyMat, canopies, { shadow: !isMobile, colors });
}

function build(track, controller) {
  buildWater(track);
  buildCityBlocks(track, controller);
  buildSkyDeckHotel(track, controller);
  buildObservationWheel(track, controller);
  buildTheatreDomes(track, controller);
  buildRiversideHotel(track, controller);
  buildFloatingGrandstand(track, controller);
  buildPitsAndGrandstand(track, controller);
  buildSupertrees(track, controller);
  buildArchBridge(track);
  buildRainTrees(track);
  controller.setTimeOfDay(track.timeOfDay || 'noon');
}

window.MarinaBayScenery = { build, waterMask, riverMask, bayMask };
