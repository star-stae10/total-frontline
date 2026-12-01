import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const TEAM_COLORS = { blue: 0x559fcd, red: 0xd6715a, neutral: 0xd6c5a1 };
const CLOTH = { blue: 0x526978, red: 0x71584d };
const ARMOR = { blue: 0x354c59, red: 0x513f37 };
const HARDWARE = 0x2b3638;
const STEEL = 0x566364;
const PLATE = 0x3c4643;
const SAND = 0x8d8466;
const GLOVE = 0x393a33;

class Model {
  constructor() {
    this.parts = [];
  }

  paint(geom, x, y, z, color, rotation = [0, 0, 0]) {
    const surface = geom.index ? geom.toNonIndexed() : geom;
    if (geom.index) geom.dispose();
    surface
      .rotateX(rotation[0])
      .rotateY(rotation[1])
      .rotateZ(rotation[2])
      .translate(x, y, z);
    const tint = new THREE.Color(color);
    const count = surface.getAttribute("position").count;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(values, i * 3);
    surface.setAttribute("color", new THREE.BufferAttribute(values, 3));
    if (!surface.getAttribute("normal")) surface.computeVertexNormals();
    surface.deleteAttribute("uv");
    this.parts.push(surface);
    return this;
  }

  box(x, y, z, w, h, d, color, rotation) {
    return this.paint(new THREE.BoxGeometry(w, h, d), x, y, z, color, rotation);
  }

  drum(
    x,
    y,
    z,
    radius,
    length,
    color,
    rotation,
    sides = 8,
    endRadius = radius,
  ) {
    return this.paint(
      new THREE.CylinderGeometry(endRadius, radius, length, sides),
      x,
      y,
      z,
      color,
      rotation,
    );
  }

  poly(x, y, z, w, h, d, color, detail = 0) {
    return this.paint(
      new THREE.IcosahedronGeometry(1, detail).scale(w, h, d),
      x,
      y,
      z,
      color,
    );
  }

  geometry() {
    const merged = mergeGeometries(this.parts);
    for (const piece of this.parts) piece.dispose();
    merged.computeBoundingSphere();
    return merged;
  }
}

const mat = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const Z_AXIS = [Math.PI / 2, 0, 0];
const X_AXIS = [0, 0, Math.PI / 2];

function torso(team) {
  const armor = ARMOR[team];
  const cloth = CLOTH[team];
  return new Model()
    .box(0, 1.09, 0, 0.45, 0.53, 0.27, cloth)
    .box(0, 0.99, -0.11, 0.43, 0.38, 0.11, armor)
    .box(0, 1.19, -0.147, 0.27, 0.14, 0.065, TEAM_COLORS[team])
    .box(-0.145, 1.29, -0.025, 0.08, 0.14, 0.29, armor)
    .box(0.145, 1.29, -0.025, 0.08, 0.14, 0.29, armor)
    .box(0, 1.13, 0.16, 0.32, 0.39, 0.18, armor)
    .box(0, 1.18, 0.261, 0.26, 0.21, 0.031, cloth)
    .box(0, 1.01, -0.187, 0.105, 0.16, 0.09, HARDWARE)
    .box(0.127, 1.01, -0.173, 0.1, 0.16, 0.09, HARDWARE)
    .box(-0.127, 1.01, -0.173, 0.1, 0.16, 0.09, HARDWARE)
    .box(0, 0.835, 0, 0.43, 0.1, 0.27, HARDWARE)
    .box(0, 0.755, 0.005, 0.42, 0.2, 0.26, cloth)
    .drum(0, 1.43, 0, 0.085, 0.15, 0x9f8269)
    .box(0, 1.55, -0.014, 0.212, 0.21, 0.21, 0x9f8269)
    .box(0, 1.53, -0.126, 0.19, 0.082, 0.032, 0x383c36)
    .box(0, 1.604, -0.134, 0.243, 0.072, 0.043, HARDWARE)
    .box(0, 1.607, -0.158, 0.18, 0.046, 0.009, 0x759592)
    .poly(0, 1.69, 0.012, 0.178, 0.127, 0.168, armor, 1)
    .box(0, 1.691, -0.11, 0.23, 0.055, 0.096, cloth)
    .box(-0.159, 1.619, 0.022, 0.047, 0.105, 0.085, TEAM_COLORS[team])
    .box(0.159, 1.619, 0.022, 0.047, 0.105, 0.085, TEAM_COLORS[team])
    .geometry();
}

function leg(team) {
  return new Model()
    .box(0, -0.112, 0, 0.171, 0.464, 0.169, CLOTH[team])
    .box(0, -0.385, 0.01, 0.146, 0.19, 0.143, ARMOR[team])
    .box(0, -0.475, 0.012, 0.14, 0.13, 0.14, CLOTH[team])
    .box(0, -0.562, -0.017, 0.154, 0.16, 0.203, HARDWARE)
    .box(0, -0.615, -0.077, 0.165, 0.067, 0.284, 0x202626)
    .box(0, -0.351, -0.093, 0.117, 0.13, 0.049, HARDWARE)
    .geometry();
}

function arms(team) {
  const cloth = CLOTH[team];
  return new Model()
    .box(0.265, -0.09, -0.045, 0.139, 0.239, 0.168, cloth, [0.38, 0, -0.13])
    .box(-0.247, -0.092, -0.092, 0.139, 0.247, 0.159, cloth, [0.42, 0, 0.28])
    .box(0.23, -0.146, -0.21, 0.137, 0.122, 0.278, cloth, [-0.16, 0.18, 0])
    .box(-0.12, -0.139, -0.33, 0.135, 0.108, 0.326, cloth, [-0.16, -0.43, 0])
    .box(0.176, -0.129, -0.326, 0.106, 0.127, 0.139, GLOVE)
    .box(0.032, -0.118, -0.478, 0.118, 0.105, 0.112, GLOVE)
    .box(0.136, -0.069, -0.252, 0.105, 0.091, 0.4, HARDWARE)
    .box(0.143, -0.065, -0.502, 0.105, 0.092, 0.22, STEEL)
    .box(0.141, -0.116, -0.424, 0.083, 0.134, 0.104, HARDWARE, [-0.27, 0, 0])
    .drum(0.143, -0.067, -0.697, 0.026, 0.217, HARDWARE, Z_AXIS, 5)
    .geometry();
}

function tankHull(team) {
  const armor = ARMOR[team];
  const cloth = CLOTH[team];
  const model = new Model()
    .box(0, 0.71, 0, 3.75, 0.62, 5.95, armor)
    .box(0, 1.08, 0.14, 3.83, 0.46, 4.86, cloth)
    .box(0, 1.13, -2.34, 3.62, 0.34, 1.61, armor, [0.16, 0, 0])
    .box(0, 1.17, 2.43, 3.7, 0.32, 1.18, armor, [-0.24, 0, 0])
    .box(0, 1.15, -1.35, 2.88, 0.28, 0.18, TEAM_COLORS[team])
    .box(0, 1.36, 1.27, 2.8, 0.093, 1.32, HARDWARE);
  for (const side of [-1, 1]) {
    const x = side * 1.77;
    model.box(x, 0.49, 0, 0.87, 0.8, 5.79, 0x282c2a);
    model.box(x, 1.02, 0, 0.89, 0.34, 5.37, armor);
    model.box(side * 2.216, 1.043, 0.3, 0.05, 0.17, 2.13, TEAM_COLORS[team]);
    model.box(side * 1.41, 1.28, -2.64, 0.44, 0.18, 0.21, 0xc6cbb2);
    model.box(side * 1.39, 1.03, 2.99, 0.32, 0.22, 0.12, 0xa74932);
    for (let i = 0; i < 7; i++) {
      model.drum(
        side * 2.212,
        0.48,
        (i - 3) * 0.77,
        0.37,
        0.122,
        side > 0 ? STEEL : PLATE,
        X_AXIS,
        8,
      );
      model.drum(
        side * 2.282,
        0.48,
        (i - 3) * 0.77,
        0.13,
        0.025,
        armor,
        X_AXIS,
        6,
      );
    }
    for (let i = 0; i < 16; i++) {
      const z = (i / 15 - 0.5) * 5.52;
      model.box(x, 0.106, z, 0.93, 0.11, 0.12, 0x444b44);
      model.box(side * 2.218, 0.69, z, 0.11, 0.21, 0.09, 0x414641);
    }
  }
  for (let i = 0; i < 8; i++)
    model.box((i - 3.5) * 0.29, 1.42, 1.31, 0.1, 0.07, 1.31, STEEL);
  return model.geometry();
}

function turret(team) {
  const armor = ARMOR[team];
  const cloth = CLOTH[team];
  return new Model()
    .drum(0, 0.07, 0, 1.37, 0.18, HARDWARE)
    .box(0, 0.43, 0.18, 2.88, 0.74, 2.42, armor)
    .box(0, 0.55, -0.72, 2.55, 0.64, 0.88, cloth, [-0.13, 0, 0])
    .box(0, 0.87, 0.15, 2.58, 0.17, 1.98, cloth)
    .drum(-0.62, 0.98, 0.25, 0.41, 0.13, HARDWARE)
    .drum(-0.62, 1.09, 0.25, 0.36, 0.14, armor)
    .box(0.54, 0.994, -0.14, 0.6, 0.2, 0.59, HARDWARE)
    .box(0.54, 1.04, -0.445, 0.49, 0.1, 0.035, 0x739889)
    .box(-1.46, 0.53, 0.19, 0.036, 0.22, 0.83, TEAM_COLORS[team])
    .box(1.46, 0.53, 0.19, 0.036, 0.22, 0.83, TEAM_COLORS[team])
    .drum(1.12, 1.41, 0.91, 0.021, 1.22, HARDWARE, [-0.17, 0, 0], 5)
    .geometry();
}

function cannon(team) {
  return new Model()
    .box(0, 0, -0.22, 0.84, 0.52, 0.63, ARMOR[team])
    .drum(0, 0, -1.52, 0.17, 2.35, STEEL, Z_AXIS, 9, 0.14)
    .drum(0, 0, -0.59, 0.25, 0.68, HARDWARE, Z_AXIS)
    .drum(0, 0, -2.78, 0.23, 0.41, ARMOR[team], Z_AXIS, 8)
    .drum(0, 0, -2.99, 0.135, 0.021, 0x272d2c, Z_AXIS, 8)
    .geometry();
}

function instance(scene, geometry, material, capacity) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  return mesh;
}

export function makeForces(scene, capacity = 256) {
  const material = mat();
  const forces = {};
  for (const team of ["blue", "red"]) {
    const active = new THREE.Group();
    scene.add(active);
    forces[team] = {
      body: instance(active, torso(team), material, capacity),
      legs: instance(active, leg(team), material, capacity * 2),
      arms: instance(active, arms(team), material, capacity),
      hull: instance(active, tankHull(team), material, 12),
      turret: instance(active, turret(team), material, 12),
      barrel: instance(active, cannon(team), material, 12),
    };
  }
  return forces;
}

const shell = {
  rifle: { front: 0.76, receiver: 0.3, color: 0x777c59, hand: 0.48 },
  smg: { front: 0.54, receiver: 0.26, color: 0x596d6e, hand: 0.39 },
  sniper: { front: 1.12, receiver: 0.35, color: 0x757c63, hand: 0.61 },
  lmg: { front: 0.97, receiver: 0.38, color: 0x626a55, hand: 0.57 },
  shotgun: { front: 0.96, receiver: 0.32, color: 0x806752, hand: 0.55 },
  pistol: { front: 0.35, receiver: 0.21, color: 0x566671, hand: 0.14 },
  mounted: { front: 1.05, receiver: 0.42, color: 0x5f6862, hand: 0.52 },
};

function gun(key, material) {
  const { front, receiver, color, hand } = shell[key];
  const pistol = key === "pistol";
  const m = new Model();
  const width = pistol ? 0.088 : 0.12;
  const y = pistol ? 0.013 : 0;
  m.box(0, y - 0.01, -0.12, width, 0.127, receiver, HARDWARE)
    .box(0, y + 0.034, -0.133, width + 0.01, 0.075, receiver + 0.02, color)
    .box(0, y - 0.018, -0.12, width + 0.018, 0.019, receiver + 0.019, STEEL)
    .box(0, -0.11, 0.013, 0.07, 0.119, 0.1, PLATE, [-0.31, 0, 0])
    .box(0, -0.147, 0.035, 0.078, 0.065, 0.106, HARDWARE, [-0.31, 0, 0])
    .box(0.026, -0.151, 0.027, 0.089, 0.108, 0.1, GLOVE, [-0.19, 0.34, -0.08])
    .box(0.103, -0.224, 0.157, 0.112, 0.11, 0.296, SAND, [0.35, 0.364, 0.21])
    .box(0.057, -0.189, 0.076, 0.115, 0.119, 0.109, PLATE, [0.35, 0.364, 0.21])
    .drum(
      0,
      0.019,
      -(receiver + front) / 2,
      pistol ? 0.02 : 0.029,
      front - receiver + 0.1,
      HARDWARE,
      Z_AXIS,
      8,
    )
    .box(0, 0.087, -0.045, width * 0.62, 0.024, 0.042, HARDWARE)
    .box(0.02, 0.105, -0.044, 0.017, 0.033, 0.022, HARDWARE)
    .box(-0.02, 0.105, -0.044, 0.017, 0.033, 0.022, HARDWARE)
    .box(0, 0.09, -front * 0.88, 0.018, 0.039, 0.025, STEEL)
    .box(0, 0.112, -front * 0.88, 0.008, 0.011, 0.012, 0xc4b176);
  if (pistol) {
    m.box(-0.062, -0.16, 0.04, 0.103, 0.105, 0.106, GLOVE, [0.08, -0.3, -0.16]);
    m.box(-0.14, -0.257, 0.202, 0.114, 0.115, 0.36, SAND, [0.4, -0.38, -0.2]);
    for (let i = 0; i < 7; i++) {
      m.box(
        width / 2 + 0.011,
        0.033,
        -i * 0.012 - 0.027,
        0.016,
        0.033,
        0.004,
        STEEL,
      );
    }
  } else {
    const foreSize = hand * 0.85 - 0.065;
    m.box(
      0,
      0,
      -hand * 0.73,
      width * 1.08,
      0.096,
      foreSize,
      key === "shotgun" ? color : PLATE,
    )
      .box(0, -0.044, -hand * 0.72, width + 0.006, 0.025, foreSize, STEEL)
      .box(
        -0.043,
        -0.086,
        -hand * 0.76,
        0.13,
        0.107,
        0.13,
        GLOVE,
        [0.11, 0.28, -0.23],
      )
      .box(
        -0.159,
        -0.187,
        -hand * 0.77 + 0.13,
        0.115,
        0.127,
        0.36,
        SAND,
        [0.44, -0.51, -0.18],
      )
      .box(
        -0.099,
        -0.127,
        -hand * 0.76 + 0.058,
        0.115,
        0.115,
        0.1,
        PLATE,
        [0.44, -0.51, -0.18],
      )
      .box(0, -0.04, 0.112, width * 0.7, 0.067, 0.18, HARDWARE)
      .box(0, -0.074, 0.177, width * 0.89, 0.128, 0.126, color)
      .drum(0, 0.018, -front + 0.02, 0.038, 0.07, PLATE, Z_AXIS, 8)
      .drum(0, 0.018, -front - 0.016, 0.021, 0.005, 0x121716, Z_AXIS, 8);
    for (let i = 0; i < 5; i++) {
      const z = -hand * 0.57 - 0.026 * i;
      m.box(width * 0.552, 0.006, z, 0.012, 0.053, 0.011, STEEL);
      m.box(-width * 0.552, 0.006, z, 0.012, 0.053, 0.011, STEEL);
    }
  }
  if (key === "sniper" || key === "rifle") {
    const big = key === "sniper";
    if (big) {
      m.box(0, 0.103, -0.15, 0.074, 0.075, 0.22, HARDWARE);
      m.drum(0, 0.161, -0.147, 0.055, 0.28, STEEL, Z_AXIS, 10);
      m.drum(0, 0.161, -0.294, 0.073, 0.108, HARDWARE, Z_AXIS, 10);
      m.drum(0, 0.161, -0.015, 0.063, 0.083, HARDWARE, Z_AXIS, 10);
      m.drum(0, 0.161, 0.027, 0.043, 0.006, 0x527a70, Z_AXIS, 10);
    } else {
      m.box(0, 0.094, -0.184, 0.092, 0.028, 0.075, HARDWARE);
      m.box(-0.04, 0.126, -0.184, 0.014, 0.066, 0.048, STEEL);
      m.box(0.04, 0.126, -0.184, 0.014, 0.066, 0.048, STEEL);
      m.box(0, 0.159, -0.184, 0.093, 0.015, 0.048, STEEL);
    }
  }
  const magazine = key === "lmg" || key === "mounted";
  if (magazine) {
    m.box(0, -0.125, -0.23, 0.171, 0.133, 0.181, color);
    m.box(0.055, -0.096, -0.22, 0.11, 0.093, 0.125, PLATE);
    for (let i = 0; i < 5; i++)
      m.box(0.085, -0.104 + i * 0.016, -0.197, 0.045, 0.009, 0.065, 0xaa8f57);
  } else if (key === "shotgun") {
    m.drum(0, -0.04, -0.58, 0.024, 0.51, STEEL, Z_AXIS);
  } else if (!pistol) {
    const h = key === "sniper" ? 0.079 : 0.136;
    m.box(
      0,
      -0.084 - h * 0.33,
      -0.177,
      0.084,
      h,
      0.088,
      HARDWARE,
      [-0.21, 0, 0],
    );
  }
  return {
    mesh: new THREE.Mesh(m.geometry(), material),
    muzzle: front,
    aimHeight: key === "sniper" ? 0.16 : key === "rifle" ? 0.125 : 0.09,
  };
}

export function makeViewmodels() {
  const material = mat();
  return Object.fromEntries(
    Object.keys(shell).map((key) => [key, gun(key, material)]),
  );
}

export function makeTankPreview(team) {
  const material = mat();
  const model = new THREE.Group();
  const hull = new THREE.Mesh(tankHull(team), material);
  const upper = new THREE.Mesh(turret(team), material);
  upper.position.y = 1.35;
  upper.rotation.y = 0.19;
  const tube = new THREE.Mesh(cannon(team), material);
  tube.position.set(0, 0.55, -0.9);
  upper.add(tube);
  model.add(hull, upper);
  model.traverse((mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  return model;
}
