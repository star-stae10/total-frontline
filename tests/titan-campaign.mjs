import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Battle } from "../src/sim.js";

const map = process.argv[2] ?? "city";
const seed = Number(process.argv[3] ?? 2026);
const stress = process.argv[4] === "stress";
const light = process.argv[4] === "light";
const battle = new Battle({
  map,
  seed,
  mode: "titan",
  titan: {
    role: "spectate",
    type: process.argv[5] ?? "titan-01",
    ...(stress ? { soldiers: 100, tanks: 8, turrets: 6 } : {}),
    ...(light ? { soldiers: 12, tanks: 1, health: 1.3, timeLimit: 0 } : {}),
  },
});
const { titan } = battle;
const initial = { x: titan.boss.x, z: titan.boss.z };
let progressAt = 60,
  distance = 0,
  damaged = false,
  peak = 0,
  maxEvents = 0;
let x = initial.x,
  z = initial.z;
const start = performance.now();
while (!battle.winner && battle.elapsed < 1201) {
  battle.step(1 / 15);
  distance += Math.hypot(titan.boss.x - x, titan.boss.z - z);
  x = titan.boss.x;
  z = titan.boss.z;
  peak = Math.max(peak, titan.aliveCount);
  maxEvents = Math.max(maxEvents, battle.events.length);
  damaged ||= titan.boss.hp < titan.boss.maxHp;
  if (battle.elapsed >= progressAt) {
    console.log(
      JSON.stringify({
        map,
        t: Math.round(battle.elapsed),
        hp: Math.round(titan.boss.hp),
        distance: Math.round(distance),
        cores: titan.coreCount,
        reserves: titan.reserves,
        phase: titan.boss.phase,
        action: titan.boss.activeSkill,
        x: Math.round(x),
        z: Math.round(z),
      }),
    );
    progressAt += 60;
  }
}
assert.ok(battle.winner && titan.reason);
assert.ok(damaged && distance > 90, "both sides need actual participation");
assert.equal(battle.soldiers.length, stress ? 100 : light ? 12 : 60);
assert.ok(maxEvents <= 256);
console.log(
  JSON.stringify({
    map,
    seed,
    type: titan.options.type,
    stress,
    light,
    winner: battle.winner,
    reason: titan.reason,
    peak,
    maxEvents,
    time: battle.elapsed,
    health: Math.round(titan.boss.hp),
    phase: titan.boss.phase,
    cores: titan.coreCount,
    reserves: titan.reserves,
    stats: titan.stats,
    runtime: Math.round(performance.now() - start),
  }),
);
