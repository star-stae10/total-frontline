const size = 1000;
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

const obstacles = [];
const districts = [];
const place = (kind, x, z, w, d, h, palette = "neutral") =>
  obstacles.push({ kind, x, z, w, d, h, palette });

for (const [team, { x }] of Object.entries(bases)) {
  const side = team === "blue" ? 1 : -1;
  districts.push({ kind: "base", x: x - side * 18, z: 0, w: 128, d: 96 });
  place("command", x - side * 38, -28, 28, 17, 8, team);
  place("hangar", x - side * 39, 28, 30, 19, 9, team);
  place("mast", x - side * 54, -38, 3, 3, 21, team);
  place("barracks", x + side * 30, 33, 25, 12, 5, team);
  place("concrete", x - side * 8, -26, 10, 1.8, 1.2);
  place("concrete", x - side * 8, 26, 10, 1.8, 1.2);
}

for (const { id, x, z } of points)
  districts.push({ kind: id === "C" ? "plaza" : "site", x, z, w: 77, d: 75 });

place("city-office", -276, -259, 34, 27, 25, "blue");
place("radar", -269, -191, 13, 12, 13, "blue");
place("mast", -285, -200, 4, 4, 32, "blue");
place("city-station", -281, 193, 39, 27, 12, "neutral");
place("city-station", -274, 268, 25, 29, 8, "blue");
place("container", -212, 258, 9, 3, 3.2, "rust");
place("city-monument", -20, 16, 6, 6, 8, "neutral");
place("city-hall", -42, -39, 27, 24, 22, "neutral");
place("city-office", 39, -37, 24, 23, 31, "blue");
place("city-office", -43, 41, 24, 24, 24, "rust");
place("city-office", 40, 42, 24, 27, 35, "neutral");
place("city-hospital", 281, 186, 39, 31, 19, "neutral");
place("city-office", 275, 269, 28, 30, 17, "blue");
place("hangar", 281, -261, 39, 25, 11, "red");
place("hangar", 277, -190, 29, 21, 10, "red");
place("container", 205, -196, 10, 3.5, 3.4, "rust");
place("concrete", 212, -255, 8, 1.8, 1.18);

const parks = new Set(["1/1", "4/4", "1/5", "4/0"]);
const blocks = [];
for (let column = 0; column < avenueX.length - 1; column++) {
  for (let row = 0; row < avenueZ.length - 1; row++) {
    const west = avenueX[column],
      east = avenueX[column + 1];
    const north = avenueZ[row],
      south = avenueZ[row + 1];
    const left = west + streetWidth(west) / 2 + 0.3;
    const right = east - streetWidth(east) / 2 - 0.3;
    const top = north + streetWidth(north) / 2 + 0.3;
    const bottom = south - streetWidth(south) / 2 - 0.3;
    const x = (left + right) / 2;
    const z = (top + bottom) / 2;
    const park = parks.has(`${column}/${row}`);
    const block = {
      kind: park ? "park" : "block",
      x,
      z,
      w: right - left,
      d: bottom - top,
    };
    blocks.push(block);
    if (park) continue;

    const tall = column >= 1 && column <= 4 && row >= 1 && row <= 4;
    const pattern = column * 11 + row * 7;
    const palette = ["neutral", "rust", "blue", "neutral"][pattern % 4];
    const candidates = [
      {
        x: x - 25,
        z: z + (row % 2 ? -18 : 17),
        w: 25 + (pattern % 4) * 3,
        d: 28 + (pattern % 3) * 5,
        h: tall ? 22 + (pattern % 5) * 5 : 12 + (pattern % 4) * 3,
      },
      {
        x: x + 25,
        z: z + (row % 2 ? 21 : -22),
        w: 23 + ((pattern + 1) % 4) * 4,
        d: 25 + ((pattern + 1) % 3) * 4,
        h: tall ? 17 + (pattern % 6) * 4 : 10 + (pattern % 5) * 2,
      },
    ];
    for (const [index, candidate] of candidates.entries()) {
      const overlaps =
        districts.some(
          (district) =>
            Math.abs(candidate.x - district.x) <
              (candidate.w + district.w) / 2 + 6 &&
            Math.abs(candidate.z - district.z) <
              (candidate.d + district.d) / 2 + 6,
        ) ||
        obstacles.some(
          (building) =>
            Math.abs(candidate.x - building.x) <
              (candidate.w + building.w) / 2 + 7 &&
            Math.abs(candidate.z - building.z) <
              (candidate.d + building.d) / 2 + 7,
        );
      if (overlaps) continue;
      const { x: bx, z: bz, w, d, h } = candidate;
      const kind =
        !tall && pattern % 4 === index ? "city-market" : "city-office";
      place(kind, bx, bz, w, d, h, palette);
    }
  }
}

const roadBounds = [
  [-445, -342],
  [445, -342],
  [-445, 342],
  [445, 342],
];
for (const [x, z] of roadBounds) {
  place("factory", x, z * 0.83, 35, 40, 12, "rust");
  place("hangar", x, z * 1.12, 37, 26, 11, "neutral");
}

function terrainAt(x, z) {
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const blend = Math.max(0, (edge - 404) / 96);
  return (
    1.6 +
    blend *
      blend *
      (2.2 + 1.34 * Math.sin((x + z) / 32) + 0.7 * Math.cos(z / 19 - x / 41))
  );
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
  terrainAt,
  heightAt: terrainAt,
};
