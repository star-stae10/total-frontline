import * as THREE from "three";
import { MAP, heightAt } from "./map.js";
import { groundRay, structureHit } from "./logic/spatial.js";
import { buildTerrain, lighting, visibleHeight } from "./art/terrain.js";
import { buildScenery } from "./art/scenery.js";
import {
  makeForces,
  makeHelicopter,
  makeTankPreview,
  makeViewmodels,
  TEAM_COLORS,
} from "./art/models.js";
import { Effects } from "./art/effects.js";
import { TitanVisuals } from "./art/titan.js";
import { SiegeVisuals } from "./art/siege.js";
import {
  animateSuit,
  makeSuit,
  makeSuitStation,
  SUIT_BODY_REVEAL,
} from "./art/suit.js";
import { SUIT } from "./logic/suit.js";

const QUALITY = {
  low: { pixelRatio: 0.82, distance: 540 },
  medium: { pixelRatio: 1.16, distance: 850 },
  high: { pixelRatio: 1.5, distance: 1050 },
  ultra: { pixelRatio: 1.8, distance: 1300 },
};
const SHADOW = { off: 0, low: 512, medium: 1024, high: 2048 };
const UP = new THREE.Vector3(0, 1, 0);

function addLight(scene) {
  scene.add(new THREE.HemisphereLight(lighting.sky, lighting.ground, 2.05));
  scene.add(new THREE.AmbientLight(0x9eafbd, 0.44));
  const sun = new THREE.DirectionalLight(lighting.sun, 2.12);
  sun.shadow.camera.left = -59;
  sun.shadow.camera.right = 59;
  sun.shadow.camera.top = 59;
  sun.shadow.camera.bottom = -59;
  sun.shadow.camera.near = 3;
  sun.shadow.camera.far = 320;
  sun.shadow.normalBias = 0.26;
  sun.shadow.bias = -0.00019;
  sun.shadow.radius = 2;
  sun.position.copy(lighting.direction).multiplyScalar(145);
  scene.add(sun, sun.target);
  return sun;
}

function block(group, color, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color }),
  );
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function cylinder(group, color, start, end, radius, sides = 7) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const axis = b.clone().sub(a);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, axis.length(), sides),
    new THREE.MeshLambertMaterial({ color }),
  );
  mesh.position.copy(a.add(b).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(UP, axis.normalize());
  group.add(mesh);
  return mesh;
}

function makeFlag(scene, x, z, team, pointId = null) {
  const group = new THREE.Group();
  group.position.set(x, visibleHeight(x, z), z);
  block(group, 0x83867a, 1.24, 0.35, 1.24, 0, 0.16, 0);
  cylinder(group, 0x566062, [0, 0, 0], [0, 8.2, 0], 0.067);
  cylinder(group, 0xc1aa78, [0, 8.15, 0], [0, 8.36, 0], 0.13);
  const geometry = new THREE.PlaneGeometry(2.85, 1.36, 12, 4).translate(
    1.46,
    7.28,
    0,
  );
  const material = new THREE.MeshLambertMaterial({
    color: TEAM_COLORS[team ?? "neutral"],
    side: THREE.DoubleSide,
  });
  const pennant = new THREE.Mesh(geometry, material);
  group.add(pennant);
  const stripe = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 1.38, 3, 4).translate(0.31, 7.28, 0.011),
    new THREE.MeshLambertMaterial({ color: 0xe2d9bc, side: THREE.DoubleSide }),
  );
  group.add(stripe);
  group.rotation.y = -0.25;
  scene.add(group);
  return { group, pennant, stripe, pointId, team };
}

function waveFlag(flag, elapsed, owner) {
  if (flag.team !== owner) {
    flag.pennant.material.color.setHex(TEAM_COLORS[owner ?? "neutral"]);
    flag.team = owner;
  }
  for (const mesh of [flag.pennant, flag.stripe]) {
    const pos = mesh.geometry.getAttribute("position");
    for (let index = 0; index < pos.count; index++) {
      const x = pos.getX(index);
      const y = pos.getY(index);
      const ripple =
        Math.sin(elapsed * 4.3 - x * 2.1 + y) * 0.18 +
        Math.sin(elapsed * 2.8 - x * 4.1) * 0.062;
      pos.setZ(index, (ripple * x) / 1.3 + (mesh === flag.stripe ? 0.014 : 0));
    }
    pos.needsUpdate = true;
  }
}

function makeFacility(scene, info) {
  const { kind } = info;
  if (kind === "suit-station") {
    const station = makeSuitStation(info.team ?? "neutral");
    scene.add(station.group);
    return { ...station, rotors: [] };
  }
  const group = new THREE.Group();
  const symbol = new THREE.Group();
  group.add(symbol);
  const green = 0x637359;
  const metal = 0x343e39;
  const fabric = 0xa99b76;
  let badge;
  const rotors = [];
  if (kind === "helicopter") {
    const helicopter = makeHelicopter(info.team);
    symbol.add(helicopter.group);
    scene.add(group);
    return { group, symbol, rotors, helicopter };
  }
  if (kind === "drone-airframe") {
    const shell = 0x394a51;
    const carbon = 0x212a2e;
    block(symbol, shell, 0.58, 0.23, 0.9, 0, 0.04, 0);
    block(symbol, 0x71848a, 0.44, 0.1, 0.53, 0, 0.2, 0.03);
    block(symbol, carbon, 0.4, 0.115, 0.45, 0, -0.11, 0.14);
    block(symbol, 0x181e22, 0.25, 0.19, 0.22, 0, -0.12, -0.42);
    cylinder(symbol, 0x597f8c, [0, -0.12, -0.53], [0, -0.12, -0.58], 0.07, 12);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const x = side * 0.56;
        const z = end * 0.47;
        cylinder(
          symbol,
          carbon,
          [side * 0.16, 0.04, end * 0.14],
          [x, 0.08, z],
          0.05,
        );
        cylinder(symbol, shell, [x, 0.02, z], [x, 0.19, z], 0.095, 10);
        const rotor = new THREE.Group();
        rotor.position.set(x, 0.21, z);
        block(rotor, carbon, 0.59, 0.019, 0.056, 0, 0, 0);
        block(rotor, carbon, 0.056, 0.019, 0.59, 0, 0, 0);
        symbol.add(rotor);
        rotors.push(rotor);
      }
      cylinder(
        symbol,
        carbon,
        [side * 0.22, -0.06, 0.12],
        [side * 0.34, -0.23, 0.12],
        0.026,
      );
      cylinder(
        symbol,
        carbon,
        [side * 0.34, -0.23, -0.18],
        [side * 0.34, -0.23, 0.38],
        0.026,
      );
      block(
        symbol,
        side < 0 ? 0xec6856 : 0x66e2b2,
        0.078,
        0.048,
        0.075,
        side * 0.35,
        0.08,
        0.4,
      );
    }
    badge = block(symbol, 0xffffff, 0.3, 0.018, 0.2, 0, 0.26, 0.06);
  } else if (kind === "drone") {
    block(group, metal, 1.8, 1.1, 0.9, 0, 0.57, 0);
    block(group, 0x759f94, 1.15, 0.55, 0.09, 0, 1.07, 0.47);
    cylinder(group, metal, [0.75, 1.02, 0], [0.79, 1.95, 0], 0.045);
    badge = block(group, 0xffffff, 0.7, 0.19, 0.05, 0, 0.51, 0.49);
  } else if (kind === "supply") {
    block(group, 0x6e6853, 2.28, 0.23, 1.83, 0, 0.12, 0);
    block(group, green, 2.04, 0.73, 1.48, 0, 0.64, 0);
    block(group, metal, 2.12, 0.15, 1.55, 0, 1.04, 0);
    for (const sign of [-1, 1]) {
      block(group, fabric, 0.13, 0.79, 1.55, sign * 0.69, 0.66, 0);
    }
    badge = block(group, 0xffffff, 0.62, 0.27, 0.04, 0, 0.72, 0.76);
    block(group, 0xdbd9b9, 0.29, 0.08, 0.05, 0, 0.72, 0.8);
    block(group, 0xdbd9b9, 0.08, 0.21, 0.05, 0, 0.72, 0.8);
    block(group, 0x9b916b, 1.04, 0.4, 0.7, -0.9, 0.36, -0.85);
  } else {
    const mortar = kind === "mortar";
    block(group, green, 1.25, 0.22, 1.05, 0, 0.12, 0.1);
    for (const sign of [-1, 1]) {
      cylinder(group, metal, [sign * 0.68, 0.2, 0.44], [0, 0.77, 0], 0.066);
      cylinder(group, metal, [sign * 0.43, 0.14, -0.53], [0, 0.77, 0], 0.049);
    }
    if (mortar) {
      cylinder(symbol, metal, [0, 0.18, 0.29], [0, 1.34, -0.42], 0.116);
      cylinder(symbol, green, [0, 1.13, -0.3], [0, 1.41, -0.46], 0.138);
      badge = block(group, 0xffffff, 0.41, 0.12, 0.52, 0.62, 0.15, 0.19);
    } else {
      block(symbol, metal, 0.185, 0.22, 0.62, 0, 0.89, -0.04);
      block(symbol, green, 0.6, 0.41, 0.09, 0, 1.03, -0.19);
      cylinder(symbol, metal, [0, 0.93, -0.26], [0, 0.93, -1.14], 0.049);
      cylinder(symbol, metal, [0, 0.93, -1.11], [0, 0.93, -1.26], 0.076);
      badge = block(symbol, 0xffffff, 0.32, 0.119, 0.021, 0, 1.19, -0.248);
    }
  }
  scene.add(group);
  return { group, symbol, badge, rotors };
}

function makeProjectileMesh(scene, type, size) {
  const geometry =
    type === "drop"
      ? new THREE.BoxGeometry(0.67, 0.11, 0.2)
      : new THREE.IcosahedronGeometry(size, 0);
  const material =
    type === "shell"
      ? new THREE.MeshBasicMaterial({ color: 0xffdf88 })
      : new THREE.MeshLambertMaterial({
          color: type === "drop" ? 0x535b53 : 0x464f39,
        });
  const mesh = new THREE.InstancedMesh(geometry, material, 96);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

function makeMuzzle(scene) {
  const group = new THREE.Group();
  const skin = new THREE.MeshBasicMaterial({
    color: 0xffd292,
    transparent: true,
    opacity: 0.87,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.106, 0), skin);
  core.scale.set(0.66, 0.66, 1.83);
  group.add(core);
  for (let index = 0; index < 5; index++) {
    const piece = new THREE.Mesh(new THREE.IcosahedronGeometry(0.049, 0), skin);
    const angle = (index * Math.PI * 2) / 5;
    piece.position.set(Math.cos(angle) * 0.07, Math.sin(angle) * 0.07, -0.09);
    piece.rotation.set(angle, 0.27, angle * 0.5);
    piece.scale.set(0.5, 0.53, 2.1);
    group.add(piece);
  }
  group.visible = false;
  scene.add(group);
  return group;
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.layout = MAP;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(lighting.fog);
    this.scene.fog = new THREE.FogExp2(lighting.fog, 0.0025);
    this.camera = new THREE.PerspectiveCamera(76, 1, 0.085, 2400);
    this.camera.rotation.order = "YXZ";
    this.overviewAttitude = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-Math.PI / 2, 0, 0, "YXZ"),
    );
    this.overviewPosition = new THREE.Vector3();
    this.sun = addLight(this.scene);
    this.terrain = buildTerrain(this.scene);
    this.scenery = buildScenery(this.scene);
    this.forces = makeForces(this.scene);
    this.effects = new Effects(this.scene);
    this.siege = new SiegeVisuals(this.scene);
    this.titan = new TitanVisuals(this.scene);
    this.flags = [
      ...MAP.points.map((point) =>
        makeFlag(
          this.scene,
          point.x + 5.7,
          point.z + (point.id === "C" ? 6.7 : 10.6),
          point.owner,
          point.id,
        ),
      ),
      ...Object.entries(MAP.bases).map(([team, base]) =>
        makeFlag(this.scene, base.x + 7.3, base.z + 12.5, team),
      ),
    ];
    this.facilities = new Map();
    this.projectiles = {
      drops: makeProjectileMesh(this.scene, "drop", 0),
      grenades: makeProjectileMesh(this.scene, "grenade", 0.105),
      shells: makeProjectileMesh(this.scene, "shell", 0.16),
    };
    this.previewTanks = [
      ["blue", -55, 43, 0.43],
      ["blue", -39, 58, -0.53],
      ["red", 86, -45, 1.45],
    ].map(([team, x, z, yaw]) => {
      const tank = makeTankPreview(team);
      tank.position.set(x, visibleHeight(x, z), z);
      tank.rotation.y = yaw;
      this.scene.add(tank);
      return tank;
    });
    this.hands = new THREE.Scene();
    this.handsCamera = new THREE.PerspectiveCamera(62, 1, 0.025, 6);
    this.hands.add(new THREE.HemisphereLight(0xe0e6e2, 0x696755, 2.15));
    const handLight = new THREE.DirectionalLight(0xffe0b2, 2.34);
    handLight.position.set(-2, 3, 1);
    this.hands.add(handLight);
    this.viewmodels = makeViewmodels();
    for (const { mesh } of Object.values(this.viewmodels)) this.hands.add(mesh);
    this.muzzle = makeMuzzle(this.hands);
    this.optics = {
      aim: 0,
      movement: 0,
      sway: 0,
      reload: 0,
      flash: 0,
      switch: 0,
      lastWeapon: null,
    };
    this.scratch = new THREE.Object3D();
    this.screen = new THREE.Vector3();
    this.eye = new THREE.Vector3();
    this.elapsed = 0;
    this.width = 0;
    this.height = 0;
    this.setQuality({ quality: "medium" });
  }

  setQuality(quality, renderDistance) {
    const options =
      typeof quality === "object" && quality !== null
        ? quality
        : { quality, renderDistance };
    const setting = QUALITY[options.quality] ? options.quality : "medium";
    const profile = QUALITY[setting];
    this.quality = setting;
    this.renderDistance = THREE.MathUtils.clamp(
      Number(options.renderDistance ?? options.distance) || profile.distance,
      250,
      1800,
    );
    const scale = THREE.MathUtils.clamp(Number(options.scale) || 1, 0.5, 1.5);
    const dpr = Math.min(globalThis.devicePixelRatio || 1, profile.pixelRatio);
    const resolution = THREE.MathUtils.clamp(dpr * scale, 0.4, 2.1);
    this.renderer.setPixelRatio(resolution);
    const shadow = Object.hasOwn(SHADOW, options.shadow)
      ? options.shadow
      : setting === "low"
        ? "off"
        : setting === "ultra"
          ? "high"
          : setting;
    this.renderer.shadowMap.enabled = SHADOW[shadow] > 0;
    this.sun.castShadow = SHADOW[shadow] > 0;
    if (SHADOW[shadow] && this.sun.shadow.mapSize.x !== SHADOW[shadow]) {
      this.sun.shadow.mapSize.set(SHADOW[shadow], SHADOW[shadow]);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.scenery.grass.visible = setting !== "low";
    this.lastShadowX = Infinity;
    this.lastShadowZ = Infinity;
    this.resize();
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth || this.canvas.width);
    const height = Math.max(1, this.canvas.clientHeight || this.canvas.height);
    if (this.width !== width || this.height !== height) {
      this.width = width;
      this.height = height;
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.handsCamera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.handsCamera.updateProjectionMatrix();
    }
  }

  setCamera(state, menu) {
    const { camera } = this;
    const overview = state.overview;
    const blend = overview
      ? THREE.MathUtils.smoothstep(overview.blend, 0, 1)
      : 0;
    const fov = menu
      ? 49
      : THREE.MathUtils.lerp(
          THREE.MathUtils.clamp(state.fov ?? 76, 13, 115),
          42,
          blend,
        );
    const far = overview ? Math.max(2400, overview.height + 900) : 2400;
    if (camera.fov !== fov || camera.far !== far) {
      camera.far = far;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (menu) {
      const slide = Math.sin(this.elapsed * 0.105);
      const lift = Math.sin(this.elapsed * 0.09 + 0.5);
      if (this.layout?.id === "city") {
        camera.position.set(-238 + slide * 8, 128 + lift * 2, 237 + slide * 4);
        camera.lookAt(15, 14, -70);
      } else {
        camera.position.set(
          -111 + slide * 6.5,
          61 + lift * 1.6,
          159 + slide * 4,
        );
        camera.lookAt(-27 + slide * 2, 13, -112);
      }
    } else {
      camera.position.set(state.x ?? 0, state.y ?? 5, state.z ?? 0);
      camera.rotation.set(state.pitch ?? 0, state.yaw ?? 0, 0, "YXZ");
      if (state.titanOrbit) {
        const eye = camera.position.clone();
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const yaw = state.yaw ?? 0;
        const chase = state.titanOrbit;
        const offset = new THREE.Vector3(
          Math.sin(yaw) * chase,
          chase * 0.24 - forward.y * chase * 0.72,
          Math.cos(yaw) * chase,
        );
        const distance = offset.length();
        offset.divideScalar(distance);
        let clear = groundRay(eye, offset, distance);
        for (const structure of state.cameraSites ?? []) {
          if (
            Math.hypot(eye.x - structure.x, eye.z - structure.z) <
            structure.radius
          )
            continue;
          clear = Math.min(clear, structureHit(eye, offset, structure, clear));
        }
        camera.position.addScaledVector(offset, Math.max(0, clear - 0.75));
        camera.position.y = Math.max(
          camera.position.y,
          heightAt(camera.position.x, camera.position.z) + 0.9,
        );
        camera.lookAt(eye.addScaledVector(forward, 75));
        camera.position.y += state.shake ?? 0;
      } else if (state.thirdPerson) {
        const eye = camera.position.clone();
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const yaw = state.yaw ?? 0;
        const helicopter = state.air === "helicopter";
        const suit = state.air === "suit";
        const chase =
          state.assemblingSuit || suit
            ? 5.2
            : helicopter
              ? 11.5
              : state.tankId
                ? 9
                : state.air
                  ? 4.2
                  : 3.8;
        const side = helicopter
          ? 1.4
          : suit
            ? 1.08
            : state.air || state.tankId
              ? 0
              : 0.78;
        const lift = suit
          ? Math.max(
              0.3 + heightAt(eye.x, eye.z) - eye.y,
              1.1 - forward.y * chase,
            )
          : state.air
            ? chase * 0.32
            : 1.2;
        const offset = new THREE.Vector3(
          Math.sin(yaw) * chase + Math.cos(yaw) * side,
          lift,
          Math.cos(yaw) * chase - Math.sin(yaw) * side,
        );
        const distance = offset.length();
        offset.divideScalar(distance);
        const clear = groundRay(eye, offset, distance);
        camera.position.addScaledVector(offset, Math.max(0, clear - 0.22));
        if (state.assemblingSuit) camera.lookAt(eye);
        else {
          const aim = groundRay(eye, forward, 155);
          camera.lookAt(eye.addScaledVector(forward, Math.max(0.24, aim)));
        }
      }
    }
    if (overview) {
      this.overviewPosition.set(overview.x, overview.height, overview.z);
      camera.position.lerp(this.overviewPosition, blend);
      camera.quaternion.slerp(this.overviewAttitude, blend);
    }
    camera.updateMatrixWorld();
    this.terrain.sky.position.copy(camera.position);
    this.terrain.sky.scale.setScalar(1840);
    this.scene.fog.density = menu
      ? 0.00132
      : THREE.MathUtils.lerp(1.55 / this.renderDistance, 0.00032, blend);
    const shadowX = Math.round(camera.position.x / 11) * 11;
    const shadowZ = Math.round(camera.position.z / 11) * 11 - (menu ? 60 : 0);
    if (shadowX !== this.lastShadowX || shadowZ !== this.lastShadowZ) {
      this.lastShadowX = shadowX;
      this.lastShadowZ = shadowZ;
      this.sun.target.position.set(shadowX, 8, shadowZ);
      this.sun.position
        .copy(this.sun.target.position)
        .addScaledVector(lighting.direction, 170);
    }
  }

  transform(
    mesh,
    index,
    x,
    y,
    z,
    pitch,
    yaw,
    roll = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ) {
    this.scratch.position.set(x, y, z);
    this.scratch.rotation.set(pitch, yaw, roll, "YXZ");
    this.scratch.scale.set(sx, sy, sz);
    this.scratch.updateMatrix();
    mesh.setMatrixAt(index, this.scratch.matrix);
  }

  animateForces(sim, state) {
    const limit = state.overview
      ? 1150
      : Math.min(this.renderDistance, this.quality === "low" ? 305 : 500);
    const visible = (object) =>
      (!state.recon ||
        object.team === sim.player.team ||
        state.recon.has(object.id)) &&
      Math.abs(object.x - this.camera.position.x) < limit &&
      Math.abs(object.z - this.camera.position.z) < limit;
    for (const components of Object.values(this.forces)) {
      for (const mesh of Object.values(components)) mesh.count = 0;
    }
    for (const soldier of sim?.soldiers ?? []) {
      if (
        (soldier === sim.player &&
          (state.air === "helicopter" ||
            state.air === "suit" ||
            (sim.suit.assembly &&
              (sim.time - sim.suit.assembly.startedAt) / SUIT.assembly >=
                SUIT_BODY_REVEAL) ||
            (!state.thirdPerson &&
              !state.overview &&
              state.air !== "drone"))) ||
        soldier.hp <= 0 ||
        soldier.tankId ||
        !visible(soldier)
      )
        continue;
      const dx = soldier.x - this.camera.position.x;
      const dz = soldier.z - this.camera.position.z;
      if (!state.overview && dx * dx + dz * dz < 0.62 ** 2) continue;
      const parts = this.forces[soldier.team];
      if (!parts || parts.body.count >= parts.body.instanceMatrix.count)
        continue;
      const { x, y, z, yaw = 0, pitch = 0 } = soldier;
      const crouch = soldier.crouch;
      const phase =
        (sim.time ?? this.elapsed) * (crouch ? 7 : 10) +
        (soldier.index ?? x) * 1.7;
      const animated = Boolean(soldier.moving);
      const bob = animated ? Math.abs(Math.sin(phase)) * 0.055 : 0;
      const poseHeight = crouch ? 0.72 : 1;
      const fired =
        Math.max(0, 0.11 - ((sim.time ?? 0) - (soldier.shotAt ?? -1))) * 0.78;
      this.transform(
        parts.body,
        parts.body.count++,
        x,
        y + bob,
        z,
        crouch ? 0.1 : 0,
        yaw,
        0,
        1,
        poseHeight,
        1,
      );
      if (soldier.siegeRole === "super" || soldier.siegeRole === "siege") {
        const span = soldier.siegeRole === "super" ? 1.16 : 1.06;
        this.transform(
          parts.assault,
          parts.assault.count++,
          x,
          y + bob,
          z,
          crouch ? 0.1 : 0,
          yaw,
          0,
          span,
          poseHeight,
          1,
        );
      }
      this.transform(
        parts.arms,
        parts.arms.count++,
        x,
        y + 1.31 * poseHeight + bob,
        z,
        THREE.MathUtils.clamp(pitch, -0.58, 0.53) + fired,
        yaw,
      );
      for (const sign of [-1, 1]) {
        const step = animated ? sign * Math.sin(phase) : 0;
        const offset = sign * 0.127;
        this.transform(
          parts.legs,
          parts.legs.count++,
          x + Math.cos(yaw) * offset,
          y + (crouch ? 0.535 : 0.65) + bob * 0.33,
          z - Math.sin(yaw) * offset,
          (crouch ? 0.22 : 0) + step * (crouch ? 0.26 : 0.51),
          yaw,
          0,
          1,
          crouch ? 0.8 : 1,
          1,
        );
      }
    }
    for (const tank of sim?.tanks ?? []) {
      if (tank.hp <= 0 || !visible(tank)) continue;
      const parts = this.forces[tank.team];
      if (!parts || parts.hull.count >= parts.hull.instanceMatrix.count)
        continue;
      const { x, z, yaw = 0, turretYaw = yaw, pitch = 0 } = tank;
      const y = tank.y ?? heightAt(x, z);
      const slope =
        (heightAt(x - Math.sin(yaw) * 2.4, z - Math.cos(yaw) * 2.4) -
          heightAt(x + Math.sin(yaw) * 2.4, z + Math.cos(yaw) * 2.4)) /
        4.8;
      this.transform(
        parts.hull,
        parts.hull.count++,
        x,
        y,
        z,
        Math.atan(slope) * 0.74,
        yaw,
      );
      this.transform(
        parts.turret,
        parts.turret.count++,
        x,
        y + 1.38,
        z,
        0,
        turretYaw,
      );
      this.transform(
        parts.barrel,
        parts.barrel.count++,
        x - Math.sin(turretYaw) * 0.87,
        y + 1.95,
        z - Math.cos(turretYaw) * 0.87,
        THREE.MathUtils.clamp(pitch, -0.25, 0.38),
        turretYaw,
      );
    }
    for (const components of Object.values(this.forces)) {
      for (const mesh of Object.values(components)) {
        if (mesh.count > 0) mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  animateFacilities(sim, state) {
    if (sim !== this.lastSim) {
      for (const { group } of this.facilities.values()) {
        this.scene.remove(group);
        disposeScene(group);
      }
      this.facilities.clear();
      this.lastSim = sim;
    }
    const air = sim?.airSupport;
    const flight = air?.active;
    const piloting = flight?.kind === "helicopter";
    const remote = flight?.kind === "drone";
    const facilities =
      air && air.enabled !== false
        ? [
            ...sim.facilities,
            piloting
              ? { ...flight, y: flight.y - 1.5, inUse: !state.thirdPerson }
              : air.helicopter,
            air.drone,
            {
              ...(remote ? flight : air.drone),
              id: "drone-airframe",
              kind: "drone-airframe",
              y: remote ? flight.y : air.drone.y + 1.29,
              inUse: remote && !state.thirdPerson,
              readyAt: remote ? 0 : air.droneReadyAt,
            },
          ]
        : (sim?.facilities ?? []);
    for (const info of facilities) {
      if (!this.facilities.has(info.id))
        this.facilities.set(info.id, makeFacility(this.scene, info));
      const { group, symbol, badge, rotors, helicopter } = this.facilities.get(
        info.id,
      );
      group.visible = !info.inUse && !(info.readyAt > sim.time);
      group.position.set(info.x, info.y ?? heightAt(info.x, info.z), info.z);
      const driver =
        info.driverId &&
        sim.soldiers.find((soldier) => soldier.id === info.driverId);
      symbol.rotation.y = driver?.yaw ?? info.yaw ?? 0;
      for (const [index, rotor] of rotors.entries())
        rotor.rotation.y = remote
          ? this.elapsed * 46 * (index % 2 ? 1 : -1)
          : Math.PI / 5;
      if (helicopter) {
        helicopter.mainRotor.rotation.y = piloting
          ? this.elapsed * 17
          : Math.PI / 7;
        helicopter.tailRotor.rotation.x = piloting
          ? -this.elapsed * 37
          : Math.PI / 5;
      }
      badge?.material.color.setHex(TEAM_COLORS[info.team ?? "neutral"]);
    }
    for (const [key, mesh] of Object.entries(this.projectiles)) {
      mesh.count = 0;
      for (const object of sim?.[key] ?? []) {
        if (mesh.count >= mesh.instanceMatrix.count) break;
        const drop = key === "drops";
        const y = object.y ?? heightAt(object.x, object.z);
        if (drop) {
          this.transform(
            mesh,
            mesh.count++,
            object.x,
            y + 0.27 + Math.sin(this.elapsed * 2.8 + object.x) * 0.09,
            object.z,
            0,
            this.elapsed * 1.1 + object.x,
          );
        } else {
          this.transform(
            mesh,
            mesh.count++,
            object.x,
            y,
            object.z,
            object.vy > 0 ? 0.4 : -0.2,
            object.vx && object.vz
              ? Math.atan2(-object.vx, -object.vz)
              : this.elapsed * 3,
            0,
            1,
            1,
            key === "shells" ? 2.8 : 1,
          );
        }
      }
      if (mesh.count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  animateSuit(sim, state) {
    const craft = sim?.airSupport.active;
    const assembly = sim?.suit.assembly;
    const active = craft?.kind === "suit";
    if (!assembly && !active) {
      if (this.suitModel) this.suitModel.group.visible = false;
      return;
    }
    const player = sim.player;
    const paint = sim.options.suitPaint;
    if (
      this.suitModel?.team !== player.team ||
      this.suitModel.paint !== paint
    ) {
      if (this.suitModel) {
        this.scene.remove(this.suitModel.group);
        disposeScene(this.suitModel.group);
      }
      this.suitModel = {
        ...makeSuit(player.team, paint),
        team: player.team,
        paint,
      };
      this.scene.add(this.suitModel.group);
    }
    this.suitModel.group.position.set(player.x, player.y, player.z);
    this.suitModel.group.rotation.y = assembly?.yaw ?? craft.yaw;
    animateSuit(this.suitModel, {
      progress: assembly ? (sim.time - assembly.startedAt) / SUIT.assembly : 1,
      active,
      elapsed: sim.time,
      flying: craft?.flying,
      moving: player.moving,
      pitch: craft?.pitch,
      roll: craft?.roll,
      thrust: craft?.thrust,
      firing: active && sim.time - craft.shotAt < 0.14,
    });
    if (!assembly && !state.thirdPerson) this.suitModel.group.visible = false;
  }

  animateWeapon(sim, state, dt, ownFlash) {
    const optics = this.optics;
    const selected = state.weapon ?? sim?.player?.weapon ?? "rifle";
    const mounted =
      state.air || state.tankId || sim?.player?.tankId || selected === "mortar";
    const ads = Boolean(state.ads);
    const active = Boolean(
      sim &&
      !state.menu &&
      sim.player?.hp > 0 &&
      !mounted &&
      !state.thirdPerson &&
      !(ads && selected === "sniper"),
    );
    for (const [key, { mesh }] of Object.entries(this.viewmodels))
      mesh.visible = active && key === selected;
    this.muzzle.visible = false;
    if (!active) {
      optics.flash = 0;
      return false;
    }
    const weapon = this.viewmodels[selected];
    if (!weapon) return false;
    const lerp = THREE.MathUtils.damp;
    const moving = state.moving ?? sim.player.moving;
    const reload = Number(state.reload ?? sim.player.currentSlot?.reload ?? 0);
    optics.aim = lerp(optics.aim, Number(ads), 15, dt);
    optics.reload = lerp(
      optics.reload,
      Number(reload > 0),
      reload > 0 ? 7 : 9,
      dt,
    );
    optics.movement = lerp(optics.movement, Number(moving), 7, dt);
    optics.sway += optics.movement * dt * (state.sprint ? 15 : 9);
    if (optics.lastWeapon !== selected) {
      optics.lastWeapon = selected;
      optics.switch = 0.19;
    }
    optics.switch = Math.max(0, optics.switch - dt);
    const movingSway =
      optics.movement * (1 - optics.aim * 0.88) * (state.sprint ? 1.55 : 1);
    const kick = THREE.MathUtils.clamp(
      Number(state.kick ?? sim.player.kick) || 0,
      0,
      0.2,
    );
    const wavex =
      Math.sin(optics.sway) * movingSway * 0.025 +
      Math.sin(this.elapsed * 1.8) * 0.003;
    const wavey =
      Math.cos(optics.sway * 2) * movingSway * 0.016 +
      Math.sin(this.elapsed * 2.1) * 0.0035;
    const hip = selected === "pistol" ? 0.235 : 0.31;
    weapon.mesh.position.set(
      hip * (1 - optics.aim) + wavex,
      -0.236 +
        (0.236 - weapon.aimHeight) * optics.aim +
        wavey -
        optics.reload * 0.14 -
        optics.switch,
      -0.49 - optics.aim * 0.12 + kick * 0.79,
    );
    weapon.mesh.rotation.set(
      -0.04 * (1 - optics.aim) +
        2.0 * kick -
        optics.reload * 0.44 -
        optics.switch * 1.9,
      0.14 * (1 - optics.aim) + wavex * 1.5 - optics.reload * 0.36,
      -0.105 * (1 - optics.aim) - optics.reload * 0.56,
    );
    optics.flash = ownFlash ? 0.071 : Math.max(0, optics.flash - dt);
    if (optics.flash > 0) {
      weapon.mesh.updateMatrix();
      this.muzzle.position
        .set(0, 0.026, -weapon.muzzle - 0.076)
        .applyMatrix4(weapon.mesh.matrix);
      this.muzzle.rotation.set(0.06, 0, this.elapsed * 22);
      this.muzzle.scale.setScalar(
        0.58 + optics.flash * 9 + (selected === "shotgun" ? 0.28 : 0),
      );
      this.muzzle.visible = true;
    }
    return true;
  }

  update(sim, cameraState = {}, dt = 0) {
    const menu = cameraState.menu ?? !sim;
    dt = THREE.MathUtils.clamp(dt, 0, 0.1);
    this.elapsed += dt;
    this.resize();
    this.setCamera(cameraState, menu);
    for (const preview of this.previewTanks) preview.visible = menu;
    for (const flag of this.flags) {
      flag.group.visible =
        menu || (!sim?.siege && !sim?.titan) || !flag.pointId;
      if (!flag.group.visible) continue;
      const point =
        flag.pointId &&
        (sim?.points ?? MAP.points).find((entry) => entry.id === flag.pointId);
      waveFlag(
        flag,
        this.elapsed + flag.group.position.x * 0.077,
        point ? point.owner : flag.team,
      );
    }
    if (this.terrain.water)
      this.terrain.water.material.uniforms.time.value = this.elapsed;
    this.titan.update(menu ? null : sim, dt);
    this.siege.update(
      menu ? null : sim,
      this.camera.position,
      cameraState.overview ? 1400 : this.renderDistance,
      dt,
    );
    this.animateForces(menu ? null : sim, cameraState);
    this.animateFacilities(menu ? null : sim, {
      ...cameraState,
      thirdPerson:
        cameraState.thirdPerson ||
        Boolean(cameraState.overview) ||
        Boolean(cameraState.ending),
    });
    this.animateSuit(menu ? null : sim, cameraState);
    const flash = this.effects.update(
      menu ? null : sim,
      cameraState,
      dt,
      this.suitModel,
      this.camera.position,
    );
    const showWeapon = this.animateWeapon(
      sim,
      {
        ...cameraState,
        menu,
        thirdPerson:
          cameraState.thirdPerson ||
          Boolean(cameraState.overview) ||
          Boolean(cameraState.ending),
      },
      dt,
      flash,
    );
    this.renderer.info.reset();
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    if (showWeapon) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.hands, this.handsCamera);
    }
  }

  titanAim(sim) {
    const origin = this.camera.position;
    const direction = this.camera.getWorldDirection(
      (this.titanRay ??= new THREE.Vector3()),
    );
    let distance = groundRay(origin, direction, 250);
    for (const site of sim.titan.structures)
      distance = Math.min(
        distance,
        structureHit(origin, direction, site, distance),
      );
    return {
      x: origin.x + direction.x * distance,
      y: origin.y + direction.y * distance,
      z: origin.z + direction.z * distance,
    };
  }

  project(x, y, z) {
    if (typeof x === "object" && x !== null) ({ x, y, z } = x);
    this.screen.set(x, y, z).project(this.camera);
    this.eye.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const inFrame =
      Math.abs(this.screen.x) <= 1 && Math.abs(this.screen.y) <= 1;
    return {
      x: (this.screen.x + 1) * this.width * 0.5,
      y: (1 - this.screen.y) * this.height * 0.5,
      visible:
        inFrame &&
        this.eye.z < -this.camera.near &&
        -this.eye.z <= this.renderDistance,
      depth: -this.eye.z,
    };
  }

  dispose() {
    this.siege.dispose();
    this.titan.dispose();
    disposeScene(this.scene);
    disposeScene(this.hands);
    this.sun.shadow.dispose();
    this.renderer.dispose();
  }
}

function disposeScene(scene) {
  const geometries = new Set();
  const materials = new Set();
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of [].concat(object.material))
        materials.add(material);
    }
    if (object.isInstancedMesh) object.dispose();
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}
