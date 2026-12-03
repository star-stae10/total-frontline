import { distanceSquared } from "./config.js";
import { heightAt, passable } from "./spatial.js";

const gridSize = 8;
const half = 500;
const width = Math.floor((half * 2) / gridSize) + 1;
const coord = (index) => index * gridSize - half;
const grid = (point) => Math.round((point + half) / gridSize);
const indexOf = (x, z) => z * width + x;
const neighbors = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

function push(heap, entry) {
  let index = heap.length;
  heap.push(entry);
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (heap[parent].score <= entry.score) break;
    heap[index] = heap[parent];
    index = parent;
  }
  heap[index] = entry;
}

function pop(heap) {
  const first = heap[0];
  const last = heap.pop();
  if (!heap.length) return first;
  let index = 0;
  while (index * 2 + 1 < heap.length) {
    let child = index * 2 + 1;
    if (child + 1 < heap.length && heap[child + 1].score < heap[child].score)
      child++;
    if (heap[child].score >= last.score) break;
    heap[index] = heap[child];
    index = child;
  }
  heap[index] = last;
  return first;
}

export class TitanNavigation {
  constructor(radius, structures) {
    this.radius = radius;
    this.structures = structures;
    this.terrain = new Uint8Array(width * width);
  }

  canStand(x, z, excluded) {
    return passable(x, z, this.radius) && this.sitesClear(x, z, excluded);
  }

  sitesClear(x, z, excluded) {
    return !this.structures.some(
      (site) =>
        site !== excluded &&
        site.hp > 0 &&
        (site.x - x) ** 2 + (site.z - z) ** 2 <
          (site.radius + this.radius) ** 2,
    );
  }

  clear(origin, goal, excluded) {
    const length = distanceSquared(origin, goal) ** 0.5;
    const steps = Math.max(1, Math.ceil(length / 3.5));
    let oldY = heightAt(origin.x, origin.z);
    for (let step = 1; step <= steps; step++) {
      const x = origin.x + ((goal.x - origin.x) * step) / steps;
      const z = origin.z + ((goal.z - origin.z) * step) / steps;
      const y = heightAt(x, z);
      if (Math.abs(y - oldY) > 3.2 || !this.canStand(x, z, excluded))
        return false;
      oldY = y;
    }
    return true;
  }

  freeCell(ix, iz, excluded) {
    if (ix <= 0 || iz <= 0 || ix >= width - 1 || iz >= width - 1) return false;
    const at = indexOf(ix, iz);
    const x = coord(ix);
    const z = coord(iz);
    this.terrain[at] ||= passable(x, z, this.radius) ? 1 : 2;
    return this.terrain[at] === 1 && this.sitesClear(x, z, excluded);
  }

  route(origin, goal, excluded, stoppingDistance = 15) {
    if (this.clear(origin, goal, excluded)) return [goal];
    const fromX = grid(origin.x);
    const fromZ = grid(origin.z);
    const goalCellX = grid(goal.x);
    const goalCellZ = grid(goal.z);
    const costs = new Float32Array(width * width).fill(Infinity);
    const parent = new Int32Array(width * width).fill(-1);
    const pending = [];
    const heuristic = (x, z) => Math.hypot(x - goalCellX, z - goalCellZ);
    for (let iz = fromZ - 1; iz <= fromZ + 1; iz++) {
      for (let ix = fromX - 1; ix <= fromX + 1; ix++) {
        if (!this.freeCell(ix, iz, excluded)) continue;
        const here = { x: coord(ix), z: coord(iz) };
        if (!this.clear(origin, here, excluded)) continue;
        const index = indexOf(ix, iz);
        const cost = distanceSquared(origin, here) ** 0.5 / gridSize;
        costs[index] = cost;
        push(pending, { ix, iz, cost, score: cost + heuristic(ix, iz) });
      }
    }
    let closest = -1;
    let nearest = Infinity;
    for (let tries = 0; pending.length && tries < 5500; tries++) {
      const { ix, iz, cost } = pop(pending);
      const index = indexOf(ix, iz);
      if (cost > costs[index] + 1e-4) continue;
      const here = { x: coord(ix), z: coord(iz) };
      const distance = distanceSquared(here, goal);
      if (distance < nearest) {
        closest = index;
        nearest = distance;
      }
      if (distance <= stoppingDistance ** 2) break;
      for (const [dx, dz] of neighbors) {
        const x = ix + dx;
        const z = iz + dz;
        if (!this.freeCell(x, z, excluded)) continue;
        const next = indexOf(x, z);
        const candidate = cost + (dx && dz ? Math.SQRT2 : 1);
        if (candidate >= costs[next] - 1e-4) continue;
        if (!this.clear(here, { x: coord(x), z: coord(z) }, excluded)) continue;
        costs[next] = candidate;
        parent[next] = index;
        push(pending, {
          ix: x,
          iz: z,
          cost: candidate,
          score: candidate + heuristic(x, z),
        });
      }
    }
    if (closest < 0) return [];
    const path = [];
    for (let index = closest; index >= 0; index = parent[index])
      path.unshift({
        x: coord(index % width),
        z: coord(Math.floor(index / width)),
      });
    // Keep corners needed for wide clearance, then skip unnecessary grid turns.
    const result = [];
    let point = origin;
    for (let index = 0; index < path.length;) {
      let next = index;
      while (
        next + 1 < path.length &&
        this.clear(point, path[next + 1], excluded)
      )
        next++;
      point = path[next];
      result.push(point);
      index = next + 1;
    }
    return result;
  }
}
