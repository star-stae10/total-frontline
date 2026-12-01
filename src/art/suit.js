import * as THREE from "three";
import { Model, TEAM_COLORS } from "./models.js";

const HARDWARE = 0x2b3638;
const STEEL = 0x566364;
const CERAMIC = 0xb6bca8;
const VISOR = 0x1e3d43;
const LIGHT = 0x7ee3dd;
const BLUE = { shell: 0x3d5c69, plate: 0x64818a };
const RED = { shell: 0x664338, plate: 0x966958 };
const SIDES = [-1, 1];
const X_AXIS = [0, 0, Math.PI / 2];

export const SUIT_BODY_REVEAL = 0.82;

// Sectioned armor uses wider upper plates and clipped corners to catch the sun.
function plate(sections) {
  const outline = [
    [-0.7, -1],
    [-1, -0.65],
    [-1, 0.65],
    [-0.7, 1],
    [0.7, 1],
    [1, 0.65],
    [1, -0.65],
    [0.7, -1],
  ];
  const rings = sections.map(([y, w, d, z]) =>
    outline.map(([x, depth]) => [x * w, y, z + depth * d]),
  );
  const vertices = [];
  const low = rings[0];
  const high = rings.at(-1);
  for (let i = 0; i < outline.length; i++) {
    const next = (i + 1) % outline.length;
    vertices.push(
      0,
      sections[0][0],
      sections[0][3],
      ...low[next],
      ...low[i],
      0,
      sections.at(-1)[0],
      sections.at(-1)[3],
      ...high[i],
      ...high[next],
    );
    for (let level = 1; level < rings.length; level++) {
      const bottom = rings[level - 1];
      const top = rings[level];
      vertices.push(
        ...bottom[i],
        ...bottom[next],
        ...top[next],
        ...bottom[i],
        ...top[next],
        ...top[i],
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}

function mount(parent, model, material, name) {
  const mesh = new THREE.Mesh(model.geometry(), material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function joint(parent, model, material, name, target, entry) {
  const pivot = new THREE.Group();
  pivot.name = name;
  mount(pivot, model, material, name + "-armor");
  pivot.position.set(...target);
  parent.add(pivot);
  return { pivot, target, entry };
}

function underside({ shell, plate: trim }) {
  return new Model()
    .paint(
      plate([
        [-0.12, 0.22, 0.15, 0],
        [0.14, 0.24, 0.16, 0],
        [0.42, 0.28, 0.17, 0],
        [0.55, 0.19, 0.14, 0],
      ]),
      0,
      0,
      0,
      HARDWARE,
    )
    .box(0, -0.06, -0.09, 0.38, 0.22, 0.19, shell)
    .box(0, 0.04, -0.168, 0.37, 0.07, 0.07, STEEL)
    .box(0, -0.034, -0.181, 0.19, 0.08, 0.07, trim)
    .drum(0, 0.565, 0, 0.12, 0.14, STEEL);
}

function torso({ shell, plate: trim, marking }) {
  const chest = new Model().paint(
    plate([
      [-0.238, 0.185, 0.12, 0.014],
      [-0.071, 0.253, 0.18, -0.025],
      [0.135, 0.321, 0.19, -0.04],
      [0.207, 0.247, 0.151, -0.018],
    ]),
    0,
    0,
    0,
    shell,
  );
  for (const side of SIDES) {
    chest
      .box(side * 0.128, 0.103, -0.215, 0.224, 0.083, 0.044, trim, [
        -0.1,
        -side * 0.08,
        side * 0.29,
      ])
      .box(side * 0.134, 0.137, -0.244, 0.133, 0.023, 0.017, marking, [
        0,
        -side * 0.08,
        side * 0.29,
      ])
      .box(side * 0.177, -0.119, -0.149, 0.084, 0.103, 0.065, HARDWARE, [
        -0.1,
        0,
        side * 0.24,
      ]);
  }
  return chest
    .box(0, -0.012, -0.219, 0.092, 0.175, 0.063, STEEL, [-0.16, 0, 0])
    .box(0, 0.019, -0.26, 0.044, 0.112, 0.022, LIGHT, [-0.16, 0, 0])
    .box(0, -0.16, -0.169, 0.16, 0.055, 0.058, CERAMIC);
}

function helmet({ shell, plate: trim, marking }) {
  const head = new Model().paint(
    plate([
      [-0.125, 0.12, 0.125, -0.019],
      [-0.032, 0.164, 0.153, -0.013],
      [0.08, 0.173, 0.171, 0.009],
      [0.158, 0.118, 0.145, 0.022],
    ]),
    0,
    0,
    0,
    shell,
  );
  for (const side of SIDES) {
    head
      .box(side * 0.126, -0.013, -0.123, 0.093, 0.124, 0.076, CERAMIC, [
        -0.29,
        -side * 0.31,
        -side * 0.31,
      ])
      .drum(side * 0.174, 0.009, 0.019, 0.079, 0.029, HARDWARE, X_AXIS)
      .box(side * 0.19, 0.029, 0.022, 0.017, 0.047, 0.061, marking);
  }
  return head
    .box(0, 0.054, -0.163, 0.273, 0.075, 0.05, VISOR, [-0.17, 0, 0])
    .box(0, 0.065, -0.194, 0.229, 0.019, 0.013, LIGHT)
    .box(0, 0.117, -0.155, 0.278, 0.051, 0.071, trim, [-0.22, 0, 0])
    .box(0, -0.084, -0.147, 0.122, 0.063, 0.057, HARDWARE)
    .box(0, 0.116, 0.158, 0.085, 0.04, 0.029, marking);
}

function arm({ shell, plate: trim, marking }, side) {
  const hand = new Model()
    .paint(
      plate([
        [-0.48, 0.076, 0.072, -0.027],
        [-0.426, 0.101, 0.104, -0.019],
        [-0.271, 0.11, 0.105, 0.006],
        [-0.205, 0.077, 0.083, 0.01],
      ]),
      0,
      0,
      0,
      shell,
    )
    .paint(
      plate([
        [-0.199, 0.093, 0.085, 0],
        [-0.012, 0.127, 0.108, 0.018],
        [0.072, 0.114, 0.1, 0.007],
        [0.11, 0.076, 0.07, 0.012],
      ]),
      side * 0.023,
      0,
      0,
      trim,
      [0, 0, -side * 0.1],
    )
    .drum(0, -0.211, 0.009, 0.084, 0.13, HARDWARE)
    .box(0, -0.508, -0.048, 0.124, 0.139, 0.126, HARDWARE, [-0.27, 0, 0])
    .box(side * 0.112, -0.056, 0, 0.068, 0.06, 0.202, marking, [
      0,
      0,
      -side * 0.12,
    ])
    .box(side * 0.077, -0.343, -0.071, 0.094, 0.171, 0.122, trim, [
      -0.12,
      0,
      side * 0.11,
    ]);

  hand
    .box(0, -0.364, -0.113, 0.118, 0.1, 0.12, STEEL)
    .drum(0, -0.415, -0.135, 0.055, 0.089, STEEL)
    .drum(0, -0.465, -0.135, 0.044, 0.018, VISOR)
    .drum(0, -0.476, -0.135, 0.024, 0.008, LIGHT);
  return hand;
}

function boot({ shell, plate: trim, marking }, side) {
  return new Model()
    .paint(
      plate([
        [-0.34, 0.086, 0.109, 0.032],
        [-0.181, 0.114, 0.108, 0.022],
        [0.008, 0.116, 0.097, 0.011],
      ]),
      0,
      0,
      0,
      HARDWARE,
    )
    .paint(
      plate([
        [-0.727, 0.082, 0.074, 0.023],
        [-0.48, 0.108, 0.093, -0.003],
        [-0.312, 0.116, 0.101, -0.021],
        [-0.254, 0.092, 0.084, -0.016],
      ]),
      0,
      0,
      0,
      shell,
    )
    .box(side * 0.061, -0.119, -0.073, 0.115, 0.212, 0.081, trim, [
      -0.08,
      0,
      side * 0.11,
    ])
    .box(0, -0.358, -0.12, 0.141, 0.14, 0.067, CERAMIC, [-0.16, 0, 0])
    .box(side * 0.087, -0.49, 0.04, 0.057, 0.151, 0.107, marking)
    .box(0, -0.741, -0.035, 0.181, 0.143, 0.278, trim)
    .box(0, -0.808, -0.056, 0.196, 0.063, 0.323, HARDWARE)
    .drum(0, -0.797, 0.073, 0.077, 0.08, STEEL)
    .drum(0, -0.843, 0.073, 0.052, 0.016, VISOR);
}

function backpack({ shell, plate: trim, marking }) {
  const pack = new Model()
    .box(0, -0.129, 0.012, 0.338, 0.47, 0.161, HARDWARE)
    .paint(
      plate([
        [-0.328, 0.124, 0.087, 0.065],
        [-0.146, 0.173, 0.13, 0.08],
        [0.071, 0.18, 0.126, 0.065],
        [0.159, 0.135, 0.102, 0.057],
      ]),
      0,
      0,
      0,
      shell,
    )
    .box(0, -0.087, 0.214, 0.119, 0.359, 0.026, trim)
    .box(0, -0.196, 0.231, 0.033, 0.121, 0.014, LIGHT);
  for (const side of SIDES) {
    pack
      .box(side * 0.182, 0.014, 0.058, 0.163, 0.26, 0.181, trim, [
        0,
        0,
        -side * 0.3,
      ])
      .box(side * 0.16, 0.094, 0.161, 0.1, 0.047, 0.052, marking);
    for (let vent = 0; vent < 3; vent++) {
      pack.box(
        side * 0.114,
        -0.021 - 0.062 * vent,
        0.21,
        0.079,
        0.027,
        0.019,
        HARDWARE,
      );
    }
  }
  return pack;
}

function booster({ shell, plate: trim, marking }, side) {
  return new Model()
    .paint(
      plate([
        [-0.275, 0.092, 0.08, 0.013],
        [-0.079, 0.117, 0.111, 0.023],
        [0.145, 0.104, 0.089, -0.014],
        [0.23, 0.073, 0.064, -0.031],
      ]),
      0,
      0,
      0,
      shell,
    )
    .box(side * 0.088, 0.017, 0.025, 0.071, 0.358, 0.189, trim, [
      0.095,
      0,
      side * 0.14,
    ])
    .box(side * 0.117, 0.055, 0.031, 0.033, 0.12, 0.172, marking, [
      0.095,
      0,
      side * 0.14,
    ])
    .box(0, -0.072, 0.142, 0.104, 0.117, 0.029, CERAMIC)
    .drum(0, -0.27, 0.018, 0.09, 0.153, STEEL, undefined, 8, 0.103)
    .drum(0, -0.351, 0.018, 0.061, 0.013, VISOR);
}

function exhaust(parent, geometry, material, x, y, z) {
  const jet = new THREE.Mesh(geometry, material);
  jet.name = "exhaust";
  jet.position.set(x, y, z);
  jet.visible = false;
  parent.add(jet);
  return jet;
}

function exhaustGeometry() {
  const geometry = new THREE.CylinderGeometry(
    0.064,
    0.005,
    0.75,
    6,
    3,
    true,
  ).translate(0, -0.375, 0);
  const position = geometry.getAttribute("position");
  const colors = [];
  const pale = new THREE.Color(0xe8ffeb);
  const cool = new THREE.Color(0x227e9c);
  const tint = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    tint.copy(pale).lerp(cool, -position.getY(i) / 0.75);
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function makeSuit(team) {
  const group = new THREE.Group();
  group.name = "flight-suit";
  group.visible = false;
  const frame = new THREE.Group();
  frame.position.y = 0.87;
  group.add(frame);
  const palette = {
    ...(team === "red" ? RED : BLUE),
    marking: TEAM_COLORS[team] ?? TEAM_COLORS.neutral,
  };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const body = mount(frame, underside(palette), material, "undersuit");
  const chest = joint(
    frame,
    torso(palette),
    material,
    "chest",
    [0, 0.285, -0.039],
    [0.19, 0.59, [-1.4, 0.69, -2.35], [-1.08, 1.8, -0.56]],
  );
  const head = joint(
    frame,
    helmet(palette),
    material,
    "helmet",
    [0, 0.788, -0.007],
    [0.54, 0.94, [0.63, 2.24, -0.55], [0.51, -2.2, 0.69]],
  );
  const pack = joint(
    frame,
    backpack(palette),
    material,
    "pack",
    [0, 0.421, 0.234],
    [0.09, 0.49, [0.9, 0.52, 2.6], [1.0, -1.05, 0.47]],
  );
  const jetGeometry = exhaustGeometry();
  const jetMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const boosters = SIDES.map((side) => {
    const hinge = new THREE.Group();
    hinge.name = "booster-hinge";
    hinge.position.set(side * 0.248, -0.006, 0.106);
    mount(hinge, booster(palette, side), material, "booster");
    pack.pivot.add(hinge);
    const jet = exhaust(hinge, jetGeometry, jetMaterial, 0, -0.351, 0.018);
    return { hinge, jet, side };
  });
  const limbs = SIDES.map((side) => {
    const sideName = side < 0 ? "left" : "right";
    const gauntlet = joint(
      frame,
      arm(palette, side),
      material,
      sideName + "-gauntlet",
      [side * 0.354, 0.398, -0.018],
      [
        side < 0 ? 0.41 : 0.47,
        side < 0 ? 0.78 : 0.82,
        [side * 2.6, 0.72, side < 0 ? 0.78 : -0.23],
        [side * 1.5, -side * 1.1, side * 1.8],
      ],
    );
    const leg = joint(
      frame,
      boot(palette, side),
      material,
      sideName + "-boot",
      [side * 0.133, -0.027, 0.01],
      [
        side < 0 ? 0.01 : 0.075,
        side < 0 ? 0.42 : 0.49,
        [side * 2.15, 0.75, side < 0 ? 0.6 : -1.2],
        [-0.9, side * 1.25, side * 1.15],
      ],
    );
    const jet = exhaust(leg.pivot, jetGeometry, jetMaterial, 0, -0.851, 0.073);
    return { gauntlet, leg, jet, side };
  });
  const pieces = [
    chest,
    head,
    pack,
    ...limbs.flatMap(({ gauntlet, leg }) => [gauntlet, leg]),
  ];
  const rings = [0x8af8dc, 0xe6c67b].map((color) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.018, 4, 40),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    group.add(ring);
    return ring;
  });
  return { group, frame, body, head, limbs, boosters, pieces, rings };
}

function assemble({ pivot, target, entry }, progress) {
  const [start, end, offset, spin] = entry;
  const time = THREE.MathUtils.smoothstep(progress, start, end);
  const remaining = 1 - time;
  const arc = Math.sin(Math.PI * time) * 0.42;
  pivot.visible = progress >= start;
  pivot.position.set(
    target[0] + offset[0] * remaining,
    target[1] + offset[1] * remaining + arc,
    target[2] + offset[2] * remaining,
  );
  pivot.rotation.set(
    spin[0] * remaining,
    spin[1] * remaining,
    spin[2] * remaining,
  );
  pivot.scale.setScalar(0.73 + 0.27 * time);
}

function pulse(jet, amount, phase, scale) {
  jet.visible = amount > 0;
  if (jet.visible)
    jet.scale.set(scale, amount * (0.85 + 0.15 * Math.sin(phase)), scale);
}

export function animateSuit(
  suit,
  {
    progress = 1,
    active = false,
    elapsed = 0,
    flying = false,
    pitch = 0,
    roll = 0,
    moving = false,
    thrust = 0,
    firing = false,
  } = {},
) {
  const time = active ? 1 : THREE.MathUtils.clamp(progress, 0, 1);
  const airborne = active && flying;
  const power = airborne
    ? 0.62 + 0.46 * THREE.MathUtils.clamp(thrust, 0, 1)
    : 0;
  const walk = active && moving && !airborne;
  const phase = elapsed * 9.4;
  const stride = walk ? Math.sin(phase) * 0.44 : 0;
  const aim = THREE.MathUtils.clamp(pitch, -0.85, 0.85);
  suit.group.visible = active || time > 0;
  suit.frame.position.y = 0.87 + (walk ? Math.abs(Math.cos(phase)) * 0.039 : 0);
  // The frame has a waist pivot so banking doesn't drag the helmet off axis.
  suit.frame.rotation.set(
    airborne ? -0.24 - aim * 0.4 : 0,
    0,
    airborne ? roll : 0,
  );
  suit.body.visible = active || time >= SUIT_BODY_REVEAL;
  for (const [index, ring] of suit.rings.entries()) {
    const start = index === 0 ? 0.16 : 0.77;
    const end = index === 0 ? 0.64 : 1;
    const wave = THREE.MathUtils.smoothstep(time, start, end);
    ring.visible = !active && time > start && time < end;
    if (ring.visible) {
      ring.position.y = index === 0 ? 0.1 + wave * 1.55 : 0.9;
      ring.scale.setScalar(
        index === 0 ? 1.25 - 0.65 * wave : 0.52 + 1.8 * wave,
      );
      ring.material.opacity = Math.sin(Math.PI * wave) * 0.72;
    }
  }
  for (const piece of suit.pieces) assemble(piece, time);
  for (const { hinge, jet, side } of suit.boosters) {
    const spread = airborne
      ? 1
      : THREE.MathUtils.smoothstep(time, 0.39, 0.87) * 0.26;
    hinge.rotation.set(
      -spread * 0.19,
      side * spread * 0.18,
      side * spread * -0.44,
    );
    pulse(jet, power * 1.14, elapsed * 37 + side, 1.1);
  }
  for (const { gauntlet, leg, jet, side } of suit.limbs) {
    if (active) {
      gauntlet.pivot.rotation.set(
        firing ? 1.28 + aim * 0.75 : airborne ? -0.21 : -stride * side,
        0,
        side * (airborne ? 0.19 : 0.056),
      );
      leg.pivot.rotation.set(
        airborne ? 0.25 + side * 0.079 : stride * side,
        0,
        side * (airborne ? 0.075 : 0.026),
      );
    }
    pulse(jet, power * 0.82, elapsed * 38 - side, 0.72);
  }
  if (active) suit.head.pivot.rotation.x = aim * (airborne ? 0.58 : 0.74);
}

export function makeSuitStation(team) {
  const group = new THREE.Group();
  group.name = "suit-station";
  const symbol = new THREE.Group();
  group.add(symbol);
  const shell = 0x444f46;
  const trim = 0x717963;
  const marking = TEAM_COLORS[team] ?? TEAM_COLORS.neutral;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const cradle = new Model()
    .drum(0, 0.085, 0, 1.24, 0.17, HARDWARE, undefined, 8)
    .drum(0, 0.181, 0, 1.24, 0.095, shell, undefined, 8, 1.13)
    .drum(0, 0.235, 0.013, 0.76, 0.027, STEEL, undefined, 8)
    .drum(0, 0.253, 0.013, 0.64, 0.02, HARDWARE, undefined, 8)
    .box(0, 0.33, 0.685, 1.43, 0.273, 0.327, shell);
  const markings = new Model().box(
    0,
    0.207,
    -1.07,
    0.63,
    0.038,
    0.31,
    0xffffff,
    [-0.26, 0, 0],
  );
  for (const side of SIDES) {
    cradle
      .paint(
        plate([
          [0.22, 0.236, 0.18, 0],
          [0.47, 0.226, 0.18, 0],
          [1.29, 0.163, 0.148, 0.04],
          [1.48, 0.114, 0.131, 0.04],
        ]),
        side * 0.8,
        0,
        0.56,
        shell,
        [0, 0, side * 0.13],
      )
      .box(side * 0.79, 0.93, 0.411, 0.237, 0.726, 0.072, trim, [
        -0.052,
        0,
        side * 0.13,
      ])
      .box(side * 0.683, 1.206, 0.376, 0.059, 0.238, 0.024, LIGHT, [
        -0.052,
        0,
        side * 0.13,
      ])
      .drum(side * 0.403, 0.285, 0.18, 0.053, 0.036, LIGHT, undefined, 6);
    markings.box(side * 0.799, 0.385, 0.352, 0.301, 0.21, 0.091, 0xffffff);
    for (let step = 0; step < 3; step++) {
      cradle.box(
        side * 0.734,
        0.22,
        -0.528 + step * 0.157,
        0.244,
        0.024,
        0.053,
        CERAMIC,
        [0, side * 0.27, 0],
      );
    }
  }
  mount(symbol, cradle, material, "deployment-cradle");
  const badge = mount(
    symbol,
    markings,
    new THREE.MeshLambertMaterial({ color: marking }),
    "station-team-markings",
  );
  return { group, symbol, badge };
}
