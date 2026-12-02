import assert from "node:assert/strict";
import { Battle } from "../src/sim.js";

const scenarios = {
  frontier: { map: "frontier", seed: 2026 },
  city: { map: "city", seed: 2027, team: "red" },
  small: {
    map: "city",
    seed: 1991,
    siege: {
      lanes: 1,
      towers: 2,
      towerHealth: 0.6,
      waveSize: 2,
      maxAlive: 6,
      waveInterval: 12,
      eliteEvery: 3,
      vehicles: false,
    },
  },
  stress: {
    map: "frontier",
    seed: 778,
    siege: {
      lanes: 4,
      towers: 5,
      waveSize: 12,
      maxAlive: 30,
      waveInterval: 9,
      timeLimit: 240,
    },
  },
};

for (const name of process.argv.slice(2).length
  ? process.argv.slice(2)
  : Object.keys(scenarios)) {
  assert.ok(scenarios[name], `Unknown scenario ${name}`);
  const battle = new Battle({ mode: "siege", ...scenarios[name] });
  const cap = battle.siege.lanes.length * battle.options.siege.maxAlive * 2;
  const destruction = new Set();
  const projectiles = { shells: 0, grenades: 0 };
  let peak = 0;
  let lastCount = battle.siege.structures.length;
  while (!battle.winner && battle.time < 1500) {
    battle.step(1);
    const alive = battle.soldiers.filter(
      (unit) => unit.siegeLane && unit.hp > 0,
    ).length;
    peak = Math.max(peak, alive);
    projectiles.shells = Math.max(projectiles.shells, battle.shells.length);
    projectiles.grenades = Math.max(
      projectiles.grenades,
      battle.grenades.length,
    );
    assert.ok(alive <= cap);
    assert.equal(battle.soldierById.size, battle.soldiers.length);
    assert.ok(battle.events.length <= 256);
    assert.ok(battle.drops.length <= 96);
    const standing = battle.siege.structures.filter((site) => site.hp > 0);
    assert.ok(standing.every((site) => !destruction.has(site.id)));
    if (standing.length < lastCount) {
      lastCount = standing.length;
      for (const site of battle.siege.structures)
        if (site.hp <= 0) destruction.add(site.id);
      console.log(name, "structure losses", Math.round(battle.time), [
        ...destruction,
      ]);
    }
  }
  assert.ok(battle.winner, `${name}: AI did not finish within 25 minutes`);
  if (name !== "stress") {
    assert.equal(battle.siege.resultReason, "crystal");
    assert.ok(destruction.size > 1);
  }
  console.log(name, {
    victory: battle.winner,
    time: Number(battle.time.toFixed(1)),
    reason: battle.siege.resultReason,
    wave: battle.siege.wave,
    standingTowers: battle.siege.counts,
    peak,
    projectiles,
  });
}
