import * as THREE from "three";
import { Model } from "./models.js";

const OBSIDIAN = 0x24262c;
const BASALT = 0x3d4750;
const SLATE = 0x526068;
const PEWTER = 0x748481;
const TALON = 0xbfa99b;
const FISSURE = 0x864448;
const HINGE = 0x39333e;
const SIDES = [-1, 1];

function joint(parent, name, x = 0, y = 0, z = 0) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  group.rotation.order = "YXZ";
  parent.add(group);
  return group;
}

function mount(parent, model, material, shadow = true) {
  const mesh = new THREE.Mesh(model.geometry(), material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

// Each cross section can change elevation, muscle mass and width independently.
function profile(sections) {
  const outline = [
    [0, -1],
    [0.77, -0.64],
    [1, -0.05],
    [0.69, 0.73],
    [0, 1],
    [-0.69, 0.73],
    [-1, -0.05],
    [-0.77, -0.64],
  ];
  const ring = ([z, y, w, h]) =>
    outline.map(([x, height]) => [x * w, y + height * h, z]);
  const vertices = [];
  const first = sections[0];
  const last = sections.at(-1);
  const rings = sections.map(ring);
  for (let i = 0; i < outline.length; i++) {
    const next = (i + 1) % outline.length;
    vertices.push(
      0,
      first[1],
      first[0],
      ...rings[0][next],
      ...rings[0][i],
      0,
      last[1],
      last[0],
      ...rings.at(-1)[i],
      ...rings.at(-1)[next],
    );
    for (let j = 0; j < rings.length - 1; j++) {
      const a = rings[j];
      const b = rings[j + 1];
      vertices.push(
        ...a[i],
        ...a[next],
        ...b[next],
        ...a[i],
        ...b[next],
        ...b[i],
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

function shell(model, sections, tint, x = 0, y = 0, z = 0) {
  return model.paint(profile(sections), x, y, z, tint);
}

function shard(model, root, point, width, thickness, tint) {
  const v = [
    [root[0] - width, root[1], root[2] - thickness],
    [root[0] + width, root[1], root[2] - thickness],
    [root[0], root[1] - width * 0.36, root[2] + thickness],
    point,
  ];
  const triangles = [
    [0, 1, 2],
    [0, 3, 1],
    [0, 2, 3],
    [1, 3, 2],
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      triangles.flatMap((face) => face.flatMap((i) => v[i])),
      3,
    ),
  );
  geometry.computeVertexNormals();
  return model.paint(geometry, 0, 0, 0, tint);
}

function trunk(parent, armor, energy) {
  const body = shell(
    new Model(),
    [
      [-0.405, 0.045, 0.075, 0.084],
      [-0.27, 0.025, 0.157, 0.151],
      [-0.105, -0.024, 0.18, 0.151],
      [0.095, -0.069, 0.155, 0.134],
      [0.226, -0.078, 0.141, 0.115],
      [0.347, -0.021, 0.063, 0.053],
    ],
    BASALT,
  );
  shell(
    body,
    [
      [-0.328, -0.058, 0.061, 0.065],
      [-0.222, -0.126, 0.109, 0.084],
      [-0.054, -0.144, 0.115, 0.06],
      [0.15, -0.126, 0.075, 0.038],
    ],
    HINGE,
  );
  for (const side of SIDES) {
    body
      .poly(side * 0.129, -0.072, -0.19, 0.09, 0.138, 0.143, SLATE)
      .poly(side * 0.107, -0.124, 0.218, 0.087, 0.105, 0.101, BASALT);
  }
  mount(parent, body, armor);

  const chest = new Model();
  const chestLight = new Model();
  for (const side of SIDES) {
    shell(
      chest,
      [
        [-0.275, -0.087, 0.035, 0.06],
        [-0.133, -0.091, 0.067, 0.08],
        [0.035, -0.119, 0.049, 0.053],
        [0.128, -0.119, 0.024, 0.023],
      ],
      PEWTER,
      side * 0.126,
    );
    for (let row = 0; row < 3; row++) {
      chestLight.box(
        side * (0.152 - 0.012 * row),
        -0.1 - row * 0.025,
        -0.202 + row * 0.012,
        0.024,
        0.01,
        0.14,
        0xffffff,
        [0.1, 0, -side * 0.37],
      );
    }
  }
  const core = mount(parent, chest, armor);
  const glow = mount(parent, chestLight, energy, false);
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), energy);
  heart.scale.set(0.84, 1, 1.22);
  heart.position.set(0, -0.081, -0.277);
  parent.add(heart);
  return { core, glow, heart };
}

function dorsal(parent, armor, energy) {
  const crest = new Model();
  const lines = new Model();
  const slices = [
    [-0.225, 0.138, 0.297, 0.058, 0.074],
    [-0.109, 0.117, 0.402, 0.066, 0.087],
    [0.017, 0.087, 0.356, 0.061, 0.078],
    [0.128, 0.063, 0.286, 0.057, 0.073],
    [0.244, 0.035, 0.208, 0.05, 0.065],
  ];
  for (const [z, start, end, w, depth] of slices) {
    shard(crest, [0, start, z], [0.009, end, z + 0.116], w, depth, SLATE);
    for (const side of SIDES) {
      shard(
        crest,
        [side * 0.065, start - 0.015, z + 0.043],
        [side * 0.126, end * 0.8, z + 0.161],
        w * 0.58,
        depth * 0.7,
        BASALT,
      );
      shard(
        lines,
        [side * 0.019, start + 0.018, z - 0.06],
        [side * 0.018, end - 0.061, z + 0.084],
        0.012,
        0.017,
        0xffffff,
      );
    }
  }
  const back = mount(parent, crest, armor);
  const glow = mount(parent, lines, energy, false);
  return { back, glow };
}

function skull(parent, armor, energy) {
  const head = joint(parent, "riftback-head", 0, 0.088, -0.33);
  const face = shell(
    new Model(),
    [
      [-0.281, -0.008, 0.047, 0.036],
      [-0.217, 0.014, 0.065, 0.049],
      [-0.117, 0.038, 0.096, 0.065],
      [0.006, 0.021, 0.074, 0.059],
      [0.075, -0.02, 0.07, 0.052],
    ],
    SLATE,
  );
  const crown = new Model();
  const eyes = new Model();
  for (const side of SIDES) {
    face.box(side * 0.047, -0.018, -0.236, 0.048, 0.024, 0.074, OBSIDIAN, [
      0.1,
      -side * 0.22,
      0,
    ]);
    shell(
      crown,
      [
        [-0.196, 0.027, 0.027, 0.025],
        [-0.084, 0.051, 0.041, 0.04],
        [0.033, 0.042, 0.029, 0.031],
      ],
      PEWTER,
      side * 0.066,
    );
    shard(
      crown,
      [side * 0.076, 0.068, -0.01],
      [side * 0.11, 0.158, 0.035],
      0.029,
      0.059,
      BASALT,
    );
    shard(
      crown,
      [side * 0.067, 0.029, 0.029],
      [side * 0.133, 0.042, 0.112],
      0.026,
      0.042,
      SLATE,
    );
    eyes.box(side * 0.096, 0.029, -0.106, 0.017, 0.014, 0.057, 0xffffff, [
      0.13,
      -side * 0.24,
      side * 0.32,
    ]);
    for (let i = 0; i < 4; i++)
      shard(
        face,
        [side * (0.047 + i * 0.006), -0.032, -0.23 + i * 0.032],
        [side * (0.05 + i * 0.007), -0.063, -0.218 + i * 0.032],
        0.007,
        0.009,
        TALON,
      );
  }
  mount(head, face, armor);
  const plate = mount(head, crown, armor);
  const gaze = mount(head, eyes, energy, false);

  const jaw = joint(head, "riftback-jaw", 0, -0.039, -0.034);
  const mandible = shell(
    new Model(),
    [
      [-0.24, -0.005, 0.043, 0.022],
      [-0.156, -0.028, 0.061, 0.033],
      [-0.061, -0.017, 0.076, 0.032],
      [0.04, 0.002, 0.061, 0.029],
    ],
    OBSIDIAN,
  );
  for (const side of SIDES) {
    shard(
      mandible,
      [side * 0.052, 0.003, -0.177],
      [side * 0.065, 0.044, -0.163],
      0.011,
      0.014,
      TALON,
    );
    mandible.box(side * 0.064, -0.011, -0.078, 0.023, 0.023, 0.104, FISSURE, [
      0.1,
      side * 0.25,
      0,
    ]);
  }
  mount(jaw, mandible, armor);
  const throat = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.039, 0),
    energy,
  );
  throat.scale.set(0.91, 0.53, 1.38);
  throat.position.set(0, 0.008, -0.102);
  jaw.add(throat);
  const muzzle = joint(jaw, "riftback-mouth", 0, 0.036, -0.249);
  return { head, jaw, plate, eyes: gaze, muzzle };
}

function paws(parent, armor) {
  return [true, false].flatMap((front) =>
    SIDES.map((side) => {
      const name = side < 0 ? "left" : "right";
      const upperLen = front ? 0.218 : 0.206;
      const lowerLen = front ? 0.244 : 0.182;
      const limb = joint(
        parent,
        "riftback-" + name + (front ? "-front" : "-rear"),
        side * (front ? 0.171 : 0.14),
        front ? 0.517 : 0.444,
        front ? -0.204 : 0.23,
      );
      const upper = new Model()
        .poly(side * 0.035, -0.042, 0.014, 0.092, 0.102, 0.087, BASALT)
        .poly(
          side * 0.027,
          -0.147,
          front ? -0.025 : 0.034,
          0.065,
          0.1,
          0.078,
          SLATE,
        );
      mount(limb, upper, armor);

      const articulation = joint(
        limb,
        "riftback-" + name + "-hock",
        side * 0.028,
        -upperLen,
        front ? -0.039 : 0.055,
      );
      const lower = new Model()
        .poly(0, -lowerLen * 0.46, 0.007, 0.058, lowerLen * 0.69, 0.058, BASALT)
        .poly(0, -0.023, 0.008, 0.051, 0.054, 0.06, HINGE);
      mount(articulation, lower, armor);
      const scales = new Model();
      for (let i = 0; i < 3; i++)
        shard(
          scales,
          [side * 0.053, -0.073 - i * 0.049, -0.027],
          [side * (0.084 - i * 0.007), -0.103 - i * 0.049, 0.061],
          (3 - i) * 0.008,
          0.042,
          i === 0 ? PEWTER : SLATE,
        );
      const plate = mount(articulation, scales, armor);

      const foot = joint(
        articulation,
        "riftback-" + name + "-foot",
        0,
        -lowerLen,
        front ? 0.022 : -0.03,
      );
      const pads = new Model().poly(
        0,
        -0.013,
        -0.022,
        0.067,
        0.047,
        0.094,
        OBSIDIAN,
      );
      for (let digit = -1; digit <= 1; digit++) {
        const x = digit * 0.036;
        pads.poly(x, -0.042, -0.085, 0.025, 0.02, 0.052, BASALT);
        shard(
          pads,
          [x, -0.036, -0.103],
          [x + digit * 0.006, -0.049, -0.153 + 0.019 * Math.abs(digit)],
          0.015,
          0.028,
          TALON,
        );
      }
      mount(foot, pads, armor);
      return {
        side,
        front,
        limb,
        articulation,
        foot,
        plate,
        part: name + (front ? "Arm" : "Leg"),
      };
    }),
  );
}

function whip(parent, armor) {
  const segments = [];
  const widths = [0.063, 0.049, 0.034, 0.021, 0.011];
  const lengths = [0.158, 0.143, 0.127, 0.113, 0.095];
  let base = parent;
  for (let index = 0; index < widths.length; index++) {
    const w = widths[index];
    const length = lengths[index];
    const pivot = joint(
      base,
      "riftback-tail-" + index,
      0,
      index === 0 ? -0.034 : 0,
      index === 0 ? 0.317 : lengths[index - 1] * 0.86,
    );
    const segment = shell(
      new Model(),
      [
        [-0.023, 0, w, w * 0.95],
        [length * 0.37, -0.004, w * 0.93, w * 0.78],
        [length, -0.002, w * 0.65, w * 0.67],
      ],
      index % 2 === 0 ? BASALT : SLATE,
    );
    shard(
      segment,
      [0, w * 0.47, length * 0.48],
      [0.01, w * 1.89, length * 0.87],
      w * 0.48,
      w * 1.3,
      SLATE,
    );
    mount(pivot, segment, armor);
    segments.push(pivot);
    base = pivot;
  }
  return segments;
}

export function makeRiftback(parent, armor, energy) {
  const root = joint(parent, "riftback");
  const spine = joint(root, "riftback-trunk", 0, 0.604);
  const body = trunk(spine, armor, energy);
  const back = dorsal(spine, armor, energy);
  const head = skull(spine, armor, energy);
  const limbs = paws(root, armor);
  const tail = whip(spine, armor);
  const armorFor = { head: head.plate, core: body.core, back: back.back };
  for (const limb of limbs) armorFor[limb.part] = limb.plate;
  return {
    root,
    spine,
    head: head.head,
    jaw: head.jaw,
    muzzle: head.muzzle,
    tail,
    limbs,
    armorFor,
    lightsFor: {
      core: body.heart,
      head: head.eyes,
      chest: body.glow,
      back: back.glow,
    },
    vent: joint(spine, "riftback-fissure", 0, 0.178, 0.094),
  };
}

export function poseRiftback(model, boss, time, dt) {
  const { clamp, damp, smoothstep } = THREE.MathUtils;
  const alive = boss.hp > 0;
  const rushing = boss.activeSkill === "charge";
  const speed = alive ? Math.abs(boss.motionSpeed ?? 0) : 0;
  const scale = boss.height || 23;
  model.gait = damp(model.gait, clamp(speed / 15, 0, 1), 6.1, dt);
  model.walk += (speed * dt * Math.PI * 2) / (9 * (scale / 23));
  const stride = model.gait;
  const swing = Math.sin(model.walk) * stride;
  const skill = boss.activeSkill;
  const windup = clamp(
    (time - (boss.skillStartedAt ?? time)) /
      Math.max(
        0.05,
        (boss.skillImpactAt ?? time) - (boss.skillStartedAt ?? time),
      ),
    0,
    1,
  );
  const follow = clamp(
    (time - (boss.skillImpactAt ?? time)) /
      Math.max(0.05, (boss.skillUntil ?? time) - (boss.skillImpactAt ?? time)),
    0,
    1,
  );
  const prepared = windup < 1 ? smoothstep(windup, 0, 1) : 0;
  const release = windup >= 1 ? 1 - smoothstep(follow, 0, 1) : 0;
  const dying = alive ? 0 : smoothstep(model.fallAge, 0, 1.5);
  const slam = skill === "stomp" ? prepared - release * 0.58 : 0;
  const bite = skill === "punch" ? prepared * 0.5 + release * 0.8 : 0;
  const breath = skill === "cannon" ? prepared * 0.71 + release : 0;
  const roar =
    skill === "pulse" || skill === "overload" ? prepared * 0.7 + release : 0;
  const brace = boss.shieldActive ? 1 : 0;
  model.root.position.set(
    boss.x,
    boss.y - (dying * 0.15 + brace * 0.018) * scale,
    boss.z,
  );
  model.root.scale.setScalar(scale);
  model.root.rotation.set(
    dying * -0.13,
    boss.yaw + dying * 0.34,
    dying * -1.48,
    "YXZ",
  );
  model.spine.position.y =
    0.604 +
    Math.cos(model.walk * 2) * stride * 0.016 +
    slam * 0.038 -
    brace * 0.026;
  model.spine.rotation.set(
    -slam * 0.38 + (rushing ? -0.08 : 0) + roar * 0.18,
    swing * 0.09,
    swing * 0.073,
    "YXZ",
  );
  model.head.rotation.x =
    slam * 0.32 -
    bite * 0.28 +
    roar * 0.27 +
    breath * 0.12 +
    stride * Math.sin(model.walk * 2) * 0.05;
  model.head.rotation.y =
    -swing * 0.11 + bite * Math.sin(follow * Math.PI) * 0.24;
  model.head.position.z = -0.33 - bite * 0.066 - breath * 0.024;
  model.jaw.rotation.x = -Math.max(
    breath * 0.65,
    roar * 0.77,
    bite * 0.46,
    dying * 0.22,
  );
  if (breath > 0)
    model.head.rotation.x +=
      damp(0, boss.pitch ?? 0, 2.2, 0.63) * Math.max(prepared, release) * 0.48;
  for (const [index, tail] of model.tail.entries()) {
    tail.rotation.x =
      0.09 * Math.sin(model.walk + index * 0.82) * stride +
      0.032 +
      dying * 0.09;
    tail.rotation.y =
      Math.sin(model.walk * 0.82 - index * 0.71) * (0.072 + stride * 0.15) -
      release * (skill === "pulse" ? 0.29 : 0.06);
    tail.rotation.z =
      Math.cos(model.walk - index * 0.78) * stride * 0.06 * (rushing ? 0.7 : 1);
  }
  for (const { limb, articulation, foot, front, side } of model.limbs) {
    const footPhase =
      model.walk + (front ? 0 : Math.PI) + (side === -1 ? Math.PI : 0);
    const pace = Math.sin(footPhase) * stride;
    const lift = Math.max(0, Math.cos(footPhase)) * stride;
    const strike = front ? slam + (side > 0 ? bite * 0.63 : 0) : 0;
    limb.rotation.x =
      -pace * (rushing ? 0.68 : 0.51) +
      strike * 0.87 +
      dying * (front ? -0.82 : 0.65);
    limb.rotation.z = side * (0.044 + brace * 0.075 + dying * 0.2);
    articulation.rotation.x =
      lift * (front ? 0.63 : -0.67) -
      strike * 0.37 +
      dying * (front ? 1.18 : -1.02);
    foot.rotation.x =
      -limb.rotation.x -
      articulation.rotation.x +
      lift * (front ? 0.31 : -0.42);
  }
}
