import { Battle } from "../src/sim.js";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
const seeds = process.argv.slice(2).map(Number);
for (const seed of seeds.length ? seeds : [1947, 623, 908]) {
  const battle = new Battle({
    mode: "conquest",
    blue: 30,
    red: 30,
    seed,
    team: seed % 2 ? "blue" : "red",
    tanks: true,
  });
  const start = performance.now();
  let flips = 0,
    rescues = 0,
    last = 0;
  while (!battle.winner && battle.elapsed < 3600) {
    battle.step(1, {});
    for (const e of battle.events) {
      if (e.id <= last) continue;
      last = e.id;
      if (e.type === "capture") flips++;
    }
    rescues = battle.recoveries;
  }
  console.log(
    JSON.stringify({
      seed,
      idlePlayer: battle.player.team,
      winner: battle.winner,
      seconds: battle.elapsed,
      captures: flips,
      stats: battle.teamStats,
      recoveries: rescues,
      simWallSeconds: (performance.now() - start) / 1000,
    }),
  );
  assert.ok(battle.winner, "征服战在一小时模拟上限中未结算");
  assert.ok(
    flips > 0 &&
      battle.teamStats.blue.kills > 0 &&
      battle.teamStats.red.kills > 0,
  );
}
