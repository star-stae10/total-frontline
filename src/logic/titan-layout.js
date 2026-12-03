import { distanceSquared } from "./config.js";
import { heightAt, passable } from "./spatial.js";

const placements = {
  city: {
    boss: [125, 0],
    command: [-263, 0],
    factory: [-238, 103],
    power: [-238, -103],
    reinforcement: [-350, 0],
    turrets: [
      [-118, -9],
      [-118, 9],
      [-237, 41],
      [-237, -48],
      [-360, 0],
      [-238, 171],
    ],
    scenery: [
      [-86, -4],
      [-161, 6],
      [-237, -75],
      [-237, 72],
      [-315, -6],
    ],
  },
  frontier: {
    boss: [124, -12],
    command: [-269, 1],
    factory: [-246, 97],
    power: [-239, -105],
    reinforcement: [-353, 20],
    turrets: [
      [-89, -16],
      [-161, -42],
      [-169, 47],
      [-266, 76],
      [-263, -68],
      [-334, -13],
    ],
    scenery: [
      [-58, -7],
      [-114, -17],
      [-173, 15],
      [-230, -31],
      [-294, 13],
    ],
  },
};
const siteTypes = {
  command: { name: "军团指挥中心", radius: 6.8, height: 10, hp: 1920 },
  factory: { name: "装甲工厂", radius: 7.7, height: 8, hp: 1640 },
  power: { name: "能源中心", radius: 5.4, height: 11.5, hp: 1460 },
  reinforcement: { name: "增援中心", radius: 5.8, height: 7.5, hp: 1610 },
  turret: { name: "重型防御塔", radius: 3.1, height: 8.2, hp: 540 },
  barrier: { name: "战场路障", radius: 1.9, height: 2.5, hp: 215 },
};
const siteOrder = ["command", "factory", "power", "reinforcement"];

export function clearPosition([x, z], radius, already = []) {
  for (let i = 0; i < 120; i++) {
    const ring = Math.sqrt(i) * 3.3;
    const angle = i * 2.3999632297;
    const p = { x: x + Math.cos(angle) * ring, z: z + Math.sin(angle) * ring };
    if (
      !passable(p.x, p.z, radius) ||
      already.some(
        (site) => distanceSquared(site, p) < (site.radius + radius + 1.2) ** 2,
      )
    )
      continue;
    return { ...p, y: heightAt(p.x, p.z) };
  }
  return null;
}

export function titanLayout(map, options, radius) {
  const profile = placements[map.id] ?? placements.frontier;
  const structures = [];
  const positions = {};
  const add = (siteType, marker, index = 0, core = false) => {
    const { name, radius, height, hp } = siteTypes[siteType];
    const position = clearPosition(marker, radius, structures);
    if (!position) return;
    const site = {
      ...position,
      id: index
        ? `titan-site-${siteType}-${index + 1}`
        : `titan-site-${siteType}`,
      name,
      kind: "titan-site",
      siteType,
      core,
      team: "blue",
      radius,
      height,
      hp,
      maxHp: hp,
      fireAt: index * 0.27,
    };
    structures.push(site);
    return site;
  };
  // Missing optional cores leave their associated services at reduced capacity.
  for (const [index, siteType] of siteOrder.entries()) {
    const marker = profile[siteType];
    const site = index < options.cores ? add(siteType, marker, 0, true) : null;
    const anchor = site ? [site.x - site.radius - 10, site.z] : marker;
    positions[siteType] =
      clearPosition(anchor, 0.8, structures) ?? map.bases.blue;
  }
  for (let i = 0; i < options.turrets; i++)
    add("turret", profile.turrets[i], i);
  if (options.destruction)
    for (const [index, point] of profile.scenery.entries())
      add("barrier", point, index);
  return {
    boss: clearPosition(profile.boss, radius, structures) ?? {
      ...map.bases.red,
      y: heightAt(map.bases.red.x, map.bases.red.z),
    },
    structures,
    positions,
  };
}
