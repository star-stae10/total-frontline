import {
  CAPTURE_RATE,
  TEAMS,
  aimYaw,
  clamp,
  distanceSquared,
  magazine,
  teamSign,
} from "./config.js";
import { MAP, heightAt, passable, structureCollision } from "./spatial.js";

export function makePoints(owners) {
  return MAP.points.map((point, index) => {
    const selected = Array.isArray(owners) ? owners[index] : owners?.[point.id];
    const owner = selected === undefined ? point.owner : selected;
    return {
      ...point,
      radius: point.radius ?? 28,
      owner,
      progress: owner ? teamSign(owner) : 0,
      blue: 0,
      red: 0,
      contested: false,
      spawnAllowed: Boolean(owner),
    };
  });
}

export function spawnChoices(battle, team = battle.player.team) {
  return [
    {
      ...MAP.bases[team],
      id: "hq",
      name: team === "blue" ? "蓝军总部" : "红军总部",
      allowed: true,
    },
    ...battle.points.map((point) => ({
      id: point.id,
      name: point.name,
      x: point.x,
      z: point.z,
      allowed: point.owner === team && point.spawnAllowed,
      contested: point.contested,
      owner: point.owner,
    })),
  ];
}

export function openPosition(
  battle,
  location,
  initial = 0,
  occupiedBy = null,
  radius = 0.5,
  vehicle = false,
) {
  for (let i = 0; i < 96; i++) {
    const r = initial + Math.sqrt(i) * (vehicle ? 2.9 : 2.1);
    const angle = i * 2.399963229728653;
    const x = location.x + Math.cos(angle) * r;
    const z = location.z + Math.sin(angle) * r;
    const y = heightAt(x, z);
    if (
      !passable(x, z, radius, y, vehicle) ||
      structureCollision(battle, x, y, z, radius)
    )
      continue;
    const position = { x, y, z };
    const soldiersClear = !battle.soldiers.some(
      (soldier) =>
        soldier !== occupiedBy &&
        soldier.hp > 0 &&
        !soldier.tankId &&
        distanceSquared(soldier, position) < (radius + 0.88) ** 2,
    );
    const tanksClear = !battle.tanks.some(
      (tank) =>
        tank !== occupiedBy &&
        tank.hp > 0 &&
        distanceSquared(tank, position) < (radius + 3.35) ** 2,
    );
    if (soldiersClear && tanksClear) return position;
  }
  return null;
}

export function spawnSoldier(
  battle,
  soldier,
  location,
  weapon,
  starting = false,
) {
  const position = openPosition(battle, location, 0, soldier);
  if (!position) return false;
  const center = MAP.bases[soldier.team === "blue" ? "red" : "blue"];
  Object.assign(soldier, position, {
    yaw: aimYaw(center.x - position.x, center.z - position.z),
    pitch: 0,
    hp: 100,
    activeSlot: 1,
    slots: [magazine(weapon), magazine("pistol")],
    grenades: 2,
    velocityY: 0,
    grounded: true,
    crouch: false,
    ads: false,
    kick: 0,
    tankId: null,
    facilityId: null,
    mountedSlot: null,
    target: null,
    burstShots: 0,
    moving: false,
    interactAt: battle.time + 0.25,
    protectedUntil: starting ? 0 : battle.time + 1.8,
    respawnAt: 0,
    interaction: "",
    navGoal: null,
    lastRecovery: battle.time,
    decisionAt: battle.time + battle.random() * 0.3,
  });
  soldier.damageSources.clear();
  if (!starting)
    battle.emit("respawn", soldier, {
      sourceId: soldier.id,
      team: soldier.team,
      text: soldier.isPlayer ? "已重返战场" : "",
    });
  return true;
}

export function reinforcementDelay(battle, soldier) {
  if (
    soldier.isPlayer ||
    battle.options.mode !== "conquest" ||
    battle.time < 150
  )
    return battle.options.respawn;
  const team = soldier.team;
  const opponent = team === "blue" ? "red" : "blue";
  const territoryGap = Math.max(
    0,
    battle.counts[opponent] - battle.counts[team],
  );
  // Losing forward posts after a sustained fight makes the reserve travel farther.
  return (
    battle.options.respawn +
    territoryGap * Math.min(92, (battle.time - 150) * 0.21)
  );
}

export function updateObjectives(battle, dt) {
  const operator = battle.airSupport?.active ? battle.player : null;
  const counts = { blue: 0, red: 0 };
  for (const point of battle.points) {
    point.blue = 0;
    point.red = 0;
    for (const soldier of battle.soldiers) {
      if (
        soldier !== operator &&
        soldier.hp > 0 &&
        distanceSquared(soldier, point) <= point.radius ** 2
      )
        point[soldier.team]++;
    }
    point.contested = point.blue > 0 && point.red > 0;
    const pushing =
      !point.contested && (point.blue ? "blue" : point.red ? "red" : null);
    if (pushing) {
      const sign = teamSign(pushing);
      const strength = 1 + 0.28 * (Math.min(point[pushing], 5) - 1);
      point.progress = clamp(
        point.progress + sign * CAPTURE_RATE * strength * dt,
        -1,
        1,
      );
      if (
        point.owner &&
        point.owner !== pushing &&
        sign * point.progress >= 0
      ) {
        const previousOwner = point.owner;
        point.owner = null;
        battle.emit("neutral", point, {
          pointId: point.id,
          team: pushing,
          previousOwner,
          text: `${point.id} ${point.name} 已失守`,
        });
        battle.objectiveChanged = true;
      }
      if (sign * point.progress === 1 && point.owner !== pushing) {
        point.owner = pushing;
        battle.teamStats[pushing].captures++;
        for (const soldier of battle.soldiers) {
          if (
            soldier !== operator &&
            soldier.hp > 0 &&
            soldier.team === pushing &&
            distanceSquared(soldier, point) <= point.radius ** 2
          )
            soldier.captures++;
        }
        battle.emit("capture", point, {
          pointId: point.id,
          team: pushing,
          text: `${pushing === "blue" ? "蓝军" : "红军"}占领 ${point.id} ${point.name}`,
        });
        battle.objectiveChanged = true;
      }
    }
    point.spawnAllowed =
      Boolean(point.owner) &&
      point[point.owner === "blue" ? "red" : "blue"] === 0 &&
      teamSign(point.owner) * point.progress >= 0.5;
    if (point.owner) counts[point.owner]++;
  }
  battle.counts = counts;
}

export function updateResult(battle, dt) {
  const { blue, red } = battle.counts;
  if (battle.options.mode === "conquest") {
    const leader =
      TEAMS.find((team) => battle.counts[team] === battle.points.length) ??
      null;
    if (battle.holdTeam !== leader) battle.holdTime = 0;
    battle.holdTeam = leader;
    if (leader) {
      battle.holdTime += dt;
      if (battle.holdTime + 1e-8 >= battle.options.hold) finish(battle, leader);
    }
    return;
  }
  if (battle.remaining > 0) return;
  if (blue !== red) finish(battle, blue > red ? "blue" : "red");
  else if (!battle.options.overtime) finish(battle, "draw");
  else if (battle.overtime && battle.time >= battle.overtimeEndsAt)
    finish(battle, "draw");
  else if (!battle.overtime) {
    battle.overtime = true;
    battle.overtimeEndsAt = battle.time + battle.options.overtime;
    battle.emit("overtime", battle.player, { text: "加时争夺开始" });
  }
}

export function finish(battle, winner) {
  battle.winner = winner;
  battle.emit("end", battle.player, {
    team: winner,
    winner,
    text:
      winner === "draw" ? "平局" : `${winner === "blue" ? "蓝军" : "红军"}获胜`,
  });
}
