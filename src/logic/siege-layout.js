import { clamp, TEAMS } from "./config.js";
import { heightAt, passable } from "./spatial.js";

export const SIEGE_DEFAULTS = Object.freeze({
  lanes: 3,
  towers: 3,
  towerHealth: 1,
  towerDamage: 1,
  crystalHealth: 1,
  waveInterval: 20,
  waveSize: 5,
  maxAlive: 25,
  eliteEvery: 5,
  superSoldiers: true,
  vehicles: true,
  suit: true,
  growth: true,
  shield: true,
  timeLimit: 0,
});

const globalInfantryLimit = 240;
const number = (value, fallback, min, max) =>
  typeof value === "number" && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
const integer = (value, fallback, min, max) =>
  Math.round(number(value, fallback, min, max));

export function siegeOptions(input = {}) {
  const source = input ?? {};
  const defaults = SIEGE_DEFAULTS;
  const lanes = integer(source.lanes, defaults.lanes, 1, 4);
  return {
    lanes,
    towers: integer(source.towers, defaults.towers, 1, 5),
    towerHealth: number(source.towerHealth, defaults.towerHealth, 0.25, 4),
    towerDamage: number(source.towerDamage, defaults.towerDamage, 0.25, 4),
    crystalHealth: number(
      source.crystalHealth,
      defaults.crystalHealth,
      0.25,
      4,
    ),
    waveInterval: number(source.waveInterval, defaults.waveInterval, 3, 90),
    waveSize: integer(source.waveSize, defaults.waveSize, 1, 12),
    maxAlive: integer(
      source.maxAlive,
      defaults.maxAlive,
      1,
      Math.floor(globalInfantryLimit / (lanes * TEAMS.length)),
    ),
    eliteEvery: integer(source.eliteEvery, defaults.eliteEvery, 0, 20),
    superSoldiers: source.superSoldiers !== false,
    vehicles: source.vehicles !== false,
    suit: source.suit !== false,
    growth: source.growth !== false,
    shield: source.shield !== false,
    timeLimit: number(source.timeLimit, defaults.timeLimit, 0, 86400),
  };
}

const names = {
  north: "上路",
  center: "中路",
  south: "下路",
  flank: "侧翼",
};

const tiers = {
  1: ["外塔"],
  2: ["外塔", "高地塔"],
  3: ["外塔", "中塔", "高地塔"],
  4: ["外塔", "中塔", "内塔", "高地塔"],
  5: ["外塔", "前哨塔", "中塔", "内塔", "高地塔"],
};

// The map provides the road centerline; place each tower on a clear shoulder.
function towerOffset(from, toward, fraction) {
  const dx = toward.x - from.x;
  const dz = toward.z - from.z;
  const length = Math.hypot(dx, dz);
  return {
    dx,
    dz,
    length,
    x: from.x + dx * fraction,
    z: from.z + dz * fraction,
  };
}

function alongPath(nodes, fraction) {
  const lengths = [];
  let total = 0;
  for (let i = 1; i < nodes.length; i++) {
    total += Math.hypot(
      nodes[i].x - nodes[i - 1].x,
      nodes[i].z - nodes[i - 1].z,
    );
    lengths.push(total);
  }
  const distance = fraction * total;
  const next = lengths.findIndex((length) => length >= distance);
  const previous = next === 0 ? 0 : lengths[next - 1];
  return towerOffset(
    nodes[next],
    nodes[next + 1],
    (distance - previous) / (lengths[next] - previous),
  );
}

function shoulder(path, preferred, radius) {
  for (const drift of [0, 8, -8, 16, -16, 24, -24, 32, -32]) {
    for (const side of [preferred, -preferred]) {
      for (const offset of [radius + 4, radius + 8, radius + 13]) {
        const x =
          path.x + (path.dx * drift - path.dz * offset * side) / path.length;
        const z =
          path.z + (path.dz * drift + path.dx * offset * side) / path.length;
        if (passable(x, z, radius + 1)) return { x, z };
      }
    }
  }
  return { x: path.x, z: path.z };
}

function makeStructure(
  kind,
  team,
  name,
  center,
  radius,
  height,
  maxHp,
  detail,
) {
  return {
    id: detail.id,
    kind,
    name,
    team,
    x: center.x,
    y: heightAt(center.x, center.z),
    z: center.z,
    radius,
    height,
    hp: maxHp,
    maxHp,
    shielded: false,
    ...detail,
  };
}

export function createSiegeLayout(map, options) {
  const settings = map.siege;
  const structures = [];
  const crystals = Object.fromEntries(
    TEAMS.map((team) => {
      const center = settings.crystals[team];
      const crystal = makeStructure(
        "crystal",
        team,
        "基地水晶",
        center,
        5.2,
        10.6,
        settings.crystalHp * options.crystalHealth,
        {
          id: `crystal-${team}`,
          laneId: null,
          shielded: options.shield,
          nextAlertAt: 0,
        },
      );
      structures.push(crystal);
      return [team, crystal];
    }),
  );
  const lanes = settings.routes[options.lanes].map((id) => {
    const nodes = settings.paths[id].map(([x, z]) => ({ x, z }));
    const towers = {};
    for (const team of TEAMS) {
      const direction = team === "blue" ? 1 : -1;
      towers[team] = tiers[options.towers].map((tier, index) => {
        const fraction =
          0.5 -
          (0.09 + index * (options.towers > 3 ? 0.068 : 0.105)) * direction;
        const path = alongPath(nodes, fraction);
        const center = shoulder(path, team === "blue" ? 1 : -1, 3.3);
        const tower = makeStructure(
          "tower",
          team,
          `${names[id]} · ${tier}`,
          center,
          3.3,
          7.5,
          settings.towerHp * options.towerHealth * (1 + index * 0.12),
          {
            id: `tower-${id}-${team}-${index + 1}`,
            laneId: id,
            tier: index,
            range: settings.towerRange,
            damage: settings.towerDamage * options.towerDamage,
            interval: settings.towerInterval,
            fireAt: 0,
          },
        );
        structures.push(tower);
        return tower;
      });
    }
    return {
      id,
      name: names[id],
      nodes,
      towers,
      state: {
        blue: {
          alive: 0,
          towers: options.towers,
          progress: 0,
          elite: 0,
          super: false,
        },
        red: {
          alive: 0,
          towers: options.towers,
          progress: 0,
          elite: 0,
          super: false,
        },
      },
      spawn: { blue: nodes[0], red: nodes.at(-1) },
    };
  });
  return { lanes, structures, crystals };
}
