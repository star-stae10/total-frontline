import { CITY } from "./map-city.js";

const SIZE = 1000;
const WATER = 0.45;
const BRIDGE_HEIGHT = 2.9;

const bases = {
  blue: { x: -376, z: 2 },
  red: { x: 376, z: -4 },
};

const points = [
  { id: "A", name: "雷达站", x: -244, z: -214, owner: "blue", radius: 24 },
  { id: "B", name: "废弃工厂", x: -173, z: 146, owner: "blue", radius: 25 },
  { id: "C", name: "中央大桥", x: 0, z: -12, owner: null, radius: 24 },
  { id: "D", name: "军事机场", x: 230, z: 158, owner: "red", radius: 31 },
  { id: "E", name: "装甲仓库", x: 177, z: -211, owner: "red", radius: 26 },
];

function frontierRiverXAt(z) {
  return 18 * Math.sin((z + 12) / 102) + 6 * Math.sin((z + 12) / 37);
}

const frontierBridges = [
  {
    id: "north",
    x: frontierRiverXAt(-236),
    z: -236,
    w: 91,
    d: 13,
    y: BRIDGE_HEIGHT,
    minor: true,
  },
  { id: "central", x: 0, z: -12, w: 94, d: 17, y: BRIDGE_HEIGHT, minor: false },
  {
    id: "south",
    x: frontierRiverXAt(233),
    z: 233,
    w: 91,
    d: 13,
    y: BRIDGE_HEIGHT,
    minor: true,
  },
];

/** @param {number[][]} coordinates */
const road = (width, coordinates, style = "gravel") => ({
  width,
  coordinates,
  style,
});

const frontierRoads = [
  road(
    11,
    [
      [-470, 3],
      [-376, 2],
      [-285, 1],
      [-211, -7],
      [-127, -16],
      [-49, -12],
      [0, -12],
      [49, -12],
      [139, -11],
      [245, -12],
      [376, -4],
      [480, -5],
    ],
    "asphalt",
  ),
  road(8, [
    [-376, 2],
    [-325, -88],
    [-287, -161],
    [-244, -214],
    [-153, -249],
    [-86, -239],
    [frontierBridges[0].x - 45, -236],
    [frontierBridges[0].x + 45, -236],
    [108, -233],
    [177, -211],
    [286, -141],
    [376, -4],
  ]),
  road(8, [
    [-376, 2],
    [-309, 87],
    [-251, 131],
    [-173, 146],
    [-132, 186],
    [-81, 223],
    [frontierBridges[2].x - 45, 233],
    [frontierBridges[2].x + 45, 233],
    [124, 207],
    [230, 158],
    [300, 128],
    [376, -4],
  ]),
  road(7, [
    [-244, -214],
    [-197, -109],
    [-211, -7],
    [-196, 74],
    [-173, 146],
    [-183, 248],
    [-241, 319],
  ]),
  road(7, [
    [177, -211],
    [164, -119],
    [139, -11],
    [176, 77],
    [218, 117],
    [230, 158],
  ]),
  road(
    26,
    [
      [106, 169],
      [228, 158],
      [352, 147],
    ],
    "runway",
  ),
  road(
    8,
    [
      [231, 162],
      [241, 204],
      [291, 226],
      [356, 218],
    ],
    "asphalt",
  ),
  road(6, [
    [-211, -7],
    [-154, -76],
    [-112, -132],
    [-89, -188],
    [-86, -239],
  ]),
  road(6, [
    [139, -11],
    [104, 57],
    [86, 111],
    [106, 169],
    [124, 207],
  ]),
];

const obstacle = (kind, x, z, w, d, h, palette) => ({
  kind,
  x,
  z,
  w,
  d,
  h,
  palette,
});
const site = (x, z, layout, palette) =>
  layout.map(([kind, dx, dz, w, d, h, tint]) =>
    obstacle(kind, x + dx, z + dz, w, d, h, tint ?? palette),
  );

const obstacles = [
  ...site(
    -376,
    2,
    [
      ["command", -26, -22, 24, 16, 7],
      ["hangar", -22, 27, 30, 19, 8],
      ["barracks", 22, -31, 25, 11, 5],
      ["barracks", 23, 29, 20, 10, 5],
      ["mast", -51, -25, 4, 4, 17],
      ["sandbag", 46, 17, 12, 1.8, 1.3],
      ["sandbag", 45, -17, 11, 1.8, 1.3],
      ["crate", 8, 23, 4, 3, 2.1],
    ],
    "blue",
  ),
  ...site(
    376,
    -4,
    [
      ["command", 27, 23, 26, 15, 7],
      ["hangar", 23, -28, 30, 19, 8],
      ["barracks", -22, 29, 25, 11, 5],
      ["barracks", -24, -31, 22, 10, 5],
      ["mast", 52, 24, 4, 4, 17],
      ["sandbag", -46, -17, 12, 1.8, 1.3],
      ["sandbag", -45, 19, 11, 1.8, 1.3],
      ["crate", -8, -23, 4, 3, 2.1],
    ],
    "red",
  ),
  ...site(
    -244,
    -214,
    [
      ["radar", -26, -23, 12, 10, 12],
      ["command", 21, 17, 21, 12, 6],
      ["barracks", -27, 16, 10, 12, 4],
      ["mast", 32, -17, 3, 3, 21],
      ["sandbag", -17, 4, 8, 1.8, 1.3],
      ["sandbag", 5, 27, 8, 1.8, 1.3],
      ["concrete", 16, -14, 1.5, 8, 1.1],
    ],
    "blue",
  ),
  ...site(
    -173,
    146,
    [
      ["factory", -31, 10, 29, 21, 11],
      ["factory", 24, 24, 25, 16, 8.5],
      ["stack", -49, 13, 5, 5, 22],
      ["stack", -45, 26, 4, 4, 17],
      ["container", 25, -18, 10, 3, 3.1, "rust"],
      ["container", 33, -13, 3, 10, 3.1, "blue"],
      ["crate", -12, -10, 4, 3, 2],
      ["tankfarm", -34, -22, 9, 9, 7],
      ["concrete", 0, 23, 9, 1.2, 1.3],
      ["concrete", 13, 2, 1.2, 8, 1.3],
    ],
    "rust",
  ),
  ...site(
    0,
    -12,
    [
      ["concrete", -59, -12, 11, 1.5, 1.1, "neutral"],
      ["concrete", 59, 13, 11, 1.5, 1.1, "neutral"],
      ["sandbag", -76, 13, 1.8, 11, 1.35, "neutral"],
      ["sandbag", 78, -12, 1.8, 11, 1.35, "neutral"],
      ["bunker", 68, 20, 10, 7, 3.2, "neutral"],
      ["bunker", -66, -24, 9, 7, 3.2, "neutral"],
    ],
    "neutral",
  ),
  ...site(
    230,
    158,
    [
      ["tower", 24, 36, 7, 7, 15],
      ["hangar", 52, 29, 27, 20, 9],
      ["hangar", -15, 62, 27, 20, 9],
      ["hangar", 23, 66, 27, 20, 9],
      ["barracks", 66, 57, 21, 8, 3.8],
      ["container", 47, 50, 9, 3, 3.2, "blue"],
      ["container", -45, 44, 11, 3, 3.2, "rust"],
      ["crate", -12, -17, 4, 3, 1.8],
      ["sandbag", 18, -19, 8, 1.8, 1.2],
    ],
    "red",
  ),
  ...site(
    177,
    -211,
    [
      ["hangar", 26, -19, 24, 17, 8],
      ["hangar", 61, -19, 24, 17, 8],
      ["barracks", -32, 19, 21, 12, 5],
      ["tankfarm", -19, -25, 9, 9, 6.5],
      ["tankfarm", -32, -25, 9, 9, 6.5],
      ["container", 20, 28, 9, 3, 3.2, "neutral"],
      ["sandbag", 7, 23, 1.6, 7, 1.2],
      ["crate", 33, 22, 3, 2, 2.1],
    ],
    "red",
  ),
  ...site(
    -108,
    55,
    [
      ["bunker", -13, -6, 7, 9, 3.3],
      ["sandbag", 0, 0, 9, 1.8, 1.2],
      ["sandbag", 4, 6, 1.8, 9, 1.2],
    ],
    "neutral",
  ),
  ...site(
    104,
    -78,
    [
      ["bunker", -10, 5, 8, 6, 3.4],
      ["sandbag", 3, 0, 1.8, 8, 1.2],
      ["sandbag", 12, -4, 13, 1.8, 1.2],
    ],
    "neutral",
  ),
  ...site(
    -284,
    -98,
    [
      ["bunker", -8, 0, 7, 8, 3.4],
      ["sandbag", 0, -8, 8, 1.8, 1.2],
    ],
    "blue",
  ),
  ...site(
    275,
    72,
    [
      ["bunker", 5, 0, 8, 7, 3.4],
      ["sandbag", -4, 8, 8, 1.8, 1.2],
    ],
    "red",
  ),
];

for (const bridge of frontierBridges) {
  for (const sign of [-1, 1]) {
    obstacles.push(
      obstacle(
        "rail",
        bridge.x,
        bridge.z + sign * (bridge.d * 0.5 - 0.36),
        bridge.w - 4,
        0.65,
        1.13,
        "neutral",
      ),
    );
  }
}

const groundPads = [
  [-376, 2, 45, 8.0],
  [376, -4, 45, 7.5],
  [-244, -214, 42, 14],
  [-173, 146, 44, 4.0],
  [234, 183, 85, 4.8],
  [177, -211, 58, 5.8],
];

function ease(from, to, value) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function frontierTerrainAt(x, z) {
  const riverDistance = Math.abs(x - frontierRiverXAt(z));
  const westWall =
    28 * Math.exp(-(((x + 483) / 103) ** 2 + ((z + 200) / 270) ** 2));
  const eastWall =
    31 * Math.exp(-(((x - 482) / 112) ** 2 + ((z - 154) / 258) ** 2));
  const northHill =
    19 * Math.exp(-(((x + 224) / 121) ** 2 + ((z + 352) / 97) ** 2));
  const southHill =
    15 * Math.exp(-(((x + 294) / 142) ** 2 + ((z - 349) / 133) ** 2));
  const eastHill =
    13 * Math.exp(-(((x - 238) / 118) ** 2 + ((z + 313) / 107) ** 2));
  let land =
    4.4 +
    1.6 * Math.sin(x / 39 + Math.sin(z / 65)) +
    1.05 * Math.sin(z / 37 - x / 73) +
    0.57 * Math.cos(z / 15 + x / 19) +
    westWall +
    eastWall +
    northHill +
    southHill +
    eastHill;

  for (const [padX, padZ, radius, elevation] of groundPads) {
    const distance = Math.hypot(x - padX, z - padZ);
    const blend = 1 - ease(radius, radius + 25, distance);
    land += (elevation - land) * blend;
  }

  const rapid = -3.0 + Math.cos(z / 31 + x / 12) * 0.24;
  const bankBlend = ease(13, 34, riverDistance);
  land = rapid + (land - rapid) * bankBlend;

  for (const { x: bx, z: bz, w, d, y } of frontierBridges) {
    const across = Math.abs(x - bx);
    const along = Math.abs(z - bz);
    const abutment =
      ease(w / 2 - 14, w / 2 - 1, across) *
      (1 - ease(w / 2 + 3, w / 2 + 23, across)) *
      (1 - ease(d / 2, d / 2 + 8, along));
    land += (y - 0.13 - land) * abutment;
  }
  return land;
}

function frontierHeightAt(x, z) {
  for (const { x: bx, z: bz, w, d, y } of frontierBridges) {
    if (Math.abs(x - bx) <= w / 2 && Math.abs(z - bz) <= d / 2) return y;
  }
  return frontierTerrainAt(x, z);
}

const frontier = {
  id: "frontier",
  name: "边境战场",
  size: SIZE,
  bases,
  points,
  obstacles,
  water: WATER,
  riverXAt: frontierRiverXAt,
  roads: frontierRoads,
  bridges: frontierBridges,
  siege: {
    crystals: { blue: { x: -382, z: 2 }, red: { x: 382, z: -4 } },
    routes: {
      1: ["center"],
      2: ["north", "south"],
      3: ["north", "center", "south"],
      4: ["north", "center", "flank", "south"],
    },
    paths: {
      north: frontierRoads[1].coordinates,
      center: frontierRoads[0].coordinates.slice(1, -1),
      flank: [
        [-369, 15],
        [-266, 56],
        [-173, 54],
        [-83, 29],
        [-47, -8],
        [47, -8],
        [96, 29],
        [171, 54],
        [269, 60],
        [366, 15],
      ],
      south: frontierRoads[2].coordinates,
    },
    towerHp: 480,
    towerRange: 51,
    towerDamage: 16,
    towerInterval: 0.85,
    crystalHp: 1050,
  },
  terrainAt: frontierTerrainAt,
  heightAt: frontierHeightAt,
};

export const MAPS = { frontier, city: CITY };

export function getMap(id) {
  return id === "city" ? CITY : frontier;
}

/** @type {ReturnType<typeof getMap>} */
export let MAP = frontier;
export let ROADS = frontierRoads;
export let BRIDGES = frontierBridges;

export function selectMap(id) {
  MAP = getMap(id);
  ROADS = MAP.roads;
  BRIDGES = MAP.bridges;
  return MAP;
}

export function terrainAt(x, z) {
  return MAP.terrainAt(x, z);
}

export function heightAt(x, z) {
  return MAP.heightAt(x, z);
}

export function riverXAt(z) {
  return frontierRiverXAt(z);
}

export function riverDepthAt(x, z) {
  return MAP.water === null ? 0 : Math.max(0, MAP.water - heightAt(x, z));
}
