const size = 1000;
const cityGrid = 10;
const bases = {
  blue: { x: -374, z: 0 },
  red: { x: 374, z: 0 },
};

const points = [
  { id: "A", name: "通信中心", x: -238, z: -226, owner: "blue", radius: 27 },
  { id: "B", name: "客运总站", x: -238, z: 226, owner: "blue", radius: 29 },
  { id: "C", name: "市政广场", x: 0, z: 0, owner: null, radius: 33 },
  { id: "D", name: "市立医院", x: 238, z: 226, owner: "red", radius: 28 },
  { id: "E", name: "装甲车库", x: 238, z: -226, owner: "red", radius: 29 },
];

const avenueX = [-374, -238, -118, 0, 118, 238, 374];
const avenueZ = [-342, -226, -112, 0, 112, 226, 342];
const streetWidth = (coordinate) => (coordinate === 0 ? 26 : 18);
const roads = [
  ...avenueZ.map((z) => ({
    width: streetWidth(z),
    coordinates: [
      [-464, z],
      [464, z],
    ],
    crossings: avenueX,
    style: "asphalt",
  })),
  ...avenueX.map((x) => ({
    width: streetWidth(x),
    coordinates: [
      [x, -436],
      [x, 436],
    ],
    crossings: avenueZ,
    style: "asphalt",
  })),
];

const basin = { x: 178, z: 170, rx: 44, rz: 42 };
const rail = { x: -249, z: 305, w: 204, d: 7 };
const shade = (inner, outer, value) => {
  const t = Math.max(0, Math.min(1, (value - inner) / (outer - inner)));
  return 1 - t * t * (3 - 2 * t);
};

function gradeAt(x, z) {
  const civic = 8.6 * shade(56, 176, Math.abs(x)) * shade(56, 202, Math.abs(z));
  const ridge =
    8.4 * shade(42, 122, Math.abs(x + 278)) * shade(43, 120, Math.abs(z + 224));
  const drainage =
    7.2 *
    shade(
      0.25,
      1,
      Math.hypot((x - basin.x) / basin.rx, (z - basin.z) / basin.rz),
    );
  const southernBank =
    3.8 * (1 - shade(270, 390, z)) * shade(132, 316, Math.abs(x - 112));
  const edge = 1 - shade(404, 510, Math.max(Math.abs(x), Math.abs(z)));
  return (
    3 +
    civic +
    ridge -
    drainage +
    southernBank +
    edge *
      (2.1 + 1.3 * Math.sin((x + z) / 42) + 0.8 * Math.cos(z / 22 - x / 47))
  );
}

// Terrain collision and the visible tile mesh share the same triangle grid.
const half = size / 2;
const stride = size / cityGrid + 1;
const grades = new Float32Array(stride * stride);
for (let row = 0; row < stride; row++)
  for (let col = 0; col < stride; col++)
    grades[row * stride + col] = gradeAt(
      col * cityGrid - half,
      row * cityGrid - half,
    );

function terrainAt(x, z) {
  if (Math.abs(x) > half || Math.abs(z) > half) return gradeAt(x, z);
  const gx = (x + half) / cityGrid;
  const gz = (z + half) / cityGrid;
  const col = Math.min(stride - 2, Math.floor(gx));
  const row = Math.min(stride - 2, Math.floor(gz));
  const dx = gx - col;
  const dz = gz - row;
  const index = row * stride + col;
  const a = grades[index],
    b = grades[index + 1];
  const c = grades[index + stride],
    d = grades[index + stride + 1];
  if (dx + dz < 1) return a + (b - a) * dx + (c - a) * dz;
  return d + (c - d) * (1 - dx) + (b - d) * (1 - dz);
}

const obstacles = [];
const districts = [];
const upperLevels = {
  "city-tower": ["city-crown", 0.24, 0.72],
  "city-hall": ["city-clock", 0.41, 0.36],
  "city-relay": ["city-antenna", 0.47, 0.43],
};
function place(kind, x, z, w, d, h, palette = "neutral") {
  const baseY = terrainAt(x, z);
  let floorY = baseY;
  for (const dx of [-0.5, -0.25, 0, 0.25, 0.5])
    for (const dz of [-0.5, -0.25, 0, 0.25, 0.5])
      floorY = Math.min(floorY, terrainAt(x + dx * w, z + dz * d));
  const upper = upperLevels[kind];
  const body = upper ? h * (1 - upper[1]) : h;
  obstacles.push({
    kind,
    x,
    z,
    w,
    d,
    h: body,
    palette,
    baseY,
    floorY: floorY - 0.16,
  });
  if (upper) {
    const [type, fraction, width] = upper;
    obstacles.push({
      kind: type,
      x,
      z,
      w: w * width,
      d: d * width,
      h: h * fraction,
      palette,
      baseY: baseY + body,
      floorY: baseY + body,
    });
  }
}

for (const [team, { x }] of Object.entries(bases)) {
  const side = team === "blue" ? 1 : -1;
  districts.push({ kind: "base", x: x - side * 18, z: 0, w: 128, d: 96 });
  place("command", x - side * 38, -28, 28, 17, 8, team);
  place("hangar", x - side * 39, 28, 30, 19, 9, team);
  place("mast", x - side * 54, -38, 3, 3, 21, team);
  place("barracks", x + side * 30, 33, 25, 12, 5, team);
  place("concrete", x - side * 8, -26, 10, 1.8, 1.2);
  place("concrete", x - side * 8, 26, 10, 1.8, 1.2);
  place("city-checkpoint", x + side * 53, -19, 7, 4.4, 3.4, team);
}

const objectiveKinds = ["signal", "station", "plaza", "hospital", "depot"];
for (const [index, { x, z }] of points.entries())
  districts.push({ kind: objectiveKinds[index], x, z, w: 77, d: 75 });

place("city-relay", -277, -257, 26, 24, 44, "blue");
place("city-office", -275, -181, 29, 20, 17, "blue");
place("radar", -252, -192, 10, 10, 11, "blue");
place("mast", -298, -196, 3, 3, 29, "neutral");
place("city-station", -279, 191, 42, 29, 13, "neutral");
place("city-rail-shed", -283, 269, 32, 28, 9, "blue");
place("city-tram", -292, 305, 27, 4.6, 4.5, "rust");
place("city-tram", -256, 305, 25, 4.6, 4.2, "blue");
place("container", -210, 287, 9, 3, 3.2, "rust");
place("city-monument", -20, 16, 7, 7, 12, "neutral");
place("city-hall", -42, -43, 30, 24, 27, "neutral");
place("city-tower", 40, -43, 26, 25, 47, "blue");
place("city-gallery", -45, 42, 27, 21, 12, "rust");
place("city-tower", 43, 45, 27, 27, 36, "neutral");
place("city-hospital", 283, 185, 43, 32, 22, "neutral");
place("city-clinic", 278, 268, 28, 25, 11, "blue");
place("city-ambulance", 265, 217, 6.9, 2.7, 2.7, "neutral");
place("city-warehouse", 280, -263, 40, 24, 13, "red");
place("city-warehouse", 279, -186, 31, 22, 11, "red");
place("tankfarm", 209, -263, 10, 10, 7.7, "neutral");
place("container", 205, -196, 10, 3.5, 3.4, "rust");
place("concrete", 212, -255, 8, 1.8, 1.18);

const zoning = [
  [
    "industrial",
    "residential",
    "residential",
    "residential",
    "market",
    "transit",
  ],
  ["residential", "park", "market", "market", "residential", "transit"],
  ["commercial", "commercial", "civic", "civic", "residential", "park"],
  ["industrial", "commercial", "civic", "civic", "health", "residential"],
  ["industrial", "industrial", "commercial", "residential", "basin", "health"],
  [
    "industrial",
    "industrial",
    "residential",
    "market",
    "health",
    "residential",
  ],
];

const lots = {
  residential: [
    ["city-rowhouse", -25, -22, 31, 18, 10, "rust"],
    ["city-apartment", 23, 14, 29, 25, 17, "neutral"],
    ["city-rowhouse", 20, -28, 24, 14, 8, "cream"],
  ],
  market: [
    ["city-market", -25, 20, 34, 19, 9, "rust"],
    ["city-market", 22, -22, 31, 20, 8, "cream"],
    ["city-kiosk", 25, 19, 8, 5.3, 3.3, "neutral"],
  ],
  commercial: [
    ["city-tower", -24, -19, 27, 26, 33, "blue"],
    ["city-office", 24, 18, 30, 27, 21, "neutral"],
  ],
  civic: [
    ["city-gallery", -25, 19, 33, 26, 13, "cream"],
    ["city-office", 24, -18, 27, 22, 21, "neutral"],
  ],
  industrial: [
    ["city-warehouse", -23, 14, 36, 36, 12, "rust"],
    ["city-warehouse", 29, -17, 28, 25, 9, "neutral"],
    ["tankfarm", 23, 25, 10, 10, 8, "neutral"],
  ],
  transit: [
    ["city-rail-shed", -18, -14, 31, 22, 9, "blue"],
    ["city-kiosk", 25, 5, 10, 5.6, 4, "cream"],
  ],
  health: [
    ["city-clinic", -23, 18, 34, 24, 12, "cream"],
    ["city-office", 24, -17, 25, 22, 17, "blue"],
  ],
  park: [],
  basin: [],
};

const blocks = [];
for (const [column, wards] of zoning.entries()) {
  for (const [row, kind] of wards.entries()) {
    const west = avenueX[column],
      east = avenueX[column + 1];
    const north = avenueZ[row],
      south = avenueZ[row + 1];
    const left = west + streetWidth(west) / 2 + 0.3;
    const right = east - streetWidth(east) / 2 - 0.3;
    const top = north + streetWidth(north) / 2 + 0.3;
    const bottom = south - streetWidth(south) / 2 - 0.3;
    const x = (left + right) / 2,
      z = (top + bottom) / 2;
    blocks.push({ kind, x, z, w: right - left, d: bottom - top });
    const turn = (column + row) % 2 ? -1 : 1;
    const variation = (column * 5 + row * 3) % 7;
    for (const [type, cx, cz, w, d, h, palette] of lots[kind]) {
      const bx = x + cx * turn,
        bz = z + cz;
      const overlaps = [...districts, ...obstacles, rail].some(
        (feature) =>
          Math.abs(bx - feature.x) < (w + feature.w) / 2 + 6 &&
          Math.abs(bz - feature.z) < (d + feature.d) / 2 + 6,
      );
      if (!overlaps)
        place(
          type,
          bx,
          bz,
          w,
          d,
          h +
            (type === "city-tower"
              ? 2 * variation
              : type === "city-apartment"
                ? variation
                : 0),
          palette,
        );
    }
  }
}

for (const x of [-445, 445])
  for (const z of [-342, 342]) {
    place("factory", x, z * 0.83, 35, 40, 12, "rust");
    place("hangar", x, z * 1.12, 37, 26, 11, "neutral");
  }

const cover = [
  [-87, -35, 9, 2],
  [86, 31, 9, 2],
  [-35, -79, 2, 9],
  [33, 87, 2, 9],
  [139, 135, 8, 2],
  [211, 204, 8, 2],
  [-324, 228, 2, 7],
  [-211, 245, 8, 2],
  [208, -245, 8, 2],
  [-265, -220, 2, 7],
];
for (const [x, z, w, d] of cover) {
  if (
    !obstacles.some(
      (obstacle) =>
        Math.abs(obstacle.x - x) < (obstacle.w + w) / 2 + 1 &&
        Math.abs(obstacle.z - z) < (obstacle.d + d) / 2 + 1,
    )
  )
    place("concrete", x, z, w, d, 1.2);
}

export const CITY = {
  id: "city",
  name: "城市战场",
  size,
  bases,
  points,
  obstacles,
  roads,
  bridges: [],
  water: null,
  blocks,
  districts,
  basin,
  rail,
  cityGrid,
  siege: {
    crystals: { blue: { x: -383, z: 0 }, red: { x: 383, z: 0 } },
    routes: {
      1: ["center"],
      2: ["north", "south"],
      3: ["north", "center", "south"],
      4: ["north", "center", "flank", "south"],
    },
    paths: {
      north: [
        [-374, -27],
        [-374, -112],
        [-238, -112],
        [-118, -112],
        [0, -112],
        [118, -112],
        [238, -112],
        [374, -112],
        [374, -27],
      ],
      center: [
        [-360, 0],
        [-238, 0],
        [-118, 0],
        [0, 0],
        [118, 0],
        [238, 0],
        [360, 0],
      ],
      flank: [
        [-374, 28],
        [-374, 112],
        [-238, 112],
        [-118, 112],
        [0, 112],
        [118, 112],
        [238, 112],
        [374, 112],
        [374, 28],
      ],
      south: [
        [-359, 29],
        [-355, 116],
        [-374, 226],
        [-238, 226],
        [-118, 226],
        [0, 226],
        [118, 226],
        [238, 226],
        [374, 226],
        [355, 116],
        [359, 29],
      ],
    },
    towerHp: 480,
    towerRange: 51,
    towerDamage: 16,
    towerInterval: 0.85,
    crystalHp: 1050,
  },
  terrainAt,
  heightAt: terrainAt,
};
