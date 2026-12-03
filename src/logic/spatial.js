import { MAP, heightAt, riverDepthAt } from "../map.js";
import { clamp, distanceSquared, TANK } from "./config.js";

export { MAP, heightAt };
const maxCoord = MAP.size / 2;
const sectorSize = 24;
const noObstacles = [];
const gridKey = (x, z) => (x + 100) * 2048 + z + 100;
const sector = (value) => Math.floor(value / sectorSize);
const cache = new WeakMap();
let lastMap;
let lastData;

function spatialData() {
  if (lastMap === MAP) return lastData;
  lastMap = MAP;
  lastData = cache.get(MAP);
  if (lastData) return lastData;
  const obstacleGrid = new Map();
  for (const obstacle of MAP.obstacles) {
    for (
      let x = sector(obstacle.x - obstacle.w / 2);
      x <= sector(obstacle.x + obstacle.w / 2);
      x++
    ) {
      for (
        let z = sector(obstacle.z - obstacle.d / 2);
        z <= sector(obstacle.z + obstacle.d / 2);
        z++
      ) {
        const key = gridKey(x, z);
        if (!obstacleGrid.has(key)) obstacleGrid.set(key, []);
        obstacleGrid.get(key).push(obstacle);
      }
    }
  }
  lastData = {
    obstacleGrid,
    fields: new Map(),
    siegeFields: new Map(),
    titanFields: new Map(),
    walkable: new Map(),
  };
  cache.set(MAP, lastData);
  return lastData;
}

function obstaclesNear(x, z, radius) {
  const { obstacleGrid } = spatialData();
  const minX = sector(x - radius);
  const maxX = sector(x + radius);
  const minZ = sector(z - radius);
  const maxZ = sector(z + radius);
  if (minX === maxX && minZ === maxZ)
    return obstacleGrid.get(gridKey(minX, minZ)) ?? noObstacles;
  const found = new Set();
  for (let i = minX; i <= maxX; i++) {
    for (let j = minZ; j <= maxZ; j++) {
      for (const obstacle of obstacleGrid.get(gridKey(i, j)) ?? noObstacles)
        found.add(obstacle);
    }
  }
  return found;
}

export function passable(
  x,
  z,
  radius = 0.43,
  y = heightAt(x, z),
  vehicle = false,
) {
  if (Math.abs(x) + radius > maxCoord || Math.abs(z) + radius > maxCoord)
    return false;
  if (vehicle && riverDepthAt(x, z) > 1.05) return false;
  for (const block of obstaclesNear(x, z, radius)) {
    if (y >= (block.baseY ?? heightAt(block.x, block.z)) + block.h + 0.025)
      continue;
    const dx = Math.max(0, Math.abs(x - block.x) - block.w / 2);
    const dz = Math.max(0, Math.abs(z - block.z) - block.d / 2);
    if (dx * dx + dz * dz < radius * radius) return false;
  }
  return true;
}

export function clearMove(x, z, a, b, vehicle = false) {
  const extent = Math.max(Math.abs(a - x), Math.abs(b - z));
  const steps = Math.ceil(extent / 1.9);
  for (let i = 1; i <= steps; i++) {
    const nextX = x + ((a - x) * i) / steps;
    const nextZ = z + ((b - z) * i) / steps;
    const height = heightAt(nextX, nextZ);
    if (!passable(nextX, nextZ, vehicle ? TANK.radius : 0.5, height, vehicle))
      return false;
  }
  return true;
}

export function groundUnder(x, z, oldY, radius = 0.43) {
  let ground = heightAt(x, z);
  for (const block of obstaclesNear(x, z, radius)) {
    const top = (block.baseY ?? heightAt(block.x, block.z)) + block.h;
    if (
      top <= oldY + 0.065 &&
      top > ground &&
      Math.abs(x - block.x) < block.w / 2 + radius * 0.48 &&
      Math.abs(z - block.z) < block.d / 2 + radius * 0.48
    )
      ground = top;
  }
  return ground;
}

export function structureCollision(battle, x, y, z, radius) {
  return (
    (battle.siege?.structures ?? battle.titan?.structures ?? []).some(
      (site) =>
        site.hp > 0 &&
        y < site.y + site.height &&
        distanceSquared(site, { x, z }) < (site.radius + radius) ** 2,
    ) ||
    (battle.titan?.boss?.hp > 0 &&
      y < battle.titan.boss.y + battle.titan.boss.height &&
      distanceSquared(battle.titan.boss, { x, z }) <
        (battle.titan.boss.radius + radius) ** 2)
  );
}

export function moveBody(battle, body, dx, dz, radius = 0.43, vehicle = false) {
  let moved = false;
  const y = vehicle ? heightAt(body.x, body.z) : body.y;
  const test = (x, z) => {
    const floor = Math.max(y, heightAt(x, z));
    if (
      !passable(x, z, radius, floor, vehicle) ||
      structureCollision(battle, x, floor, z, radius)
    )
      return false;
    for (const tank of battle.tanks) {
      if (tank === body || tank.hp <= 0) continue;
      const limit = radius + TANK.radius;
      if (
        (tank.x - x) ** 2 + (tank.z - z) ** 2 < limit ** 2 &&
        distanceSquared(body, tank) > (tank.x - x) ** 2 + (tank.z - z) ** 2
      )
        return false;
    }
    return true;
  };
  if (dx && test(body.x + dx, body.z)) {
    body.x += dx;
    moved = true;
  }
  if (dz && test(body.x, body.z + dz)) {
    body.z += dz;
    moved = true;
  }
  if (vehicle) body.y = heightAt(body.x, body.z);
  return moved;
}

function boxHit(origin, direction, bounds, limit) {
  let start = 0;
  let end = limit;
  for (const axis of ["x", "y", "z"]) {
    const [low, high] = bounds[axis];
    const speed = direction[axis];
    if (Math.abs(speed) < 0.0000001) {
      if (origin[axis] < low || origin[axis] > high) return Infinity;
      continue;
    }
    const near = (low - origin[axis]) / speed;
    const far = (high - origin[axis]) / speed;
    start = Math.max(start, Math.min(near, far));
    end = Math.min(end, Math.max(near, far));
    if (end < start) return Infinity;
  }
  return start;
}

const segmentBounds = (item, radius, yLow, yHigh) => ({
  x: [item.x - radius, item.x + radius],
  y: [yLow, yHigh],
  z: [item.z - radius, item.z + radius],
});

export function structureHit(origin, direction, site, limit) {
  if (site.hp <= 0) return Infinity;
  const dx = origin.x - site.x;
  const dz = origin.z - site.z;
  const a = direction.x ** 2 + direction.z ** 2;
  const b = dx * direction.x + dz * direction.z;
  const c = dx ** 2 + dz ** 2 - site.radius ** 2;
  const discriminant = b ** 2 - a * c;
  if (discriminant < 0 || (a < 1e-8 && c > 0)) return Infinity;
  const root = Math.sqrt(discriminant);
  const near = a < 1e-8 ? 0 : (-b - root) / a;
  const far = a < 1e-8 ? limit : (-b + root) / a;
  if (Math.abs(direction.y) < 1e-8) {
    return origin.y >= site.y &&
      origin.y <= site.y + site.height &&
      Math.max(0, near) <= Math.min(limit, far)
      ? Math.max(0, near)
      : Infinity;
  }
  const low = (site.y - origin.y) / direction.y;
  const high = (site.y + site.height - origin.y) / direction.y;
  const entry = Math.max(0, near, Math.min(low, high));
  return entry <= Math.min(limit, far, Math.max(low, high)) ? entry : Infinity;
}

export function soldierHit(origin, direction, soldier, limit) {
  const height = soldier.crouch ? 1.18 : 1.8;
  const radius = 0.42;
  const distance = boxHit(
    origin,
    direction,
    segmentBounds(soldier, radius, soldier.y + 0.1, soldier.y + height),
    limit,
  );
  return {
    distance,
    head: origin.y + direction.y * distance > soldier.y + height * 0.82,
  };
}

export function tankHit(origin, direction, tank, limit) {
  return boxHit(
    origin,
    direction,
    segmentBounds(tank, 2.55, tank.y + 0.15, tank.y + 2.35),
    limit,
  );
}

export function aircraftHit(origin, direction, craft, limit) {
  const helicopter = craft.kind === "helicopter";
  const suit = craft.kind === "suit";
  const radius = helicopter ? 2.6 : suit ? 0.48 : 0.85;
  const height = helicopter ? 1.05 : suit ? 0.86 : 0.43;
  return boxHit(
    origin,
    direction,
    segmentBounds(craft, radius, craft.y - height, craft.y + height),
    limit,
  );
}

function forRayObstacles(origin, direction, distance, check) {
  const { obstacleGrid } = spatialData();
  const visited = new Set();
  for (let length = 0; length < distance + 12; length += 12) {
    const along = Math.min(length, distance);
    const x = sector(origin.x + direction.x * along);
    const z = sector(origin.z + direction.z * along);
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = z - 1; j <= z + 1; j++) {
        const key = gridKey(i, j);
        if (visited.has(key)) continue;
        visited.add(key);
        for (const obstacle of obstacleGrid.get(key) ?? noObstacles)
          check(obstacle);
      }
    }
  }
}

export function groundRay(origin, direction, length) {
  let limit = length;
  const obstacles = new Set();
  forRayObstacles(origin, direction, length, (obstacle) => {
    if (obstacles.has(obstacle)) return;
    obstacles.add(obstacle);
    const { x, z, w, d, h } = obstacle;
    const y = obstacle.baseY ?? heightAt(x, z);
    limit = Math.min(
      limit,
      boxHit(
        origin,
        direction,
        {
          x: [x - w / 2, x + w / 2],
          y: [obstacle.floorY ?? y - 0.15, y + h],
          z: [z - d / 2, z + d / 2],
        },
        limit,
      ),
    );
  });
  for (let step = 0.7; step <= limit + 1.6; step += 1.6) {
    const distance = Math.min(step, limit);
    const y = origin.y + direction.y * distance;
    if (
      y <=
      heightAt(
        origin.x + direction.x * distance,
        origin.z + direction.z * distance,
      )
    )
      return distance;
    if (distance >= limit) break;
  }
  return limit;
}

export function lineOfSight(origin, target) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance < 0.05) return true;
  const direction = { x: dx / distance, y: dy / distance, z: dz / distance };
  return groundRay(origin, direction, distance) >= distance - 0.12;
}

const navStep = 8;
const navWidth = Math.ceil(MAP.size / navStep);
const indexOf = (x, z) => z * navWidth + x;
const toGrid = (value) =>
  clamp(Math.floor((value + maxCoord) / navStep), 0, navWidth - 1);
const toWorld = (cell) => (cell + 0.5) * navStep - maxCoord;
const offsets = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
function traversable(vehicle) {
  const { walkable } = spatialData();
  if (walkable.has(vehicle)) return walkable.get(vehicle);
  const result = new Uint8Array(navWidth * navWidth);
  for (let z = 0; z < navWidth; z++) {
    for (let x = 0; x < navWidth; x++) {
      const px = toWorld(x);
      const pz = toWorld(z);
      result[indexOf(x, z)] = passable(
        px,
        pz,
        vehicle ? TANK.radius : 0.6,
        heightAt(px, pz),
        vehicle,
      );
    }
  }
  walkable.set(vehicle, result);
  return result;
}

function neighbors(cell, visit) {
  const x = cell % navWidth;
  const z = Math.floor(cell / navWidth);
  for (const [dx, dz] of offsets) {
    const a = x + dx;
    const b = z + dz;
    if (a >= 0 && a < navWidth && b >= 0 && b < navWidth)
      visit(indexOf(a, b), a, b);
  }
}

function routeField(goal, vehicle, siegeFormation) {
  const data = spatialData();
  const fields =
    siegeFormation === "titan"
      ? data.titanFields
      : siegeFormation
        ? data.siegeFields
        : data.fields;
  const gx = toGrid(goal.x);
  const gz = toGrid(goal.z);
  const key = `${gx}/${gz}/${vehicle}`;
  if (fields.has(key)) return fields.get(key);
  const pass = traversable(vehicle);
  const cost = new Int16Array(pass.length).fill(-1);
  const queue = new Int32Array(pass.length);
  let front = 0;
  let back = 0;
  for (let spread = 0; spread < 5 && !back; spread++) {
    for (
      let z = Math.max(0, gz - spread);
      z <= Math.min(navWidth - 1, gz + spread);
      z++
    ) {
      for (
        let x = Math.max(0, gx - spread);
        x <= Math.min(navWidth - 1, gx + spread);
        x++
      ) {
        const cell = indexOf(x, z);
        if (!pass[cell]) continue;
        cost[cell] = 0;
        queue[back++] = cell;
      }
    }
  }
  while (front < back) {
    const cell = queue[front++];
    const x = toWorld(cell % navWidth);
    const z = toWorld(Math.floor(cell / navWidth));
    neighbors(cell, (next, a, b) => {
      if (
        cost[next] >= 0 ||
        !pass[next] ||
        !clearMove(x, z, toWorld(a), toWorld(b), vehicle)
      )
        return;
      cost[next] = cost[cell] + 1;
      queue[back++] = next;
    });
  }
  // Siege holds multiple fixed roads and formation positions at once.
  if (fields.size >= (siegeFormation ? 144 : 29))
    fields.delete(fields.keys().next().value);
  fields.set(key, cost);
  return cost;
}

export function waypoint(body, goal, vehicle = false, siegeFormation = false) {
  const distance = distanceSquared(body, goal);
  if (distance < 65 ** 2 && clearMove(body.x, body.z, goal.x, goal.z, vehicle))
    return goal;
  const field = routeField(goal, vehicle, siegeFormation);
  const x = toGrid(body.x);
  const z = toGrid(body.z);
  let bestCost = Infinity;
  let best = goal;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const ix = x + dx;
      const iz = z + dz;
      if (ix < 0 || ix >= navWidth || iz < 0 || iz >= navWidth) continue;
      const score = field[indexOf(ix, iz)];
      if (score < 0 || score >= bestCost) continue;
      const next = { x: toWorld(ix), z: toWorld(iz) };
      if (
        distanceSquared(next, body) < 0.8 ||
        !clearMove(body.x, body.z, next.x, next.z, vehicle)
      )
        continue;
      best = next;
      bestCost = score;
    }
  }
  return best;
}
