import * as THREE from "three";
import { Model } from "./models.js";

const FRAME = 0x232c30;
const SHELL = 0x334449;
const PANEL = 0x5e7173;
const METAL = 0x788786;
const EDGE = 0x929b87;
const RUBBER = 0x1a2021;
const RUST = 0x955142;
const VENT = 0x1c2a2c;
const ROT_X = [Math.PI / 2, 0, 0];
const ROT_Z = [0, 0, Math.PI / 2];
const SIDES = [-1, 1];

function panel(model, x, y, z, w, h, d, color, rotation) {
  const bevel = Math.min(w, h) * 0.19;
  const outline = new THREE.Shape();
  outline.moveTo(-w / 2 + bevel, -h / 2);
  outline.lineTo(w / 2 - bevel, -h / 2);
  outline.lineTo(w / 2, -h / 2 + bevel);
  outline.lineTo(w / 2, h / 2 - bevel);
  outline.lineTo(w / 2 - bevel, h / 2);
  outline.lineTo(-w / 2 + bevel, h / 2);
  outline.lineTo(-w / 2, h / 2 - bevel);
  outline.lineTo(-w / 2, -h / 2 + bevel);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: d,
    bevelEnabled: false,
    curveSegments: 1,
  }).translate(0, 0, -d * 0.5);
  return model.paint(geometry, x, y, z, color, rotation);
}

function bone(parent, name, x = 0, y = 0, z = 0) {
  const object = new THREE.Group();
  object.name = name;
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function mount(group, model, material) {
  const mesh = new THREE.Mesh(model.geometry(), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function glowing(group, geometry, material, x, y, z, rotation = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.x = rotation;
  group.add(mesh);
  return mesh;
}

export function makeTitan(parent, armor, energy) {
  const root = bone(parent, "titan-01");
  root.rotation.order = "YXZ";
  const spine = bone(root, "titan-waist", 0, 0.49);
  spine.rotation.order = "YXZ";
  const armorFor = {};
  const lightsFor = {};
  const hips = new Model()
    .drum(0, -0.025, 0, 0.109, 0.081, FRAME, undefined, 8, 0.131)
    .drum(0, 0.029, 0, 0.086, 0.039, METAL, undefined, 10, 0.095)
    .box(0, -0.006, -0.083, 0.162, 0.068, 0.053, SHELL);
  panel(hips, 0, -0.031, -0.119, 0.146, 0.081, 0.039, PANEL);
  const hipPlates = mount(root, hips, armor);
  hipPlates.position.y = 0.49;

  const chassis = new Model()
    .drum(0, 0.133, 0.01, 0.111, 0.222, SHELL, undefined, 4, 0.195)
    .box(0, 0.136, 0, 0.189, 0.192, 0.169, FRAME)
    .drum(0, 0.291, 0, 0.047, 0.054, METAL)
    .drum(0, 0.318, 0, 0.033, 0.036, RUBBER);
  for (const side of SIDES) {
    panel(chassis, side * 0.084, 0.154, -0.107, 0.107, 0.157, 0.04, SHELL, [
      0.1,
      side * 0.23,
      side * 0.19,
    ]);
    chassis
      .drum(side * 0.156, 0.242, 0.007, 0.059, 0.066, FRAME, ROT_Z, 8)
      .box(side * 0.092, 0.078, -0.081, 0.077, 0.07, 0.051, EDGE, [
        -0.31,
        side * 0.18,
        side * 0.18,
      ]);
  }
  mount(spine, chassis, armor);
  const breastplate = new Model()
    .drum(0, 0.185, -0.11, 0.071, 0.064, METAL, ROT_X, 8, 0.077)
    .drum(0, 0.185, -0.148, 0.058, 0.024, RUBBER, ROT_X, 8, 0.056)
    .box(0, 0.242, -0.092, 0.257, 0.044, 0.095, SHELL);
  for (const side of SIDES) {
    panel(
      breastplate,
      side * 0.116,
      0.202,
      -0.132,
      0.102,
      0.132,
      0.038,
      PANEL,
      [0.24, side * 0.24, side * 0.25],
    );
    breastplate
      .box(side * 0.119, 0.248, -0.153, 0.079, 0.016, 0.017, RUST, [
        0.18,
        side * 0.24,
        side * 0.25,
      ])
      .box(side * 0.123, 0.146, -0.153, 0.053, 0.01, 0.016, EDGE);
  }
  armorFor.core = mount(spine, breastplate, armor);
  const innerRim = new Model()
    .drum(0, 0.185, -0.13, 0.048, 0.039, FRAME, ROT_X, 8)
    .drum(0, 0.185, -0.149, 0.042, 0.013, METAL, ROT_X, 8);
  mount(spine, innerRim, armor);
  const lens = glowing(
    spine,
    new THREE.CylinderGeometry(0.035, 0.041, 0.024, 8),
    energy,
    0,
    0.185,
    -0.167,
    ROT_X[0],
  );
  lightsFor.core = lens;

  const back = new Model().box(0, 0.183, 0.113, 0.161, 0.197, 0.09, FRAME);
  const backPlate = new Model();
  const vents = new Model();
  for (const side of SIDES) {
    back
      .drum(side * 0.094, 0.17, 0.119, 0.04, 0.218, RUBBER)
      .drum(side * 0.094, 0.119, 0.124, 0.043, 0.067, METAL);
    panel(backPlate, side * 0.094, 0.219, 0.159, 0.088, 0.206, 0.075, SHELL, [
      0.07,
      0,
      -side * 0.23,
    ]);
    backPlate
      .drum(side * 0.118, 0.313, 0.147, 0.039, 0.041, METAL, [
        0.1,
        0,
        -side * 0.24,
      ])
      .box(side * 0.098, 0.226, 0.199, 0.062, 0.086, 0.024, VENT);
    for (let index = 0; index < 3; index++)
      vents.box(
        side * 0.098,
        0.209 + index * 0.02,
        0.215,
        0.034,
        0.005,
        0.008,
        0xffffff,
      );
  }
  mount(spine, back, armor);
  armorFor.back = mount(spine, backPlate, armor);
  lightsFor.back = mount(spine, vents, energy);
  const vent = bone(spine, "titan-exhaust", 0, 0.265, 0.207);

  const head = bone(spine, "titan-head", 0, 0.362, -0.031);
  const optics = new Model()
    .box(0, 0.045, 0.001, 0.108, 0.087, 0.12, VENT)
    .box(0, 0.011, -0.048, 0.102, 0.053, 0.068, FRAME);
  mount(head, optics, armor);
  const helmet = new Model()
    .box(0, 0.098, -0.003, 0.119, 0.034, 0.138, EDGE)
    .box(0, 0.068, -0.062, 0.143, 0.026, 0.044, SHELL)
    .box(0, 0.011, -0.082, 0.082, 0.035, 0.028, PANEL);
  panel(helmet, 0, 0.092, 0.017, 0.143, 0.069, 0.131, PANEL, [-0.14, 0, 0]);
  for (const side of SIDES) {
    helmet
      .drum(side * 0.073, 0.041, 0.001, 0.044, 0.041, SHELL, ROT_Z)
      .drum(side * 0.095, 0.041, 0.001, 0.019, 0.012, RUST, ROT_Z);
  }
  armorFor.head = mount(head, helmet, armor);
  lightsFor.head = glowing(
    head,
    new THREE.BoxGeometry(0.116, 0.019, 0.008),
    energy,
    0,
    0.048,
    -0.079,
  );

  const limbs = SIDES.map((side) => {
    const name = side < 0 ? "left" : "right";
    const shoulder = bone(spine, name + "-shoulder", side * 0.179, 0.241, 0);
    shoulder.rotation.order = "YXZ";
    const arm = new Model()
      .drum(0, -0.008, 0, 0.059, 0.106, FRAME, ROT_Z)
      .drum(side * 0.048, -0.008, 0, 0.039, 0.018, METAL, ROT_Z)
      .box(0, -0.075, 0, 0.065, 0.163, 0.072, SHELL)
      .drum(0, -0.15, 0, 0.043, 0.082, RUBBER, ROT_Z)
      .drum(side * 0.044, -0.151, 0, 0.023, 0.012, METAL, ROT_Z);
    mount(shoulder, arm, armor);
    const pauldrons = new Model();
    panel(pauldrons, side * 0.028, -0.018, 0, 0.146, 0.14, 0.174, SHELL, [
      0,
      0,
      -side * 0.28,
    ]);
    panel(pauldrons, side * 0.047, -0.011, -0.08, 0.102, 0.088, 0.037, PANEL, [
      0.25,
      side * 0.18,
      -side * 0.29,
    ]);
    pauldrons
      .box(side * 0.058, -0.018, -0.1, 0.052, 0.016, 0.012, RUST, [
        0.25,
        side * 0.18,
        -side * 0.29,
      ])
      .box(side * 0.099, 0.009, 0.007, 0.012, 0.046, 0.112, EDGE, [
        0,
        0,
        -side * 0.23,
      ]);
    armorFor[name + "Arm"] = mount(shoulder, pauldrons, armor);

    const elbow = bone(shoulder, name + "-elbow", 0, -0.151);
    const fist = new Model()
      .box(0, -0.075, 0.005, 0.075, 0.145, 0.089, FRAME)
      .box(0, -0.138, -0.008, 0.078, 0.059, 0.082, METAL);
    panel(fist, 0, -0.072, -0.001, 0.101, 0.109, 0.112, PANEL, [0.1, 0, 0]);
    for (let knuckle = -1; knuckle <= 1; knuckle++)
      fist.box(knuckle * 0.021, -0.152, -0.04, 0.015, 0.037, 0.023, FRAME);
    if (side > 0) {
      fist
        .box(side * 0.057, -0.073, -0.036, 0.046, 0.12, 0.128, FRAME)
        .drum(side * 0.064, -0.073, -0.113, 0.019, 0.084, METAL, ROT_X, 6)
        .drum(side * 0.064, -0.073, -0.157, 0.025, 0.022, SHELL, ROT_X, 6);
    }
    mount(elbow, fist, armor);

    const hip = bone(root, name + "-hip", side * 0.1, 0.458);
    const thigh = new Model()
      .drum(0, 0, 0.005, 0.055, 0.105, FRAME, ROT_Z)
      .box(0, -0.098, 0.014, 0.083, 0.171, 0.081, SHELL)
      .drum(0, -0.205, 0.01, 0.041, 0.097, RUBBER, ROT_Z)
      .drum(side * 0.051, -0.205, 0.01, 0.025, 0.015, METAL, ROT_Z);
    panel(thigh, side * 0.007, -0.083, -0.025, 0.109, 0.132, 0.082, PANEL, [
      0.09,
      0,
      side * 0.12,
    ]);
    mount(hip, thigh, armor);

    const knee = bone(hip, name + "-knee", 0, -0.2);
    const shin = new Model()
      .box(0, -0.104, 0.016, 0.081, 0.161, 0.078, FRAME)
      .drum(side * 0.026, -0.105, 0.055, 0.014, 0.129, METAL)
      .drum(side * 0.026, -0.153, 0.062, 0.019, 0.048, RUBBER)
      .drum(0, -0.223, 0.017, 0.033, 0.075, METAL, ROT_Z);
    mount(knee, shin, armor);
    const greave = new Model()
      .box(0, -0.087, 0.007, 0.107, 0.135, 0.103, SHELL)
      .box(0, -0.082, -0.063, 0.05, 0.113, 0.026, RUST);
    panel(greave, 0, -0.098, -0.042, 0.109, 0.167, 0.055, PANEL, [-0.14, 0, 0]);
    panel(greave, 0, -0.013, -0.048, 0.102, 0.077, 0.044, EDGE);
    armorFor[name + "Leg"] = mount(knee, greave, armor);

    const foot = bone(knee, name + "-foot", 0, -0.209);
    const shoe = new Model()
      .box(0, -0.033, -0.025, 0.123, 0.03, 0.202, RUBBER)
      .box(0, -0.005, -0.015, 0.112, 0.046, 0.162, FRAME)
      .box(0, 0.008, -0.079, 0.101, 0.03, 0.078, SHELL, [-0.3, 0, 0])
      .box(0, 0.016, -0.09, 0.076, 0.009, 0.048, RUST, [-0.3, 0, 0]);
    for (const x of [-0.038, 0.038])
      shoe.box(x, -0.028, -0.127, 0.034, 0.03, 0.02, METAL);
    mount(foot, shoe, armor);
    return { side, shoulder, elbow, hip, knee, foot };
  });
  return {
    root,
    spine,
    hips: hipPlates,
    head,
    vent,
    limbs,
    armorFor,
    lightsFor,
  };
}
