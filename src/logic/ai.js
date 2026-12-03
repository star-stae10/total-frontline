import {
  AI,
  TEAMS,
  WEAPONS,
  aimYaw,
  angleDifference,
  distanceSquared,
  eyeHeight,
} from "./config.js";
import {
  face,
  isPlayerControlled,
  shootSoldier,
  startReload,
  throwGrenade,
} from "./combat.js";
import { spawnSoldier } from "./rules.js";
import {
  MAP,
  clearMove,
  heightAt,
  lineOfSight,
  moveBody,
  passable,
  waypoint,
  structureHit,
} from "./spatial.js";
import { driveTank, enterTank } from "./vehicles.js";
import { isStructure, structureAimHeight } from "./siege.js";

const formationRadius = 15;
const aiWeapons = [
  "rifle",
  "rifle",
  "smg",
  "rifle",
  "lmg",
  "rifle",
  "sniper",
  "shotgun",
];

export function soldierWeapon(index) {
  return aiWeapons[index % aiWeapons.length];
}

function assaultPlan(battle, team, home) {
  if (battle.options.mode !== "conquest") return null;
  const active = battle.plans[team];
  if (active && active.point.owner !== team && active.until > battle.time)
    return active;
  const homePoints = [
    home,
    ...battle.points.filter((point) => point.owner === team),
  ];
  let choice = null;
  let best = -Infinity;
  for (const point of battle.points) {
    if (point.owner === team) continue;
    const access = Math.sqrt(
      Math.min(...homePoints.map((post) => distanceSquared(post, point))),
    );
    const score =
      95 -
      access * 0.13 +
      (point.owner ? 0 : 13) -
      (active?.point === point ? 19 : 0) +
      battle.random() * 42;
    if (score <= best) continue;
    best = score;
    choice = point;
  }
  if (!choice) return null;
  const plan = {
    point: choice,
    until: battle.time + 58 + battle.random() * 22,
  };
  battle.plans[team] = plan;
  return plan;
}

export function distributeOrders(battle) {
  for (const team of TEAMS) {
    const home = MAP.bases[team];
    const enemies = team === "blue" ? "red" : "blue";
    const assignments = new Map(battle.points.map((point) => [point, 0]));
    const squads = new Map();
    const plan = assaultPlan(battle, team, home);
    for (const soldier of battle.soldiers) {
      if (soldier.team !== team || soldier.isPlayer || soldier.hp <= 0)
        continue;
      if (!squads.has(soldier.squad)) squads.set(soldier.squad, []);
      squads.get(soldier.squad).push(soldier);
    }
    const alternate = Math.floor(battle.time / 38);
    for (const squad of squads.values()) {
      const leader = squad[0];
      let order;
      let best = -Infinity;
      for (const [point, assigned] of assignments) {
        const friendly = point.owner === team;
        const threatened = point[enemies] > 0 || point.contested;
        const stage = (leader.squad + alternate) % 4;
        const role = friendly
          ? threatened
            ? "reinforce"
            : "defend"
          : "attack";
        const priority = friendly
          ? threatened
            ? 82
            : stage === 3
              ? 23
              : -32
          : point.owner
            ? 74
            : 92;
        const pressure =
          battle.options.mode === "conquest" &&
          friendly &&
          battle.counts[team] >= battle.points.length - 1
            ? -50
            : 0;
        const isAssault =
          plan?.point === point &&
          (leader.squad % 5 < 3 ||
            battle.counts[team] >= battle.points.length - 1);
        const concentration = isAssault ? 245 + assigned * 44 : 0;
        const score =
          priority +
          pressure +
          concentration -
          assigned * 53 -
          Math.sqrt(distanceSquared(leader, point)) * 0.118 -
          Math.sqrt(distanceSquared(home, point)) * 0.022 +
          (leader.order?.point === point ? 12 : 0) +
          (stage === 0 && !friendly ? Math.abs(point.z) * 0.11 : 0) +
          battle.random() * 12;
        if (score <= best) continue;
        best = score;
        order = { point, role };
      }
      if (!order) continue;
      assignments.set(order.point, assignments.get(order.point) + 1);
      for (const soldier of squad) soldier.order = order;
    }
  }
}

export function chooseReinforcement(battle, soldier) {
  const candidates = battle.spawnChoices(soldier.team).filter((location) => {
    if (!location.allowed) return false;
    const point = battle.points.find((item) => item.id === location.id);
    return !point || (point.aiReinforceAt ?? 0) <= battle.time;
  });
  const objective =
    battle.commander.goalFor(soldier)?.point ??
    soldier.order?.point ??
    (soldier.team === "blue" ? MAP.bases.red : MAP.bases.blue);
  candidates.sort(
    (a, b) => distanceSquared(a, objective) - distanceSquared(b, objective),
  );
  const chosen =
    candidates[battle.random() < 0.12 && candidates.length > 1 ? 1 : 0];
  const spawned = spawnSoldier(battle, soldier, chosen, soldier.loadout);
  const point = battle.points.find((item) => item.id === chosen.id);
  if (spawned && point) point.aiReinforceAt = battle.time + 4.3;
  return spawned;
}

function enemyWithinSight(battle, soldier, body, tank) {
  const skill = AI[battle.options.difficulty];
  const distance = tank
    ? 158
    : Math.min(WEAPONS[soldier.weapon]?.range ?? 0, skill.sight);
  const origin = {
    x: body.x,
    y: body.y + (tank ? 2.2 : eyeHeight(soldier)),
    z: body.z,
  };
  const yaw = tank?.turretYaw ?? soldier.yaw;
  const available = [];
  const aircraft = battle.airSupport.active;
  for (const enemy of battle.soldiers) {
    if (
      enemy.team === soldier.team ||
      enemy.hp <= 0 ||
      enemy.tankId ||
      (enemy.isPlayer && aircraft && aircraft.kind !== "drone") ||
      enemy.protectedUntil > battle.time
    )
      continue;
    const squared = distanceSquared(enemy, body);
    const range = enemy.isPlayer ? distance * skill.playerSight : distance;
    if (squared > range ** 2) continue;
    available.push({ enemy, squared });
  }
  for (const enemy of battle.tanks) {
    if (
      !enemy.team ||
      enemy.team === soldier.team ||
      enemy.hp <= 0 ||
      !enemy.driverId
    )
      continue;
    const squared = distanceSquared(enemy, body);
    const range = tank ? distance : Math.min(distance, 48);
    const limit =
      enemy.driverId === battle.player.id && battle.player.isPlayer
        ? range * skill.playerSight
        : range;
    if (squared > limit ** 2) continue;
    available.push({ enemy, squared: squared * (tank ? 0.65 : 1.45) });
  }
  if (aircraft && aircraft.team !== soldier.team) {
    const squared =
      distanceSquared(aircraft, body) + (aircraft.y - origin.y) ** 2;
    if (squared <= (distance * skill.playerSight) ** 2)
      available.push({ enemy: aircraft, squared });
  }
  available.sort((a, b) => a.squared - b.squared);
  for (const { enemy } of available.slice(0, 8)) {
    const playerTarget = isPlayerControlled(battle, enemy);
    if (
      playerTarget &&
      enemy !== soldier.target &&
      distanceSquared(enemy, body) > 12 ** 2 &&
      Math.abs(
        angleDifference(aimYaw(enemy.x - body.x, enemy.z - body.z), yaw),
      ) > 1.12
    )
      continue;
    if (
      !lineOfSight(origin, {
        x: enemy.x,
        z: enemy.z,
        y:
          enemy.y +
          ("deaths" in enemy ? eyeHeight(enemy) * 0.84 : enemy.kind ? 0 : 1.45),
      })
    )
      continue;
    if (battle.siege?.lanes.length !== 1 && enemy !== soldier.target) {
      const reaction = playerTarget ? skill.playerReaction : skill.thought;
      soldier.fireAt =
        battle.time +
        reaction *
          (playerTarget
            ? 0.85 + battle.random() * 0.3
            : 0.6 + battle.random() * 0.6);
      soldier.burstShots = 0;
    }
    return enemy;
  }
  return null;
}

function reactToTarget(battle, soldier, previousTarget, skill) {
  if (!soldier.target || soldier.target === previousTarget) return;
  if (isStructure(soldier.target)) {
    soldier.fireAt = battle.time + skill.thought * 0.45;
  } else {
    const playerTarget = isPlayerControlled(battle, soldier.target);
    const reaction = playerTarget ? skill.playerReaction : skill.thought;
    soldier.fireAt =
      battle.time +
      reaction *
        (playerTarget
          ? 0.85 + battle.random() * 0.3
          : 0.6 + battle.random() * 0.6);
  }
  soldier.burstShots = 0;
}

function goalAtPoint(soldier, point, vehicle) {
  if (!point) return MAP.bases[soldier.team];
  if (vehicle) return point;
  const angle = (soldier.index * 2.399963229728653) % (2 * Math.PI);
  const size = Math.min(
    formationRadius + (soldier.index % 3) * 3,
    point.radius * 0.77,
  );
  const x = point.x + Math.cos(angle) * size;
  const z = point.z + Math.sin(angle) * size;
  if (passable(x, z) && distanceSquared(soldier, point) < 82 ** 2)
    return { x, z };
  return point;
}

function commandPosition(soldier, order, tank) {
  const point = order.point;
  if (order.isPoint) return goalAtPoint(soldier, point, Boolean(tank));
  if (tank || distanceSquared(soldier, point) > 55 ** 2) return point;
  const angle = (soldier.index * 2.399963229728653) % (2 * Math.PI);
  const spacing = (order.role === "maneuver" ? 0.46 : 0.62) * order.radius;
  const x = point.x + Math.cos(angle) * spacing;
  const z = point.z + Math.sin(angle) * spacing;
  return passable(x, z) ? { x, z } : point;
}

function findCover(soldier, target) {
  if (
    !target ||
    soldier.index % 3 !== 1 ||
    distanceSquared(soldier, target) < 14 ** 2
  )
    return null;
  const dx = target.x - soldier.x;
  const dz = target.z - soldier.z;
  const length = Math.hypot(dx, dz);
  const eye = { x: target.x, z: target.z, y: target.y + 1.5 };
  let candidate;
  for (const side of [-1, 1]) {
    const x = soldier.x + ((side * dz) / length) * 4.2 - (dx / length) * 1.8;
    const z = soldier.z - ((side * dx) / length) * 4.2 - (dz / length) * 1.8;
    const y = heightAt(x, z);
    if (
      clearMove(soldier.x, soldier.z, x, z) &&
      !lineOfSight(eye, { x, y: y + 1.05, z })
    )
      candidate = { x, z };
  }
  return candidate;
}

function thinkTitan(battle, soldier, body, tank) {
  const war = battle.titan;
  const boss = war.boss;
  if (!tank && soldier.index % 6 === 1) {
    const vehicle = battle.tanks.find(
      (candidate) =>
        candidate.hp > 0 &&
        !candidate.driverId &&
        distanceSquared(soldier, candidate) < 48 ** 2,
    );
    if (vehicle) {
      if (!enterTank(battle, soldier, vehicle)) {
        soldier.target = null;
        soldier.navGoal = waypoint(body, vehicle, false, "titan");
      }
      return;
    }
  }
  const aim = war.aimPoint(soldier.index % 7 === 0 ? "head" : "core");
  const distance = Math.sqrt(distanceSquared(body, boss));
  const sight = tank
    ? 144
    : Math.min(115, WEAPONS[soldier.weapon]?.range ?? 85);
  const origin = {
    x: body.x,
    z: body.z,
    y: body.y + (tank ? 2.2 : eyeHeight(soldier)),
  };
  const dx = aim.x - origin.x,
    dy = aim.y - origin.y,
    dz = aim.z - origin.z;
  const range = Math.hypot(dx, dy, dz) || 1;
  const direction = { x: dx / range, y: dy / range, z: dz / range };
  const visible =
    boss.hp > 0 &&
    range < sight &&
    lineOfSight(origin, aim) &&
    !war.structures.some(
      (site) => structureHit(origin, direction, site, range) < range - 0.5,
    );
  if (visible && soldier.target !== boss) soldier.fireAt = battle.time + 0.25;
  soldier.target = visible ? boss : null;
  soldier.titanAim = aim;
  const danger = boss.activeSkill === "stomp" || boss.activeSkill === "pulse";
  const safeRange = danger
    ? war.skillRadius(boss.activeSkill) + 4
    : boss.radius + 12;
  const spacing = Math.max(
    safeRange + 3,
    tank ? 62 : 27 + (soldier.index % 5) * 5,
  );
  if (
    visible &&
    distance > safeRange &&
    distance < (tank ? 110 : sight * 0.87) &&
    (!tank || tank.ammo > 0)
  ) {
    soldier.navGoal = null;
    return;
  }
  if (tank && tank.ammo === 0) {
    soldier.navGoal = waypoint(body, tank.home, true, "titan");
    return;
  }
  if (
    soldier.navGoal &&
    distanceSquared(body, soldier.navGoal) > 2 ** 2 &&
    soldier.titanRouteAt > battle.time &&
    (!danger || soldier.titanEvading)
  )
    return;
  soldier.titanRouteAt = battle.time + (danger ? 0.65 : 1.55);
  soldier.titanEvading = danger;
  const angle = Math.atan2(body.z - boss.z, body.x - boss.x);
  const sector = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const centerX = Math.round(boss.x / 20) * 20;
  const centerZ = Math.round(boss.z / 20) * 20;
  const spread = ((soldier.index % 9) - 4) * 0.16;
  for (const turn of [spread, spread + 0.45, spread - 0.62, 1.35, -1.35]) {
    const x = boss.x + Math.cos(angle + turn) * spacing;
    const z = boss.z + Math.sin(angle + turn) * spacing;
    if (!passable(x, z, tank ? 2.25 : 0.5, heightAt(x, z), Boolean(tank)))
      continue;
    if (distance < 75 && clearMove(body.x, body.z, x, z, Boolean(tank))) {
      soldier.navGoal = { x, z };
      return;
    }
  }
  const ring = tank ? 60 : 40;
  const goal = {
    x: centerX + Math.cos(sector) * ring,
    z: centerZ + Math.sin(sector) * ring,
  };
  soldier.navGoal = waypoint(body, goal, Boolean(tank), "titan");
}

function think(battle, soldier, body, tank) {
  const skill = AI[battle.options.difficulty];
  soldier.decisionAt =
    battle.time + skill.thought * (0.84 + battle.random() * 0.4);
  if (battle.titan) {
    thinkTitan(battle, soldier, body, tank);
    return;
  }
  const previousTarget = soldier.target;
  soldier.target = enemyWithinSight(battle, soldier, body, tank);
  const command = battle.commander.goalFor(soldier);
  const siege = battle.siege?.mission(soldier, body, tank);
  const oneLane = battle.siege?.lanes.length === 1;
  if (battle.siege)
    soldier.siegeAssault = oneLane && !command && Boolean(siege?.assault);
  let goal = command
    ? commandPosition(soldier, command, tank)
    : (siege?.goal ??
      goalAtPoint(soldier, soldier.order?.point, Boolean(tank)));
  if (siege?.target && !command) {
    const canPrioritizeStructure =
      oneLane &&
      soldier.target &&
      distanceSquared(soldier.target, body) > 21 ** 2 &&
      (tank || soldier.siegeRole !== "infantry" || soldier.index % 3 === 0);
    if (!soldier.target || canPrioritizeStructure) {
      soldier.target = siege.target;
      goal = body;
      if (!oneLane && previousTarget !== soldier.target)
        soldier.fireAt = battle.time + skill.thought * 0.45;
    }
  }
  if (oneLane) reactToTarget(battle, soldier, previousTarget, skill);
  if (
    !battle.siege &&
    !command &&
    !tank &&
    !soldier.target &&
    soldier.index % 9 === 1 &&
    battle.time > 9
  ) {
    const freeTank = battle.tanks.find(
      (vehicle) =>
        vehicle.hp > 0 &&
        vehicle.team === soldier.team &&
        !vehicle.driverId &&
        distanceSquared(soldier, vehicle) < 38 ** 2 &&
        (battle.time >= 32 ||
          !battle.player.isPlayer ||
          battle.player.hp <= 0 ||
          battle.player.team !== soldier.team ||
          distanceSquared(battle.player, vehicle) > 22 ** 2),
    );
    if (freeTank) {
      if (enterTank(battle, soldier, freeTank)) return;
      goal = freeTank;
    }
  }
  if (!battle.siege && !tank && soldier.currentSlot?.reload > 0)
    goal = findCover(soldier, soldier.target) ?? goal;
  if (tank && tank.ammo === 0) goal = tank.home;
  const close = distanceSquared(body, goal) < (tank ? 8 : 1.25) ** 2;
  soldier.navGoal = close ? null : waypoint(body, goal, Boolean(tank), oneLane);
}

function checkRecovery(battle, soldier, body, moving) {
  if (!moving) {
    soldier.lastRecovery = battle.time;
    return;
  }
  if (battle.time - soldier.lastRecovery < 3.5) return;
  if (
    soldier.progressPosition &&
    distanceSquared(body, soldier.progressPosition) < 3 ** 2
  ) {
    battle.recoveries++;
    soldier.decisionAt = battle.time;
    soldier.target = null;
    const command = battle.commander.goalFor(soldier);
    const vehicle = Boolean(soldier.tankId);
    const oneLane = battle.siege?.lanes.length === 1;
    const siege = battle.siege?.mission(soldier, body, vehicle);
    const goal =
      battle.titan?.boss ??
      command?.point ??
      siege?.goal ??
      soldier.order?.point ??
      MAP.bases[soldier.team];
    const angle = battle.random() * Math.PI * 2;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const x = body.x + dx * 7;
    const z = body.z + dz * 7;
    soldier.navGoal = clearMove(body.x, body.z, x, z, vehicle)
      ? { x, z }
      : waypoint(body, goal, vehicle, battle.titan ? "titan" : oneLane);
    soldier.decisionAt = battle.time + 0.95;
  }
  soldier.progressPosition = { x: body.x, z: body.z };
  soldier.lastRecovery = battle.time;
}

export function updateAI(battle, soldier, dt) {
  const tank = soldier.tankId
    ? battle.tanks.find((item) => item.id === soldier.tankId)
    : null;
  const body = tank ?? soldier;
  if (soldier.decisionAt <= battle.time) think(battle, soldier, body, tank);
  if (soldier.tankId && !tank) return;
  const target = soldier.target?.hp > 0 ? soldier.target : null;
  if (battle.siege && soldier.target && !target)
    soldier.decisionAt = battle.time;
  const skill = AI[battle.options.difficulty];
  const playerTarget = target && isPlayerControlled(battle, target);
  const goal = soldier.navGoal;
  const dx = goal ? goal.x - body.x : 0;
  const dz = goal ? goal.z - body.z : 0;
  const distance = Math.hypot(dx, dz);
  const engaged = target && battle.time >= soldier.fireAt;
  const titanAim = target?.kind === "titan" && soldier.titanAim;
  if (tank) {
    const aim = target
      ? {
          yaw: aimYaw(
            (titanAim || target).x - tank.x,
            (titanAim || target).z - tank.z,
          ),
          pitch: Math.atan2(
            (titanAim
              ? titanAim.y
              : isStructure(target)
                ? structureAimHeight(target)
                : target.y + (target.kind ? 0 : 1.05)) -
              (tank.y + 2.2),
            Math.hypot(
              (titanAim || target).x - tank.x,
              (titanAim || target).z - tank.z,
            ),
          ),
        }
      : { yaw: tank.yaw, pitch: 0 };
    driveTank(
      battle,
      soldier,
      tank,
      dt,
      {
        yaw: distance > 0.8 ? aimYaw(dx, dz) : tank.yaw,
        drive: distance > 0.8 ? (target ? 0.57 : 0.93) : 0,
      },
      aim,
      engaged && tank.ammo > 0,
    );
    checkRecovery(battle, soldier, body, distance > 0.8);
    return;
  }
  if (
    soldier.ammo <= 0 &&
    !startReload(battle, soldier) &&
    soldier.reserve === 0
  ) {
    if (soldier.activeSlot === 1 && soldier.slots[1]?.ammo > 0)
      soldier.activeSlot = 2;
    else {
      const point = battle.points.find(
        (item) =>
          item.owner === soldier.team &&
          distanceSquared(soldier, item) < 13 ** 2,
      );
      if (
        point ||
        soldier.siegeLane ||
        battle.titan ||
        distanceSquared(soldier, MAP.bases[soldier.team]) < 18 ** 2
      )
        battle.resupply(soldier, false);
    }
  }
  if (target) {
    soldier.ads = true;
    soldier.crouch =
      !goal ||
      (!soldier.siegeAssault &&
        soldier.index % 3 === 1 &&
        distanceSquared(target, soldier) > 25 ** 2);
    face(soldier, titanAim ? { ...titanAim, kind: "aim" } : target);
    if (engaged) {
      const range = distanceSquared(target, soldier);
      const grenadier = soldier.index % 3 === 2 || !("deaths" in target);
      if (
        grenadier &&
        (!playerTarget || battle.options.difficulty === "hard") &&
        !target.kind &&
        range > 12 ** 2 &&
        range < 21 ** 2 &&
        soldier.grenades > 0 &&
        battle.time >= (soldier.throwAt ?? 0) &&
        !battle.options.friendlyFire
      ) {
        throwGrenade(battle, soldier);
        soldier.throwAt = battle.time + 10;
      } else if (shootSoldier(battle, soldier) && playerTarget) {
        soldier.burstShots++;
        if (soldier.burstShots >= skill.playerBurst) {
          soldier.burstShots = 0;
          soldier.fireAt = battle.time + skill.playerReaim;
        }
      }
    }
  } else {
    soldier.ads = false;
    soldier.crouch = false;
    if (distance > 0.45) soldier.yaw = aimYaw(dx, dz);
    soldier.pitch = 0;
  }
  if (distance > 0.45) {
    const closeFight = target && distanceSquared(target, soldier) < 19 ** 2;
    const role = battle.commander.goalFor(soldier)?.role ?? soldier.order?.role;
    const orderedAttack =
      battle.options.mode === "conquest" &&
      role === "attack" &&
      battle.time >= 60;
    const evading =
      battle.titan &&
      (battle.titan.boss.activeSkill === "stomp" ||
        battle.titan.boss.activeSkill === "pulse");
    const approach =
      target && !evading
        ? closeFight
          ? 0.42
          : soldier.siegeAssault
            ? 1
            : orderedAttack
              ? 0.92
              : skill.approach
        : 1;
    const speed =
      (soldier.crouch ? 5.1 : 7.1) * approach * (role === "defend" ? 0.89 : 1);
    const pace = Math.min(distance, speed * dt);
    soldier.moving = moveBody(
      battle,
      soldier,
      (dx / distance) * pace,
      (dz / distance) * pace,
    );
    soldier.y = heightAt(soldier.x, soldier.z);
  } else soldier.moving = false;
  checkRecovery(battle, soldier, body, distance > 0.45);
}
