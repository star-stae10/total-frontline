import * as THREE from "three";
import { Model } from "./models.js";

const CONCRETE = 0x56625f;
const WALL = 0x46595b;
const ROOF = 0x71817c;
const SUPPORT = 0x2b393b;
const DARK = 0x253233;
const METAL = 0x879287;
const PAINT = 0x4a9bc8;
const GLASS = 0x77c8d5;
const CAUTION = 0xb59a5c;
const RUST = 0x965945;
const AXIAL = [Math.PI / 2, 0, 0];

function plinth() {
  return new Model()
    .drum(0, 0.035, 0, 0.99, 0.075, CONCRETE, undefined, 8, 0.91)
    .drum(0, 0.085, 0, 0.84, 0.049, SUPPORT, undefined, 8, 0.78);
}

function command() {
  const building = plinth()
    .box(0, 0.348, 0.01, 1.27, 0.49, 1.19, WALL)
    .box(0, 0.551, -0.045, 1.35, 0.134, 1.11, ROOF)
    .box(0, 0.618, 0.075, 1.05, 0.057, 0.85, DARK)
    .box(0, 0.59, -0.455, 1.32, 0.06, 0.061, PAINT)
    .box(0, 0.224, -0.614, 0.39, 0.24, 0.029, DARK);
  for (const side of [-1, 1]) {
    building
      .box(side * 0.57, 0.554, -0.337, 0.074, 0.063, 0.36, PAINT)
      .box(side * 0.501, 0.382, -0.605, 0.197, 0.067, 0.023, GLASS)
      .box(side * 0.325, 0.382, -0.606, 0.082, 0.065, 0.022, GLASS);
  }
  return building
    .drum(0.26, 0.71, -0.11, 0.1, 0.09, WALL, undefined, 6, 0.09)
    .drum(0.26, 0.784, -0.11, 0.11, 0.075, SUPPORT, [0.26, 0, 0.58])
    .drum(0.247, 0.836, -0.145, 0.16, 0.046, METAL, [0.54, 0, 0.58], 8, 0.23)
    .drum(-0.39, 0.793, 0.273, 0.018, 0.303, SUPPORT, [0, 0, -0.05], 6)
    .box(-0.383, 0.959, 0.274, 0.045, 0.032, 0.05, PAINT);
}

function factory() {
  const building = plinth()
    .box(0, 0.405, 0.1, 1.19, 0.53, 1.42, WALL)
    .box(0, 0.662, 0.1, 1.27, 0.13, 1.49, ROOF)
    .box(0, 0.332, -0.615, 0.865, 0.386, 0.038, DARK)
    .box(0, 0.612, -0.64, 1.25, 0.043, 0.047, PAINT)
    .box(0, 0.095, -0.701, 0.88, 0.042, 0.293, CONCRETE, [-0.18, 0, 0]);
  for (const side of [-1, 1]) {
    building
      .drum(side * 0.391, 0.773, 0.47, 0.13, 0.184, SUPPORT, undefined, 6)
      .drum(side * 0.391, 0.889, 0.47, 0.16, 0.059, METAL, undefined, 6)
      .box(side * 0.475, 0.306, -0.638, 0.049, 0.329, 0.049, CAUTION);
  }
  for (let index = 0; index < 5; index++)
    building.box(0, 0.193 + index * 0.066, -0.642, 0.84, 0.021, 0.025, METAL);
  return building;
}

function power() {
  const building = plinth()
    .drum(0, 0.229, 0, 0.583, 0.248, WALL, undefined, 6, 0.556)
    .drum(0, 0.382, 0, 0.507, 0.077, METAL, undefined, 6, 0.562)
    .drum(0, 0.512, 0, 0.316, 0.227, SUPPORT, undefined, 8, 0.249)
    .drum(0, 0.646, 0, 0.249, 0.066, GLASS, undefined, 8, 0.202)
    .drum(0, 0.725, 0, 0.202, 0.149, WALL, undefined, 8, 0.14)
    .drum(0, 0.826, 0, 0.127, 0.052, METAL);
  for (const angle of [0, Math.PI * (2 / 3), Math.PI * (4 / 3)]) {
    const x = Math.sin(angle) * 0.64;
    const z = Math.cos(angle) * 0.64;
    building
      .box(x, 0.317, z, 0.189, 0.404, 0.2, SUPPORT, [-0.34, angle, 0])
      .box(x, 0.466, z, 0.12, 0.032, 0.22, PAINT, [-0.34, angle, 0]);
  }
  return building;
}

function reinforcement() {
  const building = plinth()
    .box(0, 0.361, 0, 1.26, 0.47, 1.1, WALL)
    .box(0, 0.574, 0, 1.36, 0.079, 1.19, ROOF)
    .box(0, 0.599, -0.08, 0.73, 0.08, 0.83, SUPPORT)
    .box(0, 0.372, -0.57, 1.17, 0.079, 0.023, PAINT)
    .box(0, 0.237, -0.582, 0.334, 0.19, 0.018, DARK)
    .box(0, 0.702, 0.23, 0.069, 0.259, 0.07, METAL)
    .box(0, 0.846, 0.23, 0.41, 0.171, 0.079, SUPPORT, [-0.24, -0.38, 0])
    .box(0, 0.854, 0.183, 0.374, 0.128, 0.023, METAL, [-0.24, -0.38, 0]);
  for (const side of [-1, 1])
    for (let index = 0; index < 3; index++)
      building.box(
        side * 0.566,
        0.47,
        (index - 1) * 0.33,
        0.169,
        0.096,
        0.156,
        SUPPORT,
      );
  return building;
}

function turret() {
  return plinth()
    .drum(0, 0.235, 0, 0.58, 0.286, WALL, undefined, 8, 0.49)
    .drum(0, 0.421, 0, 0.49, 0.098, METAL, undefined, 8, 0.55)
    .drum(0, 0.48, 0, 0.38, 0.052, SUPPORT);
}

function turretGun() {
  const gun = new Model()
    .drum(0, 0.102, 0.03, 0.44, 0.213, SUPPORT, undefined, 6, 0.349)
    .box(0, 0.151, 0.059, 0.58, 0.16, 0.52, WALL);
  for (const side of [-1, 1]) {
    gun
      .box(side * 0.295, 0.169, 0.049, 0.037, 0.056, 0.32, PAINT)
      .drum(side * 0.132, 0.136, -0.346, 0.077, 0.394, METAL, AXIAL, 7)
      .drum(side * 0.132, 0.136, -0.555, 0.1, 0.12, DARK, AXIAL, 7)
      .drum(side * 0.132, 0.136, -0.618, 0.052, 0.01, CONCRETE, AXIAL, 6);
  }
  return gun;
}

function barrier() {
  const row = new Model();
  for (const x of [-0.69, 0, 0.69]) {
    row
      .box(x, 0.17, 0, 0.7, 0.32, 0.63, CONCRETE)
      .box(x, 0.49, 0, 0.68, 0.57, 0.5, WALL)
      .box(x, 0.819, 0, 0.62, 0.097, 0.6, CONCRETE)
      .box(x, 0.39, -0.25, 0.62, 0.13, 0.022, CAUTION);
  }
  return row;
}

function wreck() {
  return plinth()
    .box(0.34, 0.12, 0.22, 0.55, 0.23, 0.52, DARK, [0.22, 0.52, -0.3])
    .box(-0.343, 0.127, -0.128, 0.67, 0.25, 0.32, WALL, [-0.22, 0.1, 0.18])
    .box(-0.568, 0.07, -0.678, 0.237, 0.081, 0.431, DARK, [0, 0.65, 0])
    .box(0.436, 0.179, -0.231, 0.46, 0.078, 0.31, METAL, [-0.41, 0.4, 0.13])
    .box(0.61, 0.118, 0.042, 0.094, 0.064, 0.34, RUST, [0.2, 0.41, 0.22]);
}

export function makeSiteAssets() {
  return {
    models: {
      command: command().geometry(),
      factory: factory().geometry(),
      power: power().geometry(),
      reinforcement: reinforcement().geometry(),
      turret: turret().geometry(),
      barrier: barrier().geometry(),
    },
    gun: turretGun().geometry(),
    wreck: wreck().geometry(),
  };
}

export function makeSite(structure, group, material, assets) {
  const root = new THREE.Group();
  root.name = structure.id;
  root.position.set(structure.x, structure.y, structure.z);
  const { width, depth } = structure;
  root.scale.set(
    (width ?? structure.radius * 2) * 0.5,
    structure.height,
    (depth ?? structure.radius * 2) * 0.5,
  );
  root.rotation.y = structure.yaw ?? 0;
  const type = structure.siteType;
  const intact = new THREE.Mesh(
    assets.models[type] ?? assets.models.barrier,
    material,
  );
  intact.castShadow = true;
  intact.receiveShadow = true;
  const wreck = new THREE.Mesh(assets.wreck, material);
  wreck.receiveShadow = true;
  root.add(intact, wreck);
  let gun;
  if (type === "turret") {
    gun = new THREE.Mesh(assets.gun, material);
    gun.position.y = 0.49;
    gun.castShadow = true;
    root.add(gun);
  }
  group.add(root);
  return { root, intact, wreck, gun, structure };
}
