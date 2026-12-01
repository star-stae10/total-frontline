import * as THREE from "three";
import { Model, TEAM_COLORS } from "./models.js";

const HARDWARE = 0x2b3638;
const STEEL = 0x566364;
const CERAMIC = 0xb6bca8;
const VISOR = 0x1e3d43;
const LIGHT = 0x7ee3dd;
const BLUE = {
  shell: 0x385768,
  trim: 0x5b7d8a,
  edge: 0x839e9f,
  accent: 0x597677,
};
const RED = {
  shell: 0x684a41,
  trim: 0x936a56,
  edge: 0xb89373,
  accent: 0x9b7154,
};
const IVORY = {
  shell: 0xbfbda9,
  trim: 0xd9cdb0,
  edge: 0xe3d9bb,
  accent: 0xaf6945,
};
const GRAPHITE = {
  shell: 0x353c46,
  trim: 0x465762,
  edge: 0x668985,
  accent: 0x378781,
};
const SIDES = [-1, 1];
const X_AXIS = [0, 0, Math.PI / 2];
const Z_AXIS = [Math.PI / 2, 0, 0];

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

function armor(model, sections, color, x = 0, y = 0, z = 0, rotation) {
  return model.paint(plate(sections), x, y, z, color, rotation);
}

function underside({ shell, trim, accent }) {
  const frame = armor(
    new Model(),
    [
      [-0.12, 0.22, 0.15, 0],
      [0.08, 0.224, 0.141, 0],
      [0.28, 0.25, 0.162, 0],
      [0.43, 0.28, 0.162, 0],
      [0.55, 0.172, 0.125, 0],
    ],
    HARDWARE,
  );
  armor(
    frame,
    [
      [-0.135, 0.126, 0.063, -0.011],
      [-0.091, 0.184, 0.079, -0.016],
      [-0.025, 0.205, 0.083, 0.004],
      [0.04, 0.191, 0.074, 0.015],
    ],
    shell,
    0,
    0,
    -0.106,
  );
  for (const side of SIDES) {
    frame
      .drum(side * 0.191, -0.035, 0.01, 0.084, 0.064, STEEL, X_AXIS)
      .drum(side * 0.214, -0.035, 0.01, 0.052, 0.025, accent, X_AXIS)
      .box(side * 0.177, 0.103, 0.12, 0.115, 0.183, 0.102, trim, [
        0.16,
        0,
        -side * 0.22,
      ]);
    for (let seal = 0; seal < 3; seal++) {
      frame.box(
        side * 0.171,
        0.02 + seal * 0.045,
        -0.151,
        0.112,
        0.022,
        0.029,
        seal === 1 ? trim : STEEL,
        [0, side * 0.27, side * 0.16],
      );
    }
  }
  return frame
    .box(0, -0.034, -0.203, 0.094, 0.062, 0.024, accent)
    .drum(0, 0.546, 0, 0.137, 0.064, HARDWARE, undefined, 10)
    .drum(0, 0.576, 0, 0.104, 0.108, STEEL, undefined, 10)
    .drum(0, 0.618, 0, 0.114, 0.023, HARDWARE, undefined, 10);
}

function torso({ shell, trim, edge, accent, marking }) {
  const chest = armor(
    new Model(),
    [
      [-0.238, 0.174, 0.108, 0.012],
      [-0.168, 0.201, 0.132, -0.002],
      [-0.067, 0.253, 0.173, -0.022],
      [0.113, 0.313, 0.176, -0.035],
      [0.168, 0.293, 0.171, -0.02],
      [0.219, 0.215, 0.132, -0.012],
    ],
    shell,
  );
  for (const side of SIDES) {
    // The two chest plates leave the central latch and rib seals exposed.
    armor(
      chest,
      [
        [-0.08, 0.067, 0.029, 0.026],
        [-0.009, 0.103, 0.043, -0.016],
        [0.072, 0.13, 0.055, -0.021],
        [0.114, 0.105, 0.034, 0.001],
      ],
      trim,
      side * 0.155,
      0.041,
      -0.164,
      [-0.08, -side * 0.21, side * 0.29],
    );
    chest
      .box(side * 0.147, 0.147, -0.211, 0.155, 0.027, 0.03, marking, [
        -0.11,
        -side * 0.21,
        side * 0.29,
      ])
      .box(side * 0.245, 0.085, -0.178, 0.082, 0.036, 0.036, edge, [
        -0.13,
        -side * 0.39,
        side * 0.28,
      ])
      .box(side * 0.185, -0.123, -0.137, 0.096, 0.105, 0.089, HARDWARE, [
        -0.15,
        -side * 0.35,
        side * 0.25,
      ])
      .drum(side * 0.232, 0.173, -0.161, 0.019, 0.013, STEEL, Z_AXIS, 6);
    for (let vent = 0; vent < 3; vent++) {
      chest.box(
        side * (0.151 + vent * 0.016),
        -0.157 + vent * 0.033,
        -0.18,
        0.071,
        0.011,
        0.015,
        vent === 0 ? accent : STEEL,
        [0, -side * 0.39, side * 0.25],
      );
    }
  }
  armor(
    chest,
    [
      [-0.094, 0.043, 0.027, 0.021],
      [-0.048, 0.057, 0.032, -0.012],
      [0.081, 0.056, 0.028, -0.009],
      [0.132, 0.036, 0.022, 0.011],
    ],
    HARDWARE,
    0,
    0,
    -0.215,
  );
  return chest
    .box(0, 0.067, -0.248, 0.063, 0.022, 0.016, edge)
    .box(0, 0.034, -0.251, 0.039, 0.012, 0.009, LIGHT)
    .box(0, 0.013, -0.249, 0.039, 0.011, 0.009, LIGHT)
    .box(0, -0.06, -0.239, 0.067, 0.072, 0.029, accent, [-0.15, 0, 0])
    .box(0, -0.172, -0.134, 0.125, 0.044, 0.05, edge);
}

function helmet({ shell, trim, edge, accent, marking }) {
  const head = armor(
    new Model(),
    [
      [-0.126, 0.091, 0.101, -0.014],
      [-0.095, 0.126, 0.115, -0.017],
      [-0.03, 0.152, 0.148, -0.013],
      [0.047, 0.17, 0.158, 0.004],
      [0.091, 0.163, 0.166, 0.016],
      [0.136, 0.137, 0.154, 0.016],
      [0.158, 0.088, 0.093, 0.028],
    ],
    shell,
  );
  armor(
    head,
    [
      [0.024, 0.109, 0.041, 0.005],
      [0.047, 0.142, 0.046, -0.002],
      [0.074, 0.148, 0.05, -0.012],
      [0.096, 0.129, 0.038, 0.005],
    ],
    VISOR,
    0,
    0,
    -0.143,
  );
  armor(
    head,
    [
      [0.091, 0.117, 0.044, 0.007],
      [0.111, 0.145, 0.045, 0.003],
      [0.134, 0.124, 0.037, 0.018],
      [0.146, 0.097, 0.029, 0.022],
    ],
    trim,
    0,
    0,
    -0.138,
  );
  armor(
    head,
    [
      [-0.131, 0.048, 0.033, 0.016],
      [-0.107, 0.071, 0.037, -0.012],
      [-0.058, 0.077, 0.046, -0.014],
      [-0.039, 0.05, 0.029, -0.011],
    ],
    HARDWARE,
    0,
    0,
    -0.127,
  );
  for (const side of SIDES) {
    armor(
      head,
      [
        [-0.071, 0.028, 0.032, 0.006],
        [-0.041, 0.041, 0.049, 0],
        [0.046, 0.038, 0.044, 0.009],
        [0.064, 0.025, 0.032, 0.012],
      ],
      edge,
      side * 0.103,
      -0.006,
      -0.113,
      [-0.2, -side * 0.38, side * 0.29],
    );
    head
      .drum(side * 0.148, 0.012, 0.036, 0.076, 0.05, HARDWARE, X_AXIS, 8)
      .drum(side * 0.172, 0.012, 0.036, 0.062, 0.023, trim, X_AXIS, 8, 0.054)
      .drum(side * 0.185, 0.012, 0.036, 0.037, 0.012, STEEL, X_AXIS, 8)
      .box(side * 0.194, 0.034, 0.05, 0.009, 0.024, 0.045, marking)
      .box(side * 0.113, 0.058, -0.185, 0.058, 0.013, 0.023, LIGHT, [
        0,
        -side * 0.39,
        side * 0.07,
      ])
      .box(side * 0.063, -0.067, -0.156, 0.032, 0.023, 0.041, accent, [
        -0.33,
        -side * 0.35,
        0,
      ]);
  }
  return head
    .box(0, 0.061, -0.203, 0.179, 0.014, 0.009, LIGHT)
    .box(0, 0.104, 0.173, 0.107, 0.044, 0.023, HARDWARE, [-0.26, 0, 0])
    .box(0, 0.106, 0.188, 0.071, 0.021, 0.011, marking)
    .box(0, 0.028, 0.173, 0.078, 0.038, 0.02, accent)
    .box(0, -0.086, -0.187, 0.064, 0.015, 0.015, trim);
}

function arm({ shell, trim, edge, accent, marking }, side) {
  const hand = armor(
    new Model(),
    [
      [-0.488, 0.068, 0.071, -0.027],
      [-0.426, 0.1, 0.098, -0.022],
      [-0.327, 0.105, 0.109, -0.006],
      [-0.258, 0.089, 0.096, 0.006],
      [-0.218, 0.071, 0.075, 0.01],
    ],
    shell,
  );
  armor(
    hand,
    [
      [-0.179, 0.081, 0.083, 0.006],
      [-0.074, 0.11, 0.106, 0.014],
      [0.016, 0.124, 0.116, 0.013],
      [0.079, 0.11, 0.093, 0.014],
      [0.118, 0.062, 0.056, 0.012],
    ],
    trim,
    side * 0.019,
    0,
    0,
    [0, 0, -side * 0.11],
  );
  armor(
    hand,
    [
      [-0.153, 0.022, 0.065, 0],
      [-0.101, 0.036, 0.099, -0.004],
      [0.006, 0.04, 0.108, -0.003],
      [0.062, 0.033, 0.082, 0.007],
    ],
    edge,
    side * 0.108,
    0,
    0.013,
    [0, 0, -side * 0.11],
  );
  armor(
    hand,
    [
      [-0.444, 0.025, 0.051, -0.01],
      [-0.399, 0.048, 0.083, -0.005],
      [-0.302, 0.043, 0.077, 0.005],
      [-0.275, 0.028, 0.045, 0.014],
    ],
    trim,
    side * 0.074,
    0,
    -0.021,
    [-0.12, 0, side * 0.08],
  );
  hand
    .drum(0, -0.205, 0.015, 0.077, 0.105, HARDWARE)
    .drum(side * 0.066, -0.208, 0.013, 0.067, 0.05, STEEL, X_AXIS)
    .drum(side * 0.097, -0.208, 0.013, 0.043, 0.014, accent, X_AXIS)
    .drum(0, -0.481, -0.042, 0.075, 0.037, accent)
    .box(side * 0.137, -0.023, 0.014, 0.015, 0.042, 0.111, marking, [
      0,
      0,
      -side * 0.11,
    ])
    .box(side * 0.064, -0.05, 0.124, 0.149, 0.033, 0.016, marking, [
      0,
      0,
      -side * 0.18,
    ])
    .box(0, -0.518, -0.045, 0.124, 0.113, 0.122, HARDWARE, [-0.17, 0, 0])
    .box(-side * 0.066, -0.519, -0.076, 0.029, 0.063, 0.041, trim, [
      0.16,
      0,
      side * 0.2,
    ])
    .box(0, -0.531, 0.018, 0.113, 0.052, 0.022, shell, [-0.17, 0, 0]);
  for (let stud = 0; stud < 3; stud++) {
    hand.box((stud - 1) * 0.033, -0.56, 0.011, 0.026, 0.031, 0.025, STEEL);
  }
  return hand
    .box(0, -0.371, -0.109, 0.121, 0.093, 0.121, HARDWARE)
    .drum(0, -0.41, -0.135, 0.058, 0.075, STEEL, undefined, 8, 0.052)
    .drum(0, -0.445, -0.135, 0.055, 0.022, edge)
    .drum(0, -0.463, -0.135, 0.049, 0.022, accent)
    .drum(0, -0.474, -0.135, 0.039, 0.011, VISOR)
    .drum(0, -0.48, -0.135, 0.021, 0.005, LIGHT);
}

function boot({ shell, trim, edge, accent, marking }, side) {
  const leg = armor(
    new Model(),
    [
      [-0.345, 0.076, 0.096, 0.015],
      [-0.253, 0.089, 0.098, 0.019],
      [-0.154, 0.108, 0.106, 0.026],
      [-0.026, 0.111, 0.105, 0.014],
      [0.013, 0.091, 0.081, 0.011],
    ],
    HARDWARE,
  );
  armor(
    leg,
    [
      [-0.718, 0.068, 0.071, 0.029],
      [-0.618, 0.076, 0.08, 0.018],
      [-0.454, 0.105, 0.103, 0.005],
      [-0.348, 0.113, 0.109, -0.009],
      [-0.289, 0.092, 0.092, -0.007],
    ],
    shell,
  );
  armor(
    leg,
    [
      [-0.173, 0.06, 0.038, 0.017],
      [-0.109, 0.087, 0.054, -0.008],
      [0.022, 0.079, 0.05, -0.007],
      [0.07, 0.056, 0.031, 0.007],
    ],
    trim,
    side * 0.036,
    -0.067,
    -0.071,
    [-0.08, -side * 0.21, side * 0.12],
  );
  armor(
    leg,
    [
      [-0.121, 0.042, 0.034, 0.038],
      [-0.064, 0.06, 0.038, 0.012],
      [0.043, 0.081, 0.042, -0.002],
      [0.102, 0.073, 0.037, 0.01],
      [0.126, 0.05, 0.028, 0.025],
    ],
    edge,
    0,
    -0.433,
    -0.096,
    [-0.13, 0, 0],
  );
  armor(
    leg,
    [
      [-0.817, 0.098, 0.155, -0.064],
      [-0.781, 0.096, 0.153, -0.066],
      [-0.749, 0.09, 0.146, -0.059],
      [-0.696, 0.078, 0.101, -0.019],
    ],
    trim,
  );
  armor(
    leg,
    [
      [-0.839, 0.097, 0.155, -0.064],
      [-0.82, 0.101, 0.161, -0.062],
      [-0.799, 0.097, 0.157, -0.064],
    ],
    HARDWARE,
  );
  leg
    .drum(side * 0.087, -0.321, 0.001, 0.072, 0.052, HARDWARE, X_AXIS)
    .drum(side * 0.112, -0.321, 0.001, 0.056, 0.018, accent, X_AXIS)
    .drum(side * 0.123, -0.321, 0.001, 0.029, 0.012, STEEL, X_AXIS)
    .box(side * 0.101, -0.463, 0.047, 0.023, 0.125, 0.079, marking, [
      -0.09,
      0,
      -side * 0.11,
    ])
    .box(side * 0.068, -0.456, 0.088, 0.052, 0.12, 0.047, trim, [
      -0.15,
      0,
      -side * 0.16,
    ])
    .box(0, -0.579, 0.09, 0.115, 0.072, 0.036, HARDWARE, [0.12, 0, 0])
    .box(0, -0.754, -0.187, 0.137, 0.032, 0.047, edge, [-0.33, 0, 0])
    .drum(0, -0.625, 0.071, 0.035, 0.185, STEEL, [-0.08, 0, 0], 6)
    .drum(0, -0.693, 0.082, 0.049, 0.111, HARDWARE, undefined, 8)
    .drum(0, -0.791, 0.073, 0.074, 0.072, accent)
    .drum(0, -0.827, 0.073, 0.07, 0.025, STEEL)
    .drum(0, -0.843, 0.073, 0.052, 0.016, VISOR);
  for (const z of [-0.159, -0.094, -0.027]) {
    leg.box(0, -0.836, z, 0.166, 0.011, 0.027, STEEL);
  }
  return leg;
}

function backpack({ shell, trim, edge, accent, marking }) {
  const pack = armor(
    new Model(),
    [
      [-0.347, 0.105, 0.071, 0.031],
      [-0.281, 0.149, 0.096, 0.062],
      [-0.122, 0.177, 0.118, 0.085],
      [0.053, 0.182, 0.125, 0.064],
      [0.133, 0.159, 0.117, 0.061],
      [0.175, 0.119, 0.084, 0.05],
    ],
    shell,
  );
  armor(
    pack,
    [
      [-0.266, 0.041, 0.022, 0],
      [-0.22, 0.06, 0.031, 0.022],
      [-0.042, 0.067, 0.034, 0.009],
      [0.082, 0.071, 0.033, 0],
      [0.119, 0.043, 0.021, -0.012],
    ],
    trim,
    0,
    0,
    0.187,
  );
  pack
    .box(0, -0.119, 0.012, 0.335, 0.461, 0.161, HARDWARE)
    .box(0, 0.064, 0.226, 0.085, 0.046, 0.027, edge)
    .box(0, -0.121, 0.223, 0.059, 0.195, 0.022, HARDWARE)
    .box(0, -0.102, 0.236, 0.033, 0.068, 0.012, LIGHT)
    .box(0, -0.165, 0.237, 0.033, 0.032, 0.013, LIGHT)
    .box(0, -0.286, 0.158, 0.173, 0.043, 0.029, accent, [0.2, 0, 0]);
  for (const side of SIDES) {
    pack
      .drum(side * 0.188, -0.084, 0.095, 0.065, 0.116, STEEL, X_AXIS)
      .drum(side * 0.196, 0.026, 0.098, 0.06, 0.111, accent, X_AXIS)
      .box(side * 0.18, 0.052, 0.12, 0.125, 0.151, 0.133, trim, [
        0.1,
        0,
        -side * 0.29,
      ])
      .box(side * 0.161, 0.071, 0.198, 0.103, 0.034, 0.015, marking, [
        0,
        0,
        -side * 0.27,
      ])
      .box(side * 0.128, -0.099, 0.193, 0.096, 0.194, 0.023, HARDWARE, [
        0,
        side * 0.23,
        0,
      ]);
    for (let vent = 0; vent < 4; vent++) {
      pack.box(
        side * 0.128,
        -0.035 - 0.039 * vent,
        0.209,
        0.072,
        0.017,
        0.013,
        vent === 3 ? accent : STEEL,
        [0, side * 0.23, -side * 0.12],
      );
    }
  }
  return pack;
}

function booster({ shell, trim, edge, accent, marking }, side) {
  const pod = armor(
    new Model(),
    [
      [-0.271, 0.084, 0.079, 0.017],
      [-0.212, 0.093, 0.083, 0.018],
      [-0.073, 0.111, 0.109, 0.025],
      [0.091, 0.104, 0.09, -0.006],
      [0.173, 0.098, 0.078, -0.022],
      [0.226, 0.065, 0.059, -0.027],
    ],
    shell,
  );
  armor(
    pod,
    [
      [-0.217, 0.019, 0.055, 0.016],
      [-0.124, 0.04, 0.087, 0.016],
      [0.092, 0.036, 0.105, 0.014],
      [0.213, 0.024, 0.063, -0.023],
    ],
    trim,
    side * 0.082,
    0,
    0.018,
    [0.075, 0, side * 0.14],
  );
  pod
    .box(side * 0.085, 0.102, 0.103, 0.067, 0.044, 0.026, marking, [
      -0.16,
      side * 0.21,
      side * 0.18,
    ])
    .box(side * 0.117, -0.001, 0.042, 0.026, 0.137, 0.09, marking, [
      0.095,
      0,
      side * 0.12,
    ])
    .box(0, -0.046, 0.137, 0.117, 0.133, 0.024, HARDWARE, [0.11, 0, 0])
    .box(0, 0.066, -0.107, 0.117, 0.127, 0.025, HARDWARE, [-0.09, 0, 0])
    .box(0, -0.174, 0.114, 0.115, 0.057, 0.023, edge, [0.07, 0, 0])
    .drum(0, -0.249, 0.018, 0.094, 0.067, accent, undefined, 8, 0.097)
    .drum(0, -0.296, 0.018, 0.086, 0.076, STEEL, undefined, 8, 0.091)
    .drum(0, -0.334, 0.018, 0.093, 0.026, HARDWARE)
    .drum(0, -0.347, 0.018, 0.079, 0.02, STEEL)
    .drum(0, -0.358, 0.018, 0.06, 0.009, VISOR);
  for (let vent = 0; vent < 3; vent++) {
    pod.box(
      0,
      -0.013 - vent * 0.033,
      0.153,
      0.078,
      0.012,
      0.013,
      vent ? STEEL : LIGHT,
    );
  }
  return pod;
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
  const positions = [];
  const colors = [];
  const sides = 6;
  const layers = [
    [
      [0, 0.068, 0x0eb8f2, 0.94],
      [0.16, 0.168, 0x3bddff, 0.57],
      [0.46, 0.121, 0x25bdf4, 0.63],
      [0.84, 0.076, 0x088ac5, 0.36],
      [1.28, 0.006, 0x227fd2, 0],
    ],
    [
      [0.008, 0.065, 0xf3ffff, 1],
      [0.11, 0.088, 0xe1ffff, 0.99],
      [0.39, 0.065, 0x8ff9ff, 0.94],
      [0.61, 0.038, 0x48e8ff, 0.65],
      [0.87, 0.006, 0x34ccff, 0],
    ],
    [
      [-0.028, 0.061, 0xbaffff, 0],
      [0.016, 0.148, 0x74eaff, 0.68],
      [0.045, 0.274, 0x57dcff, 0],
      [0.1, 0.06, 0xbaffff, 0],
    ],
  ];
  for (const layer of layers) {
    const rings = layer.map(([distance, radius, color, alpha]) => {
      const tint = new THREE.Color(color);
      return Array.from({ length: sides }, (_, side) => {
        const angle = (side * Math.PI * 2) / sides;
        return {
          position: [
            radius * Math.cos(angle),
            -distance,
            radius * Math.sin(angle),
          ],
          color: [tint.r, tint.g, tint.b, alpha],
        };
      });
    });
    for (let ring = 1; ring < rings.length; ring++) {
      const a = rings[ring - 1];
      const b = rings[ring];
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        for (const vertex of [
          a[side],
          b[side],
          b[next],
          a[side],
          b[next],
          a[next],
        ]) {
          positions.push(...vertex.position);
          colors.push(...vertex.color);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  return geometry;
}

export function makeSuit(team, paint = "team") {
  const group = new THREE.Group();
  group.name = "flight-suit";
  group.visible = false;
  const frame = new THREE.Group();
  frame.position.y = 0.87;
  group.add(frame);

  const teamPaint = team === "red" ? RED : BLUE;
  const finish = { team: teamPaint, ivory: IVORY, graphite: GRAPHITE };
  const palette = {
    ...(Object.hasOwn(finish, paint) ? finish[paint] : teamPaint),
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
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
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
  const muzzle = new THREE.Object3D();
  muzzle.name = "pulse-emitter";
  muzzle.position.set(0, -0.49, -0.135);
  limbs[1].gauntlet.pivot.add(muzzle);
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
  return {
    group,
    frame,
    body,
    head,
    limbs,
    boosters,
    pieces,
    rings,
    muzzle,
    jetPower: 0,
    jetTime: -Infinity,
  };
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
  if (jet.visible) {
    const radius = scale * (0.73 + 0.24 * amount + 0.035 * Math.sin(phase));
    jet.scale.set(
      radius,
      amount * (0.92 + 0.08 * Math.sin(phase + 0.5)),
      radius,
    );
  }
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
  const power = 0.35 + 1.04 * THREE.MathUtils.clamp(thrust, 0, 1);
  const dt = elapsed - suit.jetTime;
  suit.jetTime = elapsed;
  if (!airborne) suit.jetPower = 0;
  else if (dt < 0 || dt > 0.25) suit.jetPower = power;
  else suit.jetPower = THREE.MathUtils.damp(suit.jetPower, power, 18, dt);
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
    pulse(jet, suit.jetPower * 1.18, elapsed * 37 + side, 1.14);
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
    pulse(jet, suit.jetPower * 0.81, elapsed * 38 - side, 0.78);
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
