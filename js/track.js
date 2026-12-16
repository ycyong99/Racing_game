/**
 * Antigravity Apex - Dynamic Multi-Circuit Racing System
 * Supports 3 distinctive world-class tracks:
 * 1. Alpine Apex GP (Grand Prix circuit with elevation & mountain tunnel)
 * 2. Akina Canyon Touge (Technical mountain touge with switchbacks & red rock cliffs)
 * 3. Neo Tokyo Expressway (Urban super-speedway with suspension bridge & glowing skyscrapers)
 * 4. Marina Bay Street Circuit (walled street circuit after Singapore's Grand Prix layout)
 */

// Marina Bay Street Circuit centre line: x (east), y (bridge humps), z (south) in metres, in race
// order from the pit straight. Traced from the MIT-licensed bacinger/f1-circuits outline,
// projected to metres and smoothed to a 17 m minimum corner radius.
const SINGAPORE_POINTS = [
    711,0,59.9,708.7,0,42.1,706.3,0,24.2,704,0,6.4,701.7,0,-11.5,699.3,0,-29.3,697,0,-47.2,694.7,0,-65,692.3,0,
    -82.9,690,0,-100.7,687.6,0,-118.6,685.2,0,-136.4,682.7,0,-154.2,680.2,0,-172.1,677.8,0,-189.9,675.3,0,-207.7,
    672.8,0,-225.6,670.4,0,-243.4,668.2,0,-261.2,666.3,0,-278.6,664.6,0,-296.6,663.1,0,-314.5,661.6,0,-332.4,
    660.1,0,-350.4,658.2,0,-368.3,654.5,0,-385.9,646.2,0,-401.7,631.5,0,-411.8,614.2,0,-416.4,596.7,0,-420.6,
    580.1,0,-427.5,564.9,0,-437.2,551.1,0,-448.6,536.3,0,-458.8,518.8,0,-460.5,504.8,0,-449.6,496.9,0,-433.6,
    492.8,0,-416.1,490.6,0,-398.2,489.5,0,-380.2,489.9,0,-362.3,492.3,0,-344.4,496.8,0,-327,502.8,0,-310,509.2,0,
    -293.2,515.5,0,-276.4,521.7,0,-259.4,527.7,0,-242.5,533.3,0,-225.4,538.1,0,-208,542,0,-190.5,545.2,0,-172.7,
    547.5,0,-154.9,548.5,0,-136.9,547.3,0,-119,542,0,-101.9,531.6,0,-87.2,517.2,0,-76.6,500.4,0,-70.2,482.7,0,
    -67.4,464.7,0,-67.1,446.7,0,-67.8,428.7,0,-68.8,410.8,0,-69.9,392.8,0,-71,374.8,0,-72,356.9,0,-73.1,338.9,0,
    -74.1,320.9,0,-75.2,303,0,-76.3,285,0,-77.3,267,0,-78.4,249.1,0,-79.4,231.1,0,-80.5,213.1,0,-81.6,195.1,0,
    -82.6,177.2,0,-83.7,159.2,0,-84.8,141.3,0,-86.3,123.4,0,-88.4,105.7,0,-91.9,88.4,0,-96.7,71.5,0,-102.9,55,0,
    -110.1,39,0,-118.3,23.3,0,-127.1,7.7,0,-136.1,-7.9,0,-145.1,-23.5,0,-154.1,-39,0,-163.1,-54.6,0,-172.1,-70.2,
    0,-181.1,-85.8,0,-190.2,-101.4,0,-199.2,-117,0,-208.2,-132.5,0,-217.2,-148.1,0,-226.2,-163.7,0,-235.2,-179.3,
    0,-244.2,-195.1,0,-252.8,-211.8,0,-259.4,-229.5,0,-259.2,-244,0,-248.8,-254.6,0,-234.3,-264,0,-219,-273.2,0,
    -203.5,-282.3,0,-187.9,-291.1,0,-172.2,-299.7,0,-156.4,-308,0,-140.4,-316.4,0,-124.5,-325.8,0,-109.2,-339.5,0,
    -98.1,-356.6,0,-101.7,-370.5,0,-113,-383.2,0,-125.8,-395.7,0,-138.8,-408.1,0,-151.8,-420.6,0,-164.7,-433.5,0,
    -177.3,-447.1,0,-189,-462,0,-199.1,-478.7,0,-205.7,-496.5,0,-205.1,-512.2,0,-196.5,-524.5,0,-183.4,-534.5,0,
    -168.4,-543.5,0,-152.9,-552.3,0,-137.2,-561,0,-121.4,-569.8,0,-105.7,-578.5,0,-90,-587.3,0,-74.2,-596,0,-58.5,
    -604.8,0,-42.8,-613.6,0,-27.1,-622.3,0,-11.3,-631.1,0,4.4,-639.9,0,20.1,-648.6,0,35.8,-657.4,0,51.5,-666.2,0,
    67.2,-675,0,83,-683.8,0,98.7,-692.5,0,114.4,-700.4,0,130.6,-705.6,0,147.8,-705.9,0,165.7,-700.4,0,182.7,-690,
    0,197.3,-676.7,0,209.4,-662,0,219.8,-646.5,0,229,-631.2,0,238.5,-620,0.02,252.2,-617.4,0.07,270,-616.3,0.19,
    287.9,-612,0.46,305.3,-603.8,0.91,321.3,-592.7,1.49,335.5,-580.1,2,348.3,-566.7,2.2,360.3,-553,2,372,-539.2,
    1.49,383.6,-526.2,0.91,396,-514.5,0.46,409.7,-503.9,0.19,424.2,-492.5,0.07,438.2,-477.8,0.02,448.1,-460.4,0,
    446.6,-448.6,0,433.3,-442.3,0.01,416.5,-438.2,0.03,399,-434.7,0.1,381.3,-431.2,0.27,363.7,-427.7,0.59,346,
    -424.3,1.03,328.3,-420.8,1.43,310.7,-417.4,1.6,293,-413.9,1.43,275.3,-410.4,1.03,257.7,-407,0.59,240,-403.5,
    0.27,222.3,-400.1,0.1,204.7,-396.6,0.03,187,-393.2,0.01,169.3,-389.8,0,151.7,-386.4,0,134,-383,0,116.3,-379.6,
    0,98.6,-376.2,0,81,-372.6,0,63.3,-368.8,0,45.7,-364.5,0,28.2,-359.8,0,10.9,-354.3,0,-6.3,-347.4,0,-22.9,
    -337.2,0,-37.6,-321.8,0,-46.4,-304,0,-45.1,-288.1,0,-36.8,-273.8,0,-25.9,-260.1,0,-14.3,-246.5,0,-2.5,-232.9,
    0,9.3,-219.4,0,21.2,-205.9,0,33.1,-192.3,0,45,-178.7,0,56.8,-164.8,0,68.2,-150.1,0,78.5,-134.3,0,87.1,-117.5,
    0,93.4,-100,0,97.8,-82.2,0,100.6,-64.3,0,102.5,-46.4,0,103.8,-28.4,0,104.9,-10.4,0,105.9,7.5,0,106.8,25.5,0,
    107.8,43.5,0,108.7,61.5,0,109.7,79.4,0,110.7,97.4,0,111.6,115.4,0,112.6,133.4,0,113.5,151.3,0,114.5,169.3,0,
    115.4,187.3,0,116.4,205.2,0,117.4,223.2,0,118.4,241.2,0,119.4,259.2,0,120.4,277.1,0,121.4,295.1,0,122.4,313.1,
    0,123.4,331,0,125.3,347.8,0,131.3,358.7,0,145.3,365,0,162.1,373.4,0,178,386.5,0,190.2,402.9,0,197.5,420.4,0,
    201.6,438.2,0,204.1,456.1,0,206.1,474,0,208,491.9,0,209.9,509.8,0,211.8,527.7,0,213.6,545.7,0,215.1,563.6,0,
    216.4,581.6,0,217.5,599.6,0,218.4,617.5,0,219.3,635.5,0,219.2,653.2,0,216.3,668.9,0,207.7,681.3,0,194.6,691.7,
    0,180,701.3,0,164.7,709.5,0,148.7,714.7,0,131.5,716.3,0,113.6,715.3,0,95.7,713.3,0,77.8
];

// Streetlight brightness: the presets pass a 1.2-2.8 level, scaled to candela for physical lighting
const STREETLIGHT_CANDELA = 140;

// Orient an object so its local +Z points along dir: yaw always, pitch only when followSlope
// (cars). Quaternion.setFromUnitVectors took the shortest arc instead, which rolled objects
// over (up to ~30 degrees) wherever the road heads roughly along -Z on a slope.
function alignAlong(quaternion, dir, followSlope = false) {
  const flat = Math.hypot(dir.x, dir.z) || 1e-6;
  const pitch = followSlope ? -Math.atan2(dir.y, flat) : 0;
  return quaternion.setFromEuler(new THREE.Euler(pitch, Math.atan2(dir.x, dir.z), 0, 'YXZ'));
}
window.alignAlong = alignAlong;
const _worldUp = new THREE.Vector3(0, 1, 0);
const _tiltQuat = new THREE.Quaternion();

class RaceTrack {
  static _nextId = 0;

  constructor(options = {}) {
    this.scene = options.scene;
    this.trackId = options.trackId || 'alpine';
    this.ownerTag = `track_${++RaceTrack._nextId}`;
    this.quality = options.quality || (window.TrackAssets && TrackAssets.lod === 'lo' ? 'mobile' : 'ultra');
    this.group = new THREE.Group();

    // Road specs (configured per track)
    this.roadWidth = 16.0;
    this.segments = (this.quality === 'mobile' || this.quality === 'medium') ? 400 : 720;

    // Spline curve definition
    this.curve = null;
    this.waypoints = [];
    this.trackLength = 0;
    this.roadTelemetry = null;

    // Track metadata
    this.trackName = "Alpine Apex GP";
    this.trackTagline = "Grand Prix Circuit • 2.5 KM";

    // Materials & dynamic state
    this.materials = {};
    this.isWet = false;
    this.timeOfDay = 'noon';

    this.buildTrack(this.trackId);

    if (this.scene) {
      this.scene.add(this.group);
    }
  }

  dispose() {
    if (window.TrackAssets) {
      TrackAssets.unbindOwner(this.ownerTag);
    }
    if (this.onDisposedCallbacks) {
      this.onDisposedCallbacks.forEach(fn => fn());
      this.onDisposedCallbacks = [];
    }
    if (!this.group) return;
    this.group.traverse((obj) => {
      if (obj.geometry && !obj.geometry.userData.sharedAsset) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => {
          if (m.userData && m.userData.markingsTex) {
            m.userData.markingsTex.dispose();
          }
          if (m.map && !m.map.userData.sharedAsset) m.map.dispose();
          if (m.roughnessMap && !m.roughnessMap.userData.sharedAsset) m.roughnessMap.dispose();
          if (m.emissiveMap && !m.emissiveMap.userData.sharedAsset) m.emissiveMap.dispose();
          if (!m.userData || !m.userData.sharedAsset) m.dispose();
        });
      }
    });
    if (this.scene) {
      this.scene.remove(this.group);
    }
    this.group.clear();
  }

  setWetness(isWet) {
    this.isWet = !!isWet;
    const w = this.isWet ? 1.0 : 0.0;
    if (this.materials.road && this.materials.road.userData.roadUniforms) {
      this.materials.road.userData.roadUniforms.uWetness.value = w;
    }
    if (this.materials.curb && this.materials.curb.userData.kerbUniforms) {
      this.materials.curb.userData.kerbUniforms.uWetness.value = w;
    }
    if (this.materials.shoulder && this.materials.shoulder.userData.shoulderUniforms) {
      this.materials.shoulder.userData.shoulderUniforms.uWetness.value = w;
    }
    if (this.materials.terrain && this.materials.terrain.userData.terrainUniforms) {
      this.materials.terrain.userData.terrainUniforms.uWetness.value = w;
    }
  }

  setGraphicsQuality(q) {
    this.quality = q;
    this.setLowPowerLighting(q === 'mobile');
    if (this.materials.terrain && this.materials.terrain.userData.terrainUniforms) {
      this.materials.terrain.userData.terrainUniforms.uMobileMode.value = (q === 'mobile' || q === 'medium') ? 1.0 : 0.0;
    }
    if (this.sceneryController && this.sceneryController.setQuality) {
      this.sceneryController.setQuality(q);
    }
  }

  setTimeOfDay(time) {
    this.timeOfDay = time;
    if (this.sceneryController && this.sceneryController.setTimeOfDay) {
      this.sceneryController.setTimeOfDay(time);
    }
    // The street circuit is floodlit end to end for its night race: a cheap warm-white fill light
    // stands in for the hundreds of light trusses (one light, no shadows)
    if (this.floodFill) {
      const level = { night: 2.2, rain: 1.8, cyber: 1.6, dusk: 0.5, sunset: 0.5 }[time] || 0;
      this.floodFill.intensity = level;
      this.floodFill.visible = level > 0;
    }
  }

  update(cameraPos) {
    if (this.sceneryController && this.sceneryController.update) {
      this.sceneryController.update(cameraPos);
    }
  }

  buildTrack(trackId) {
    this.trackId = trackId;
    this.waypoints = [];
    this.streetlightSpots = [];
    this.streetlightLamps = [];
    this.tunnelLights = [];
    this.sceneryController = new TrackScenery.TrackSceneryController(this);

    if (trackId === 'canyon') {
      this.trackName = "Akina Canyon Touge";
      this.trackTagline = "Technical Drift Pass • 2.8 KM";
      this.roadWidth = 14.0;
      this.initCanyonSpline();
      this.buildCanyonMaterials();
      this.buildRoadMesh();
      this.buildCurbsAndBarriers();
      this.buildCanyonScenery();
      this.buildCanyonStreetlights();
    } else if (trackId === 'city') {
      this.trackName = "Neo Tokyo Expressway";
      this.trackTagline = "Urban Super Speedway • 3.2 KM";
      this.roadWidth = 18.0;
      this.initCitySpline();
      this.buildCityMaterials();
      this.buildRoadMesh();
      this.buildCurbsAndBarriers();
      this.buildCityScenery();
      this.buildCityStreetlights();
    } else if (trackId === 'singapore') {
      this.trackName = "Marina Bay Street Circuit";
      this.trackTagline = "Night Street Circuit • 4.8 KM";
      this.roadWidth = 13.0;
      this.bankScale = 0.03; // street corners: a touch of camber (under 2 degrees), no banking
      this.aiCornerSpeedScale = 0.62; // rivals slow to ~80-90 km/h for the 90-degree corners
      this.initSingaporeSpline();
      this.buildSingaporeMaterials();
      this.buildRoadMesh();
      this.buildCurbsAndBarriers();
      this.buildSingaporeScenery();
      this.buildGenericStreetlights(44, 0xfff1dc, 2.6);
    } else {
      // Default: alpine
      this.trackName = "Alpine Apex GP";
      this.trackTagline = "Grand Prix Circuit • 2.5 KM";
      this.roadWidth = 16.0;
      this.initAlpineSpline();
      this.buildAlpineMaterials();
      this.buildRoadMesh();
      this.buildCurbsAndBarriers();
      this.buildAlpineTunnel();
      this.buildAlpineStartGantryAndGrandstands();
      this.buildAlpineTerrainAndTrees();
      this.buildAlpineStreetlights();
    }

    // Close roadside detail: power lines, trackside billboards, floodlight towers
    const roadside = {
      alpine: { poles: true, poleSide: -1, billboards: 10, floodlights: 14, seed: 11 },
      canyon: { poles: true, poleSide: 1, poleSpacing: 38, poleOffset: 6.5, billboards: 4, seed: 23 },
      singapore: {
        billboards: 16, billboardOffset: 7.5, floodlights: 64, floodlightHeight: 15, floodlightOffset: 7.2, seed: 65,
        avoid: (x, z) => MarinaBayScenery.waterMask(x, z) > 0.02
      }
    }[trackId];
    if (roadside) TrackScenery.buildRoadsideInfrastructure(this, this.sceneryController, roadside);

    // 360-degree distant mountain / canyon mesa / metropolis skyline backdrop with horizon haze
    TrackScenery.buildDistantHorizonScenery(this, this.sceneryController);
  }

  // =========================================================================
  // 1. TRACK 1: ALPINE APEX GP (GRAND PRIX CIRCUIT)
  // =========================================================================

  initAlpineSpline() {
    const points = [
      new THREE.Vector3(0, 0, 0),          // Start / Finish Line
      new THREE.Vector3(0, 0, 180),        // Straight 1
      new THREE.Vector3(30, 2, 320),       // Gentle bend
      new THREE.Vector3(120, 6, 440),      // Turn 1 entry
      new THREE.Vector3(260, 12, 480),     // Sweeping Banked Turn 1
      new THREE.Vector3(420, 18, 420),     // Turn 2 exit
      new THREE.Vector3(520, 26, 280),     // Uphill climb
      new THREE.Vector3(560, 32, 100),     // Crest
      new THREE.Vector3(520, 36, -80),     // Mountain Ridge
      new THREE.Vector3(410, 32, -220),    // Tunnel Entry
      new THREE.Vector3(280, 24, -340),    // Inside Mountain Tunnel
      new THREE.Vector3(120, 16, -390),    // Tunnel Exit
      new THREE.Vector3(-60, 10, -380),    // Downhill Esses Entry
      new THREE.Vector3(-220, 6, -320),    // Fast Chicane
      new THREE.Vector3(-360, 3, -220),    // Downhill Sweeper
      new THREE.Vector3(-450, 1, -60),     // Flat Straight
      new THREE.Vector3(-460, 0, 120),     // Hairpin Approach
      new THREE.Vector3(-380, 0, 260),     // Tight Hairpin Apex
      new THREE.Vector3(-240, 0, 240),     // Hairpin Exit
      new THREE.Vector3(-120, 0, 120),     // Final S-Bend
      // Wide U-turn south of the grid so the last corner feeds straight onto the start line
      // (the old (-40, 0, 20) point made a hairpin right at the gantry and grandstand)
      // (sweeper points lie on a 65 m-radius arc centred at (-70, -150))
      new THREE.Vector3(-130, 0, -40),     // Final Sweeper Approach
      new THREE.Vector3(-135, 0, -150),    // Final Sweeper Entry
      new THREE.Vector3(-116, 0, -196),
      new THREE.Vector3(-70, 0, -215),     // Final Sweeper Apex
      new THREE.Vector3(-24, 0, -196),
      new THREE.Vector3(-5, 0, -150)       // Final Straight Entry
    ];

    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
    this.trackLength = this.curve.getLength();
    this.sampleWaypoints();
  }

  buildAlpineMaterials() {
    this.materials.road = TrackScenery.createRoadMaterial(this, this.ownerTag);
    this.materials.curb = TrackScenery.createWornKerbMaterial('#b81e28', '#dcdfe5', this.ownerTag, 'alpine');
    this.materials.shoulder = TrackScenery.createShoulderMaterial('alpine', this.ownerTag);
    this.materials.terrain = TrackScenery.createBlendedTerrainMaterial('alpine', this.ownerTag);
    this.materials.guardrail = new THREE.MeshStandardMaterial({
      color: 0x8d99a8,
      metalness: 0.78,
      roughness: 0.34,
      side: THREE.DoubleSide
    });
    this.materials.concrete = TrackScenery.createConcreteMaterial(0x787e88, this.ownerTag);
  }

  buildAlpineTunnel() {
    // Anchored to world positions (ridge portal to tunnel exit) rather than fixed spline fractions
    const tunnelUStart = this.uNear(423, -206);
    const tunnelUEnd = this.uNear(7, -390);
    const tunnelSteps = 45;

    for (let i = 0; i < tunnelSteps; i++) {
      const u = tunnelUStart + (i / tunnelSteps) * (tunnelUEnd - tunnelUStart);
      const pt = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const up = new THREE.Vector3(0, 1, 0);

      const archGeo = new THREE.TorusGeometry(10.5, 0.8, 8, 18, Math.PI);
      const archMesh = new THREE.Mesh(archGeo, this.materials.concrete);
      archMesh.position.copy(pt).add(up.clone().multiplyScalar(1.0));
      alignAlong(archMesh.quaternion, tangent);
      this.group.add(archMesh);

      if (i % 2 === 0) {
        const lightGeo = new THREE.BoxGeometry(0.4, 0.15, 4.0);
        const lightMat = new THREE.MeshStandardMaterial({
          color: 0xffe0aa,
          emissive: 0xffaa44,
          emissiveIntensity: 4.0
        });
        const lightMesh = new THREE.Mesh(lightGeo, lightMat);
        lightMesh.position.copy(pt).add(up.clone().multiplyScalar(9.5));
        lightMesh.quaternion.copy(archMesh.quaternion);
        this.group.add(lightMesh);

        const point = new THREE.PointLight(0xffaa44, 300, 30, 2); // candela, physical falloff
        point.position.copy(lightMesh.position).sub(up.clone().multiplyScalar(0.8));
        point.visible = !this.lowPowerLighting;
        this.group.add(point);
        this.tunnelLights.push(point);
      }
    }
  }

  buildAlpineStartGantryAndGrandstands() {
    const startPt = this.curve.getPointAt(0);
    const tangent = this.getStartPose().tangent; // spline tangent at u=0 is skewed by the closing curl
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const gantryGroup = new THREE.Group();
    gantryGroup.position.copy(startPt);
    alignAlong(gantryGroup.quaternion, tangent);

    const pillarGeo = new THREE.BoxGeometry(0.8, 9.0, 0.8);
    const pL = new THREE.Mesh(pillarGeo, this.materials.guardrail);
    pL.position.set(-11.0, 4.5, 0);
    const pR = pL.clone();
    pR.position.set(11.0, 4.5, 0);
    gantryGroup.add(pL, pR);

    const beamGeo = new THREE.BoxGeometry(23.0, 1.4, 1.2);
    const beam = new THREE.Mesh(beamGeo, this.materials.guardrail);
    beam.position.set(0, 8.8, 0);
    gantryGroup.add(beam);

    const boardGeo = new THREE.BoxGeometry(14.0, 1.1, 0.3);
    const boardMat = new THREE.MeshStandardMaterial({
      color: 0x0a101d,
      emissive: 0x00ffcc,
      emissiveIntensity: 2.5
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, 8.8, -0.6);
    gantryGroup.add(board);

    this.group.add(gantryGroup);

    // Grandstands
    const standGeo = new THREE.BoxGeometry(10.0, 6.0, 60.0);
    const standMat = new THREE.MeshStandardMaterial({ color: 0x333b48, roughness: 0.8 });
    const standL = new THREE.Mesh(standGeo, standMat);
    standL.position.copy(startPt).add(right.clone().multiplyScalar(-18.0)).add(up.clone().multiplyScalar(3.0)).add(tangent.clone().multiplyScalar(30));
    alignAlong(standL.quaternion, tangent);
    standL.castShadow = true;

    const roofGeo = new THREE.BoxGeometry(11.0, 0.5, 62.0);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xd40b1e, roughness: 0.5 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.copy(standL.position).add(up.clone().multiplyScalar(3.5));
    roof.quaternion.copy(standL.quaternion);

    this.group.add(standL, roof);
  }

  buildAlpineTerrainAndTrees() {
    const profile = {
      blendDist: 22,
      shoulderDrop: -0.95,
      reliefRamp: 48,
      relief: (x, z) =>
        TrackScenery.fbm2D(x * 0.0045, z * 0.0045, 4) * 24 +
        TrackScenery.ridgeNoise2D(x * 0.0032 + 3.7, z * 0.0032 - 2.1, 3) * 24 - 7,
      wall: (farDist, x = 0, z = 0) => {
        const crag = 0.72 + 0.55 * TrackScenery.ridgeNoise2D(x * 0.0035 + 9.4, z * 0.0035 + 4.2, 3);
        return Math.min(84, Math.pow(farDist * 0.035, 1.55) * crag);
      }
    };
    this.buildTerrainMesh(profile, this.materials.terrain);
    this.buildRoadShoulderMesh(profile);
    TrackScenery.buildAlpineVegetationAndRocks(this, this.sceneryController, profile);
  }

  buildAlpineStreetlights() {
    this.buildGenericStreetlights(38, 0xddeeff, 2.5);
  }

  // =========================================================================
  // 2. TRACK 2: AKINA CANYON TOUGE (TECHNICAL MOUNTAIN DRIFT PASS)
  // =========================================================================

  initCanyonSpline() {
    const points = [
      new THREE.Vector3(0, 0, 0),         // Start Straight (Canyon Rim)
      new THREE.Vector3(0, 0, 160),       // Approach to Rim
      new THREE.Vector3(70, -2, 280),     // Canyon Descent Entry
      new THREE.Vector3(180, -6, 360),    // Sweeping Right
      new THREE.Vector3(300, -12, 340),   // Hairpin 1 (Devil's Elbow)
      new THREE.Vector3(260, -18, 220),   // Downhill Chute
      new THREE.Vector3(140, -24, 160),   // Hairpin 2 (Gorge Apex)
      new THREE.Vector3(80, -24, 30),     // Canyon Floor
      new THREE.Vector3(160, -18, -90),   // Snake S-Turn 1
      new THREE.Vector3(280, -10, -160),  // Snake S-Turn 2
      new THREE.Vector3(400, 0, -140),    // Canyon Wall Hairpin 3
      new THREE.Vector3(450, 15, -20),    // Mesa Ridge Climb
      new THREE.Vector3(420, 30, 120),    // High Plateau Straight
      new THREE.Vector3(320, 42, 250),    // Red Rock Rim
      new THREE.Vector3(200, 48, 380),    // Cliff Edge Crest
      new THREE.Vector3(50, 40, 490),     // High Canyon Curve
      new THREE.Vector3(-100, 28, 500),   // Downhill Touge Section
      new THREE.Vector3(-240, 18, 430),   // Fast Ess 1
      new THREE.Vector3(-360, 10, 310),   // Fast Ess 2
      new THREE.Vector3(-440, 4, 170),    // Canyon Arch Bridge Approach
      new THREE.Vector3(-420, 0, 30),     // Hairpin 4 (Red Arch Hairpin)
      new THREE.Vector3(-320, 0, -70),    // Canyon Basin Straight
      new THREE.Vector3(-200, 0, -130),   // Fast Sweeper
      new THREE.Vector3(-100, 0, -100),   // Final Chicane
      new THREE.Vector3(-40, 0, -30)      // Final Straight
    ];

    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
    this.trackLength = this.curve.getLength();
    this.sampleWaypoints();
  }

  buildCanyonMaterials() {
    this.materials.road = TrackScenery.createRoadMaterial(this, this.ownerTag);
    this.materials.curb = TrackScenery.createWornKerbMaterial('#c03810', '#e4dcd0', this.ownerTag, 'canyon');
    this.materials.shoulder = TrackScenery.createShoulderMaterial('canyon', this.ownerTag);
    this.materials.terrain = TrackScenery.createBlendedTerrainMaterial('canyon', this.ownerTag);
    this.materials.guardrail = new THREE.MeshStandardMaterial({
      color: 0x8e705a,
      metalness: 0.68,
      roughness: 0.48,
      side: THREE.DoubleSide
    });
    this.materials.concrete = TrackScenery.createConcreteMaterial(0x985b3c, this.ownerTag);
  }

  buildCanyonScenery() {
    // 1. Stratified Red Sandstone Canyon Terrain with Stepped Mesa Terraces & Gorge Depth
    const terraceStep = (h, step = 9.0) => {
      const idx = Math.floor(h / step);
      const f = (h / step) - idx;
      const smooth = f < 0.68 ? f * 0.32 : 0.2176 + ((f - 0.68) / 0.32) * 0.7824;
      return (idx + smooth) * step;
    };
    const profile = {
      blendDist: 20,
      shoulderDrop: -1.8,
      reliefRamp: 36,
      relief: (x, z) => {
        const raw = TrackScenery.fbm2D(x * 0.006, z * 0.006, 4) * 28 +
                    TrackScenery.ridgeNoise2D(x * 0.004 + 2.3, z * 0.004 - 5.1, 3) * 22 - 8;
        return terraceStep(raw, 8.5);
      },
      wall: (farDist, x = 0, z = 0) => {
        const mesaMod = 0.78 + 0.48 * TrackScenery.ridgeNoise2D(x * 0.0038 - 4.2, z * 0.0038 + 7.1, 3);
        const rawWall = Math.min(92, Math.pow(farDist * 0.048, 1.65) * mesaMod);
        return terraceStep(rawWall, 11.0);
      }
    };
    this.buildTerrainMesh(profile, this.materials.terrain);
    this.buildRoadShoulderMesh(profile);

    // 2. GPU-Instanced Scanned Sandstone Boulders, Cliff Ledges, Scrub Bushes & Dry Grass
    TrackScenery.buildCanyonVegetationAndRocks(this, this.sceneryController, profile);

    // 3. Canyon Stone Arch Bridge spanning over the gorge
    const bridgePt = this.curve.getPointAt(0.76);
    const bridgeTan = this.curve.getTangentAt(0.76).normalize();
    const bridgeArchGeo = new THREE.TorusGeometry(18.0, 2.2, 8, 20, Math.PI);
    const bridgeMesh = new THREE.Mesh(bridgeArchGeo, this.materials.concrete);
    bridgeMesh.position.copy(bridgePt).sub(new THREE.Vector3(0, 10, 0));
    alignAlong(bridgeMesh.quaternion, bridgeTan);
    this.group.add(bridgeMesh);

    // 4. Start Gantry with Rustic Steel Truss
    this.buildCanyonStartGantry();
  }

  buildCanyonStartGantry() {
    const startPt = this.curve.getPointAt(0);
    const tangent = this.getStartPose().tangent; // spline tangent at u=0 is skewed by the closing curl

    const gantry = new THREE.Group();
    gantry.position.copy(startPt);
    alignAlong(gantry.quaternion, tangent);

    const pillarGeo = new THREE.BoxGeometry(0.9, 8.5, 0.9);
    const pL = new THREE.Mesh(pillarGeo, this.materials.guardrail);
    pL.position.set(-9.5, 4.2, 0);
    const pR = pL.clone();
    pR.position.set(9.5, 4.2, 0);
    gantry.add(pL, pR);

    const beamGeo = new THREE.BoxGeometry(20.0, 1.2, 1.0);
    const beam = new THREE.Mesh(beamGeo, this.materials.guardrail);
    beam.position.set(0, 8.2, 0);
    gantry.add(beam);

    const boardGeo = new THREE.BoxGeometry(12.0, 1.0, 0.3);
    const boardMat = new THREE.MeshStandardMaterial({
      color: 0x110804,
      emissive: 0xff6600,
      emissiveIntensity: 2.8
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, 8.2, -0.5);
    gantry.add(board);

    this.group.add(gantry);
  }

  buildCanyonStreetlights() {
    this.buildGenericStreetlights(34, 0xffaa55, 2.2);
  }

  // =========================================================================
  // 3. TRACK 3: NEO TOKYO EXPRESSWAY (URBAN HIGH-SPEED SUPER SPEEDWAY)
  // =========================================================================

  initCitySpline() {
    const points = [
      new THREE.Vector3(0, 0, 0),         // Shuto Expressway Bay Straight (Start)
      new THREE.Vector3(0, 0, 320),       // Long 600m High Speed Straight
      new THREE.Vector3(30, 0, 580),      // High Speed Approach
      new THREE.Vector3(140, 4, 780),     // Sweeper into Waterfront
      new THREE.Vector3(340, 12, 880),    // Banked Elevated Viaduct
      new THREE.Vector3(580, 20, 830),    // Waterfront Overpass Turn
      new THREE.Vector3(760, 24, 630),    // Suspension Bridge Entry
      new THREE.Vector3(830, 24, 340),    // Across Rainbow Suspension Bridge
      new THREE.Vector3(810, 20, 20),     // Bridge Exit
      new THREE.Vector3(690, 14, -250),   // Metropolis City Loop Entry
      new THREE.Vector3(510, 8, -480),    // Downtown Skyscraper Corridor
      new THREE.Vector3(290, 4, -620),    // Neon District Straight
      new THREE.Vector3(70, 2, -660),     // City Center High Speed Run
      new THREE.Vector3(-170, 0, -600),   // West Loop Entry
      new THREE.Vector3(-370, 0, -460),   // West Loop Sweeper
      new THREE.Vector3(-510, 0, -250),   // Cloverleaf Interchange Entry
      new THREE.Vector3(-540, 6, 0),      // Cloverleaf Banked Curve
      new THREE.Vector3(-470, 12, 240),   // Elevated Highway
      new THREE.Vector3(-340, 14, 450),   // Bay View Overlook
      new THREE.Vector3(-190, 8, 480),    // Harbor Bridge
      new THREE.Vector3(-90, 4, 340),     // Harbor Exit
      // Sweep round south of the grid and onto the main straight. The old single point at
      // (-30, 0, 140) ran back down beside the straight and U-turned on the start line,
      // folding the guardrails across the grid.
      new THREE.Vector3(-110, 2, 170),    // Harbor Viaduct Descent
      // (sweeper points lie on a 65 m-radius arc centred at (-75, -170))
      new THREE.Vector3(-138, 0, -60),    // Bayside Approach
      new THREE.Vector3(-140, 0, -170),   // Bayside Sweeper Entry
      new THREE.Vector3(-121, 0, -216),
      new THREE.Vector3(-75, 0, -235),    // Bayside Sweeper Apex
      new THREE.Vector3(-29, 0, -216),
      new THREE.Vector3(-10, 0, -170)     // Final Straight Entry
    ];

    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
    this.trackLength = this.curve.getLength();
    this.sampleWaypoints();
  }

  buildCityMaterials() {
    this.materials.road = TrackScenery.createRoadMaterial(this, this.ownerTag);
    this.materials.curb = TrackScenery.createWornKerbMaterial('#00a8c2', '#dcdfe5', this.ownerTag, 'city');
    this.materials.guardrail = new THREE.MeshStandardMaterial({
      color: 0x3a4d62,
      metalness: 0.80,
      roughness: 0.32,
      side: THREE.DoubleSide
    });
    this.materials.concrete = TrackScenery.createConcreteMaterial(0x56606e, this.ownerTag);
  }

  buildCityScenery() {
    // 0. Concrete Expressway Viaduct Box-Girder Underside & Deck Coping
    this.buildCityViaductDeck();

    // 1. Rippling Tokyo Bay Water Surface beneath Expressway
    const waterGeo = new THREE.PlaneGeometry(3200, 3200);
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMat = TrackScenery.createRipplingBayWaterMaterial();
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(145, -1.2, 110);
    waterMesh.receiveShadow = true;
    this.group.add(waterMesh);

    // 2. Concrete Support Piers underneath Elevated Expressway (single GPU-instanced draw call)
    // Each pier runs from the water up to just under the deck, skipping piers over lower roads.
    const waterY = -1.2;
    const pierMatrices = [];
    const tmpMat = new THREE.Matrix4();
    const idQuat = new THREE.Quaternion();
    for (let i = 0; i < this.waypoints.length; i += 12) {
      const wp = this.waypoints[i];
      const deckY = wp.position.y - 0.5;
      if (deckY - waterY < 3.0) continue;
      const q = this.queryRoad(wp.position.x, wp.position.z, 1, this.roadWidth * 0.5 + 4.0);
      if (q.lowerRoadY !== Infinity) continue;

      const pierH = deckY - waterY;
      tmpMat.compose(
        new THREE.Vector3(wp.position.x, waterY + pierH * 0.5, wp.position.z),
        idQuat,
        new THREE.Vector3(1, pierH, 1)
      );
      pierMatrices.push(tmpMat.clone());
    }
    if (pierMatrices.length > 0) {
      const pierGeo = new THREE.CylinderGeometry(1.4, 1.8, 1.0, 10);
      const pierInst = new THREE.InstancedMesh(pierGeo, this.materials.concrete, pierMatrices.length);
      pierMatrices.forEach((m, idx) => pierInst.setMatrixAt(idx, m));
      pierInst.instanceMatrix.needsUpdate = true;
      this.group.add(pierInst);
    }

    // 3. Detailed Suspension Bridge across Tokyo Bay (caissons, X-braced A-frame pylons, hangers, necklace lights)
    TrackScenery.buildDetailedSuspensionBridge(this, this.sceneryController);

    // 4. Varied Architectural Skyscraper Skyline with Lit Night Windows & Rooftop Details
    TrackScenery.buildNeoTokyoCityscape(this, this.sceneryController);

    // 5. Overhead Expressway Sign Gantries & Neon Billboards
    TrackScenery.buildNeoTokyoBillboards(this, this.sceneryController);

    // 6. Start / Finish Digital Highway Toll Gantry
    this.buildCityStartGantry();
  }

  buildCityStartGantry(boardColor = 0x00f0ff) {
    const startPt = this.curve.getPointAt(0);
    const tangent = this.getStartPose().tangent; // spline tangent at u=0 is skewed by the closing curl

    const gantry = new THREE.Group();
    gantry.position.copy(startPt);
    alignAlong(gantry.quaternion, tangent);

    const pillarGeo = new THREE.BoxGeometry(1.0, 9.5, 1.0);
    const pL = new THREE.Mesh(pillarGeo, this.materials.guardrail);
    pL.position.set(-12.0, 4.75, 0);
    const pR = pL.clone();
    pR.position.set(12.0, 4.75, 0);
    gantry.add(pL, pR);

    const beamGeo = new THREE.BoxGeometry(26.0, 1.5, 1.2);
    const beam = new THREE.Mesh(beamGeo, this.materials.guardrail);
    beam.position.set(0, 9.2, 0);
    gantry.add(beam);

    const boardGeo = new THREE.BoxGeometry(16.0, 1.2, 0.3);
    const boardMat = new THREE.MeshStandardMaterial({
      color: 0x08101a,
      emissive: boardColor,
      emissiveIntensity: 3.2
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, 9.2, -0.6);
    gantry.add(board);

    this.group.add(gantry);
  }

  buildCityStreetlights() {
    this.buildGenericStreetlights(42, 0x00f0ff, 2.6);
  }

  // =========================================================================
  // 4. TRACK 4: MARINA BAY STREET CIRCUIT (SINGAPORE)
  // =========================================================================

  initSingaporeSpline() {
    const points = [];
    for (let i = 0; i < SINGAPORE_POINTS.length; i += 3) {
      points.push(new THREE.Vector3(SINGAPORE_POINTS[i], SINGAPORE_POINTS[i + 1], SINGAPORE_POINTS[i + 2]));
    }
    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
    this.trackLength = this.curve.getLength();
    this.curvatureDelta = 25 / this.trackLength;
    this.waypointCount = Math.round(this.trackLength / 4.0); // ~4 m apart on the long street circuit
    // ~1 road segment per 3.4 m (6 m on low tiers) so 90-degree street corners stay smooth
    const lowTier = this.quality === 'mobile' || this.quality === 'medium';
    this.segments = Math.max(this.segments, Math.round(this.trackLength / (lowTier ? 6.0 : 3.4)));
    this.sampleWaypoints();
  }

  buildSingaporeMaterials() {
    this.materials.road = TrackScenery.createRoadMaterial(this, this.ownerTag);
    this.materials.curb = TrackScenery.createWornKerbMaterial('#c8102e', '#eef0f2', this.ownerTag, 'singapore');
    this.materials.guardrail = new THREE.MeshStandardMaterial({
      color: 0x5a6470,
      metalness: 0.75,
      roughness: 0.38,
      side: THREE.DoubleSide
    });
    this.materials.concrete = TrackScenery.createConcreteMaterial(0x9ea2a6, this.ownerTag);
    this.materials.shoulder = TrackScenery.createShoulderMaterial('singapore', this.ownerTag);
    this.materials.terrain = TrackScenery.createBlendedTerrainMaterial('singapore', this.ownerTag);
  }

  buildSingaporeScenery() {
    const water = MarinaBayScenery.waterMask;
    // Flat city ground that dips under Marina Bay and the Singapore River
    const profile = {
      blendDist: 8.0,
      shoulderDrop: 0.0,
      reliefRamp: 10.0,
      relief: () => 0.0,
      wall: () => 0.0,
      // Land stays level with the streets; the bay and the river (which keeps flowing under the
      // Anderson and Esplanade bridges, inside the road corridor) drop to the water bed
      post: (x, z, h) => {
        const w = water(x, z);
        const land = Math.max(h, -0.7);
        return w > 0 ? land * (1 - w) - 6.0 * w : land;
      }
    };
    this.terrainSize = 2600;
    this.terrainCenter = new THREE.Vector3(0, 0, 250);
    this.buildTerrainMesh(profile, this.materials.terrain);
    this.buildRoadShoulderMesh(profile);
    this.buildBridgeDecks(profile);
    MarinaBayScenery.build(this, this.sceneryController);
    this.buildCityStartGantry(0xff2850);
    this.floodFill = new THREE.HemisphereLight(0xfff2e0, 0x30343a, 0);
    this.floodFill.visible = false;
    this.group.add(this.floodFill);
  }

  // Concrete deck under the road wherever it crosses water (road ribbons are paper-thin)
  buildBridgeDecks(profile) {
    const segs = this.segments;
    const hw = this.roadWidth * 0.5;
    const over = new Uint8Array(segs + 1);
    for (let i = 0; i <= segs; i++) {
      const pt = this.curve.getPointAt((i % segs) / segs);
      over[i] = this.terrainHeightAt(pt.x, pt.z, profile) < pt.y - 2.0 ? 1 : 0;
    }
    const profilePts = [
      [-(hw + 2.3), 0.30], [-(hw + 2.3), -0.55], [-(hw - 0.5), -1.35],
      [(hw - 0.5), -1.35], [(hw + 2.3), -0.55], [(hw + 2.3), 0.30]
    ];
    const cols = profilePts.length;
    const verts = [], uvs = [], idx = [];
    let i = 0;
    while (i < segs) {
      if (!over[i]) { i++; continue; }
      let start = Math.max(0, i - 4), end = i;
      while (end < segs && over[end]) end++;
      end = Math.min(segs, end + 4);
      const base = verts.length / 3;
      for (let k = start; k <= end; k++) {
        const { pt, bankedRight, bankedUp } = this.bankFrameAt(k / segs);
        profilePts.forEach(([lat, upOff], c) => {
          const v = pt.clone().addScaledVector(bankedRight, lat).addScaledVector(bankedUp, upOff);
          verts.push(v.x, v.y, v.z);
          uvs.push(c / (cols - 1) * 3.0, k * (this.trackLength / segs) / 8.0);
        });
        if (k < end) {
          const r1 = base + (k - start) * cols, r2 = r1 + cols;
          for (let c = 0; c < cols - 1; c++) {
            idx.push(r1 + c, r2 + c, r1 + c + 1, r1 + c + 1, r2 + c, r2 + c + 1);
          }
        }
      }
      i = end + 1;
    }
    if (!verts.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const deck = new THREE.Mesh(geo, this.materials.concrete);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);
  }

  // =========================================================================
  // SHARED ROAD GEOMETRY BUILDERS
  // =========================================================================

  sampleWaypoints() {
    const sampleCount = this.waypointCount || 600;
    for (let i = 0; i < sampleCount; i++) {
      const u = i / sampleCount;
      const f = this.bankFrameAt(u);

      this.waypoints.push({
        u: u,
        position: f.pt,
        tangent: f.tangent,
        right: f.right,
        bankSlope: f.bankedRight.y, // height change per metre across the banked road
        normal: f.normal,
        distance: u * this.trackLength
      });
    }
  }

  // Centre point and axes of the (banked) road surface at spline parameter u.
  // Road, curbs, rails, terrain and physics all use this so they agree on the surface.
  bankFrameAt(u) {
    u = ((u % 1.0) + 1.0) % 1.0;
    const pt = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const bankAngle = Math.max(-0.12, Math.min(0.12, this.calculateCurvature(u) * (this.bankScale ?? 14.0)));
    const bankedRight = right.clone().applyAxisAngle(tangent, bankAngle);
    return {
      pt,
      tangent,
      right,
      bankedRight,
      bankedUp: up.clone().applyAxisAngle(tangent, bankAngle),
      normal: new THREE.Vector3().crossVectors(bankedRight, tangent).normalize() // across the slope and the banking
    };
  }

  // Where a car sits on the road surface: `lateral` metres right of the centre line (same sign as
  // queryRoad's sideDist), its origin `rideHeight` above the surface. The orientation follows the
  // slope and the banking, so all four tyres touch the road.
  surfacePose(u, lateral, rideHeight, outPos, outQuat) {
    const f = this.bankFrameAt(u);
    outPos.copy(f.pt)
      .addScaledVector(f.bankedRight, lateral)
      .addScaledVector(f.bankedUp, 0.14) // road deck thickness (see buildRoad)
      .addScaledVector(f.normal, rideHeight);
    if (outQuat) {
      alignAlong(outQuat, f.tangent, false);
      outQuat.premultiply(_tiltQuat.setFromUnitVectors(_worldUp, f.normal));
    }
    return f;
  }

  // Horizontal proximity query against the road centre line.
  // lowerRoadRadius: also report the lowest road (>2 m below the nearest one) within this radius.
  queryRoad(x, z, step = 1, lowerRoadRadius = 0) {
    let bestSq = Infinity;
    let best = this.waypoints[0];
    for (let i = 0; i < this.waypoints.length; i += step) {
      const p = this.waypoints[i].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = this.waypoints[i];
      }
    }

    let lowerRoadY = Infinity;
    if (lowerRoadRadius > 0) {
      const rSq = lowerRoadRadius * lowerRoadRadius;
      for (let i = 0; i < this.waypoints.length; i += step) {
        const p = this.waypoints[i].position;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz < rSq && p.y < best.position.y - 2.0) {
          lowerRoadY = Math.min(lowerRoadY, p.y);
        }
      }
    }

    const sideDist = (x - best.position.x) * best.right.x + (z - best.position.z) * best.right.z;
    return { dist: Math.sqrt(bestSq), waypoint: best, sideDist, lowerRoadY };
  }

  // Spline parameter of the road point nearest to world (x, z)
  uNear(x, z) {
    return this.queryRoad(x, z).waypoint.u;
  }

  // True if a footprint of the given radius at (x, z) stays clear of every part of the road and its barriers
  isClearOfRoad(x, z, radius) {
    return this.queryRoad(x, z).dist > this.roadWidth * 0.5 + 2.5 + radius;
  }

  // Terrain height measured relative to the nearest road, so the ground always sits just below the
  // asphalt and only rises into hills/cliffs well away from it. (The old absolute-height version put
  // Akina's terrain up to 54 m above the road, where its culled back faces showed the sky.)
  terrainHeightAt(x, z, profile) {
    const halfWidth = this.roadWidth * 0.5;
    const corridor = halfWidth + 5.0;
    const q = this.queryRoad(x, z, 2, corridor + 12);
    const wp = q.waypoint;

    // Follow the road's banking across the corridor, 0.6 m under the surface
    const side = Math.max(-(halfWidth + 2.0), Math.min(halfWidth + 2.0, q.sideDist));
    const base = wp.position.y + wp.bankSlope * side - 0.6;

    let h = base;
    if (q.dist > corridor) {
      const t = Math.min(1.0, (q.dist - corridor) / profile.blendDist);
      const s = t * t * (3.0 - 2.0 * t);
      const farDist = Math.max(0, q.dist - corridor - profile.blendDist);
      h = base + s * profile.shoulderDrop
        + profile.relief(x, z) * Math.min(1.0, farDist / profile.reliefRamp)
        + profile.wall(farDist, x, z);
    }

    // Never cover a lower stretch of road that passes nearby
    if (q.lowerRoadY !== Infinity) {
      h = Math.min(h, q.lowerRoadY - 1.5);
    }
    // Track-specific shaping (e.g. a river flowing under a bridge, inside the road corridor)
    if (profile.post) h = profile.post(x, z, h, q);
    return h;
  }

  buildTerrainMesh(profile, material) {
    const size = this.terrainSize || 1680;
    const gridSegs = Math.round(((this.quality === 'mobile' || this.quality === 'medium') ? 120 : 200) * Math.sqrt(size / 1680));
    const terrainGeo = new THREE.PlaneGeometry(size, size, gridSegs, gridSegs);
    terrainGeo.rotateX(-Math.PI * 0.5);
    if (this.terrainCenter) terrainGeo.translate(this.terrainCenter.x, 0, this.terrainCenter.z);

    const halfWidth = this.roadWidth * 0.5;
    const posAttr = terrainGeo.attributes.position;
    const roadDists = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, this.terrainHeightAt(vx, vz, profile));
      roadDists[i] = Math.max(0, this.queryRoad(vx, vz, 3).dist - halfWidth);
    }
    terrainGeo.setAttribute('aRoadDist', new THREE.BufferAttribute(roadDists, 1));
    terrainGeo.computeVertexNormals();

    const terrain = new THREE.Mesh(terrainGeo, material);
    terrain.receiveShadow = true;
    this.group.add(terrain);
    this.terrainProfile = profile;

    // Where the road crosses high over a lower stretch, the ground is kept down for the lower road,
    // so hold the upper deck up with piers (never standing on the lower road itself)
    for (let i = 0; i < this.waypoints.length; i += 6) {
      const wp = this.waypoints[i];
      const deckY = wp.position.y - 0.5;
      const groundY = this.terrainHeightAt(wp.position.x, wp.position.z, profile);
      if (deckY - groundY < 3.0) continue;
      const q = this.queryRoad(wp.position.x, wp.position.z, 1, this.roadWidth * 0.5 + 4.0);
      if (q.lowerRoadY !== Infinity) continue;

      const pierH = deckY - groundY + 1.0;
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, pierH, 8), this.materials.concrete);
      pier.position.set(wp.position.x, groundY - 1.0 + pierH * 0.5, wp.position.z);
      pier.castShadow = true;
      this.group.add(pier);
    }
    return terrain;
  }

  /**
   * Continuous worn gravel/dirt roadside shoulder ribbon on both sides of the circuit,
   * bridging seamlessly from under the outer kerb edge down onto the natural terrain.
   */
  buildRoadShoulderMesh(profile) {
    if (!this.materials.shoulder) return;
    const segs = this.segments;
    const roadHalfWidth = this.roadWidth * 0.5;
    const offsets = [1.05, 2.2, 4.1, 6.8]; // metres past asphalt edge
    const cols = offsets.length;
    const vScale = Math.round(this.trackLength / 4.0);

    for (let side = -1; side <= 1; side += 2) {
      const geo = new THREE.BufferGeometry();
      const verts = [];
      const uvs = [];
      const indices = [];

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const { pt, bankedRight, bankedUp } = this.bankFrameAt(u);

        for (let c = 0; c < cols; c++) {
          const tAcross = c / (cols - 1);
          const lat = side * (roadHalfWidth + offsets[c]);
          const p = pt.clone().addScaledVector(bankedRight, lat);

          // Inner lip hugs under the kerb; outer edge settles onto the terrain surface
          const roadDeckY = p.y + bankedUp.y * (0.09 - 0.14 * tAcross);
          const terrY = profile ? (this.terrainHeightAt(p.x, p.z, profile) + 0.04) : (roadDeckY - 0.45);
          // Don't drape a shoulder up over an elevated bridge pier gap
          const drop = roadDeckY - terrY;
          if (drop > 3.2) {
            p.y = roadDeckY - tAcross * 0.55;
          } else {
            const blend = tAcross * tAcross * (3.0 - 2.0 * tAcross);
            p.y = roadDeckY * (1.0 - blend) + (terrY - 0.06 * tAcross) * blend;
          }

          verts.push(p.x, p.y, p.z);
          uvs.push(tAcross, u * vScale);
        }

        if (i < segs) {
          const r1 = i * cols;
          const r2 = (i + 1) * cols;
          for (let c = 0; c < cols - 1; c++) {
            if (side > 0) {
              indices.push(r1 + c, r1 + c + 1, r2 + c);
              indices.push(r1 + c + 1, r2 + c + 1, r2 + c);
            } else {
              indices.push(r1 + c, r2 + c, r1 + c + 1);
              indices.push(r1 + c + 1, r2 + c, r2 + c + 1);
            }
          }
        }
      }

      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, this.materials.shoulder);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /**
   * Concrete expressway viaduct deck apron & box-girder spine under Neo Tokyo's elevated roadway.
   */
  buildCityViaductDeck() {
    const segs = this.segments;
    const hw = this.roadWidth * 0.5;
    // Cross-section profile around underside of viaduct deck: [lateralOffset, upOffset, uCoord]
    const profilePts = [
      [-(hw + 2.1),  0.32, 0.0],
      [-(hw + 2.1), -0.22, 0.14],
      [-(hw - 1.4), -0.88, 0.36],
      [ (hw - 1.4), -0.88, 0.64],
      [ (hw + 2.1), -0.22, 0.86],
      [ (hw + 2.1),  0.32, 1.0]
    ];
    const cols = profilePts.length;
    const vRepeats = Math.round(this.trackLength / 8.0);
    const verts = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const { pt, bankedRight, bankedUp } = this.bankFrameAt(u);
      for (let c = 0; c < cols; c++) {
        const [lat, upOff, uTex] = profilePts[c];
        const v = pt.clone().addScaledVector(bankedRight, lat).addScaledVector(bankedUp, upOff);
        verts.push(v.x, v.y, v.z);
        uvs.push(uTex * 3.0, u * vRepeats);
      }
      if (i < segs) {
        const r1 = i * cols;
        const r2 = (i + 1) * cols;
        for (let c = 0; c < cols - 1; c++) {
          indices.push(r1 + c, r2 + c, r1 + c + 1);
          indices.push(r1 + c + 1, r2 + c, r2 + c + 1);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const deck = new THREE.Mesh(geo, this.materials.concrete);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);
  }

  // Pick a random roadside spot that keeps an object of the given radius off every part of the track
  findRoadsidePosition(minOffset, spread, radius, attempts = 12) {
    for (let a = 0; a < attempts; a++) {
      const u = Math.random();
      const pt = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
      const side = Math.random() > 0.5 ? 1 : -1;
      const offset = (this.roadWidth * 0.5 + minOffset + Math.random() * spread) * side;
      const pos = pt.clone().add(right.multiplyScalar(offset));
      if (this.isClearOfRoad(pos.x, pos.z, radius)) return pos;
    }
    return null;
  }

  createCurbMaterial(col1, col2) {
    const curbCanvas = document.createElement('canvas');
    curbCanvas.width = 128;
    curbCanvas.height = 256;
    const cctx = curbCanvas.getContext('2d');
    cctx.fillStyle = col1;
    cctx.fillRect(0, 0, 128, 128);
    cctx.fillStyle = col2;
    cctx.fillRect(0, 128, 128, 128);

    const curbTex = new THREE.CanvasTexture(curbCanvas);
    curbTex.colorSpace = THREE.SRGBColorSpace;
    curbTex.anisotropy = 8; // keeps markings sharp at grazing angles (clamped to the GPU maximum)
    curbTex.wrapS = THREE.RepeatWrapping;
    curbTex.wrapT = THREE.RepeatWrapping;
    curbTex.repeat.set(1, 1);

    return new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
  }

  buildRoadMesh() {
    const roadHalfWidth = this.roadWidth * 0.5;
    const segs = this.segments;
    const strips = 6; // 7 vertices across width for smooth banking, crown & racing-line wear
    const cols = strips + 1;
    const geometry = new THREE.BufferGeometry();

    this.roadTelemetry = TrackScenery.computeRoadTelemetryProfile(this, segs);
    const { lineCenter, brakeWear } = this.roadTelemetry;

    const vertices = [];
    const uvs = [];
    const roadInfo = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const { pt, bankedRight, bankedUp } = this.bankFrameAt(u);
      const lc = lineCenter[i];
      const bw = brakeWear[i];

      for (let c = 0; c < cols; c++) {
        const across01 = c / strips;
        const acrossCentered = across01 - 0.5; // -0.5 (left) .. +0.5 (right)
        // Subtle 2 cm road drainage crown (imperceptible to tyre contact, natural for specular & rain)
        const crown = Math.cos(acrossCentered * Math.PI) * 0.02;
        const v = pt.clone()
          .addScaledVector(bankedRight, acrossCentered * this.roadWidth)
          .addScaledVector(bankedUp, 0.14 + crown);

        vertices.push(v.x, v.y, v.z);
        uvs.push(across01, u * 90);
        roadInfo.push(acrossCentered, lc, bw, u);
      }

      if (i < segs) {
        const row1 = i * cols;
        const row2 = (i + 1) * cols;
        for (let c = 0; c < strips; c++) {
          indices.push(row1 + c, row1 + c + 1, row2 + c);
          indices.push(row1 + c + 1, row2 + c + 1, row2 + c);
        }
      }
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aRoadInfo', new THREE.Float32BufferAttribute(roadInfo, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const roadMesh = new THREE.Mesh(geometry, this.materials.road);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);
  }

  calculateCurvature(u) {
    // +-1% of the lap (25 m on a 2.5 km circuit); long circuits use a fixed distance instead so
    // corners are not smeared over 100 m
    const delta = this.curvatureDelta || 0.01;
    const t1 = this.curve.getTangentAt((u - delta + 1.0) % 1.0); // wrap: the circuit is closed
    const t2 = this.curve.getTangentAt((u + delta) % 1.0);
    const cross = new THREE.Vector3().crossVectors(t1, t2);
    return cross.y;
  }

  buildCurbsAndBarriers() {
    const segs = this.segments;
    const roadHalfWidth = this.roadWidth * 0.5;
    const blockCycles = Math.max(80, Math.round(this.trackLength / 3.2));
    // 3D bevelled kerb cross-section: [outwardMetres, upMetres, uTex]
    const kerbProfile = [
      [-0.02, 0.14,  0.0],   // inner lip tucked cleanly at asphalt edge
      [ 0.52, 0.215, 0.42],  // angled rumble face
      [ 1.24, 0.22,  0.86],  // flat kerb top
      [ 1.44, 0.04,  1.0]    // outer drop into shoulder
    ];
    const kCols = kerbProfile.length;

    for (let side = -1; side <= 1; side += 2) {
      const curbGeo = new THREE.BufferGeometry();
      const curbVerts = [], curbUvs = [], curbWear = [], curbIdx = [];

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const { pt, bankedRight: right, bankedUp } = this.bankFrameAt(u);

        // Corner apex & exit kerbs take heavy tyre scuffing
        const curv = this.roadTelemetry ? this.roadTelemetry.smoothCurv[i % segs] : this.calculateCurvature(u);
        const isInsideApex = (side * (-curv)) > 0.004;
        const apexStrength = Math.min(1.0, Math.abs(curv) * (isInsideApex ? 42.0 : 22.0));
        const wearVal = 0.15 + 0.85 * apexStrength;

        for (let c = 0; c < kCols; c++) {
          const [outM, upM, uTex] = kerbProfile[c];
          const kv = pt.clone()
            .addScaledVector(right, side * (roadHalfWidth + outM))
            .addScaledVector(bankedUp, upM);
          curbVerts.push(kv.x, kv.y, kv.z);
          curbUvs.push(uTex, u * blockCycles);
          curbWear.push(wearVal);
        }

        if (i < segs) {
          const kr1 = i * kCols;
          const kr2 = (i + 1) * kCols;
          for (let c = 0; c < kCols - 1; c++) {
            if (side > 0) {
              curbIdx.push(kr1 + c, kr1 + c + 1, kr2 + c);
              curbIdx.push(kr1 + c + 1, kr2 + c + 1, kr2 + c);
            } else {
              curbIdx.push(kr1 + c, kr2 + c, kr1 + c + 1);
              curbIdx.push(kr1 + c + 1, kr2 + c, kr2 + c + 1);
            }
          }
        }
      }

      curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
      curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
      curbGeo.setAttribute('aKerbWear', new THREE.Float32BufferAttribute(curbWear, 1));
      curbGeo.setIndex(curbIdx);
      curbGeo.computeVertexNormals();
      const curbMesh = new THREE.Mesh(curbGeo, this.materials.curb);
      curbMesh.receiveShadow = true;
      this.group.add(curbMesh);
    }

    // Build 3D corrugated W-beam Armco / concrete New Jersey barriers, FIA catch fences & corner signage
    TrackScenery.buildUpgradedBarriersFencesAndSigns(this);
  }

  buildGenericStreetlights(count, lampColor = 0xddeeff, spotIntensity = 2.5) {
    const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 14.0, 8);
    const armGeo = new THREE.BoxGeometry(4.0, 0.25, 0.25);
    const lampGeo = new THREE.BoxGeometry(1.8, 0.2, 0.8);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: lampColor,
      emissiveIntensity: 4.0
    });

    const poleMats = [];
    const armMats = [];
    const lampMats = [];
    const idQuat = new THREE.Quaternion();
    const oneScale = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < count; i++) {
      const u = i / count;
      if (this.trackId === 'alpine' && this._tunnelSpan && u >= this._tunnelSpan[0] && u <= this._tunnelSpan[1]) {
        continue;
      }
      const pt = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

      // Alternate sides, but use the other side (or skip) if the pole would stand on another stretch of road
      const preferred = (i % 2 === 0) ? 1 : -1;
      const poleOffset = this.roadWidth * 0.5 + 3.2;
      let side = 0;
      for (const s of [preferred, -preferred]) {
        const p = pt.clone().add(right.clone().multiplyScalar(s * poleOffset));
        if (this.queryRoad(p.x, p.z).dist > poleOffset - 0.5) { side = s; break; }
      }
      if (side === 0) continue;
      const polePos = pt.clone().add(right.clone().multiplyScalar(side * poleOffset));

      // 14 m pole sunk 2 m so its foot meets the ground beside banked corners
      const pCenter = polePos.clone().add(up.clone().multiplyScalar(5.0));
      poleMats.push(new THREE.Matrix4().compose(pCenter, idQuat, oneScale));

      const armPos = pCenter.clone().add(up.clone().multiplyScalar(6.8)).add(right.clone().multiplyScalar(-side * 1.5));
      const armQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), right.clone().multiplyScalar(-side));
      armMats.push(new THREE.Matrix4().compose(armPos, armQuat, oneScale));

      const lampPos = armPos.clone().sub(up.clone().multiplyScalar(0.2));
      lampMats.push(new THREE.Matrix4().compose(lampPos, armQuat, oneScale));

      const spot = new THREE.SpotLight(lampColor, spotIntensity * STREETLIGHT_CANDELA, 50, Math.PI * 0.28, 0.4, 2);
      spot.position.copy(lampPos);
      spot.target.position.copy(pt);
      this.group.add(spot.target);
      this.group.add(spot);
      this.streetlightSpots.push(spot);
    }

    if (poleMats.length > 0) {
      const poleInst = new THREE.InstancedMesh(poleGeo, this.materials.guardrail, poleMats.length);
      const armInst  = new THREE.InstancedMesh(armGeo, this.materials.guardrail, armMats.length);
      const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, lampMats.length);
      poleMats.forEach((m, idx) => poleInst.setMatrixAt(idx, m));
      armMats.forEach((m, idx) => armInst.setMatrixAt(idx, m));
      lampMats.forEach((m, idx) => lampInst.setMatrixAt(idx, m));
      poleInst.castShadow = this.quality !== 'mobile';
      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      lampInst.instanceMatrix.needsUpdate = true;
      this.group.add(poleInst, armInst, lampInst);
      this.streetlightLamps.push(lampInst);
    }
  }

  // Phones: hide the real light sources (each one adds per-pixel cost to every surface);
  // the lamp and tunnel light meshes keep glowing so the scene still reads as lit
  setLowPowerLighting(enabled) {
    this.lowPowerLighting = enabled;
    this.tunnelLights.forEach(l => { l.visible = !enabled; });
    this.streetlightSpots.forEach(s => { s.visible = !enabled && s.intensity > 0; });
  }

  setStreetlightsActive(active, intensity = 2.5) {
    if (this.streetlightSpots) {
      this.streetlightSpots.forEach(s => {
        s.visible = active && !this.lowPowerLighting;
        s.intensity = active ? intensity * STREETLIGHT_CANDELA : 0.0;
      });
    }
    if (this.streetlightLamps) {
      this.streetlightLamps.forEach(l => {
        if (l.material) {
          l.material.emissiveIntensity = active ? Math.min(4.0, intensity * 1.5) : 0.0;
        }
      });
    }
  }

  // Grid pose for the player. The centripetal spline curls sharply in the first few metres
  // around the closing control point, so the tangent at u=0 can point up to ~80 deg off the
  // straight; aim along the chord to a point just down the road instead.
  getStartPose() {
    const position = this.curve.getPointAt(0);
    const ahead = this.curve.getPointAt(0.01).sub(position);
    ahead.y = 0;
    const tangent = ahead.normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    return { position, angle: Math.atan2(tangent.x, tangent.z), tangent, right };
  }

  getTrackInfoAt(carPos) {
    let bestDistSq = Infinity;
    let bestIdx = 0;

    // Weight vertical distance 3x so cars at the edge of an overpass never snap to a lower road deck
    const metricSq = (p) => {
      const dx = carPos.x - p.x;
      const dy = carPos.y - p.y;
      const dz = carPos.z - p.z;
      return dx * dx + dz * dz + dy * dy * 9.0;
    };

    for (let i = 0; i < this.waypoints.length; i += 3) {
      const dSq = metricSq(this.waypoints[i].position);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    // Refine around the coarse match, wrapping across the start/finish seam
    const n = this.waypoints.length;
    const coarseIdx = bestIdx;
    for (let k = -4; k <= 4; k++) {
      const i = (coarseIdx + k + n) % n;
      const dSq = metricSq(this.waypoints[i].position);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    const wp = this.waypoints[bestIdx];
    const toCar = carPos.clone().sub(wp.position);
    const distFromCenter = toCar.dot(wp.right);

    // Interpolate height along the tangent so the car doesn't step between waypoints on slopes
    const along = toCar.dot(wp.tangent);
    const horiz = Math.max(0.2, Math.hypot(wp.tangent.x, wp.tangent.z));
    const elevation = wp.position.y + along * (wp.tangent.y / horiz)
      + Math.max(-this.roadWidth * 0.5, Math.min(this.roadWidth * 0.5, distFromCenter)) * wp.bankSlope; // banked surface

    return {
      elevation: elevation + 0.14,
      tangent: wp.tangent,
      trackRight: wp.right,
      normal: wp.normal, // road surface normal (slope and banking)
      roadWidth: this.roadWidth,
      distFromCenter: distFromCenter,
      waypointIndex: bestIdx,
      progressU: wp.u,
      distance: wp.distance
    };
  }
}

window.RaceTrack = RaceTrack;