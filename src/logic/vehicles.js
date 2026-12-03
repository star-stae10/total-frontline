import {
  TANK,
  TEAMS,
  aimYaw,
  angleDifference,
  clamp,
  distanceSquared,
} from "./config.js";
import { damage, shootTank } from "./combat.js";
import { MAP, heightAt, moveBody } from "./spatial.js";
import { openPosition } from "./rules.js";

export function createTanks(battle) {
  if (battle.titan) {
    const base = battle.titan.positions.factory;
    const boss = battle.titan.boss;
    return Array.from({ length: battle.options.titan.tanks }, (_, index) => {
      const angle =
        (index * Math.PI * 2) / Math.max(1, battle.options.titan.tanks);
      const location = {
        x: base.x + Math.cos(angle) * 15,
        z: base.z + Math.sin(angle) * 15,
      };
      return createTank(
        battle,
        location,
        `titan-${index}`,
        "blue",
        aimYaw(boss.x - location.x, boss.z - location.z),
      );
    });
  }
  if (!battle.options.tanks) return [];
  const tanks = TEAMS.map((team) => {
    const base = MAP.bases[team];
    const enemy = MAP.bases[team === "blue" ? "red" : "blue"];
    const angle = aimYaw(enemy.x - base.x, enemy.z - base.z);
    const location = {
      x: base.x - Math.sin(angle) * 8,
      z: base.z - Math.cos(angle) * 8,
    };
    return createTank(battle, location, `hq-${team}`, team, angle);
  });
  const depot = battle.points.find((point) => point.id === "E");
  if (depot)
    tanks.push(
      createTank(
        battle,
        { x: depot.x + 12, z: depot.z },
        depot.id,
        depot.owner,
        0,
      ),
    );
  return tanks;
}

function createTank(battle, location, station, team, yaw) {
  const position = openPosition(battle, location, 0, null, TANK.radius, true);
  return {
    id: `tank-${station}`,
    ...(position ?? { ...location, y: heightAt(location.x, location.z) }),
    home: position ?? location,
    station,
    team,
    yaw,
    homeYaw: yaw,
    turretYaw: yaw,
    pitch: 0,
    hp: team && position ? TANK.hp : 0,
    maxHp: TANK.hp,
    ammo: TANK.ammo,
    maxAmmo: TANK.ammo,
    driverId: null,
    speed: 0,
    reloading: 0,
    respawnAt: 0,
    supplyAt: 0,
  };
}

export function createSiegeTank(battle, unit) {
  const side = unit.siegeDirection;
  const origin = { x: unit.x + 4.2 * side, z: unit.z };
  const tank = createTank(
    battle,
    origin,
    `wave-${battle.nextId()}`,
    unit.team,
    (-side * Math.PI) / 2,
  );
  if (tank.hp <= 0 || distanceSquared(tank, unit) > 8 ** 2) return null;
  tank.siegeWave = true;
  return tank;
}

export function enterTank(battle, soldier, tank) {
  if (
    soldier.hp <= 0 ||
    soldier.tankId ||
    soldier.facilityId ||
    tank.hp <= 0 ||
    tank.driverId ||
    tank.team !== soldier.team ||
    distanceSquared(soldier, tank) > 5.75 ** 2
  )
    return false;
  tank.driverId = soldier.id;
  soldier.tankId = tank.id;
  soldier.interactAt = battle.time + 0.35;
  soldier.protectedUntil = 0;
  soldier.ads = false;
  if (soldier.currentSlot) soldier.currentSlot.reload = 0;
  syncCrew(soldier, tank);
  battle.emit("enter", tank, {
    sourceId: soldier.id,
    targetId: tank.id,
    team: soldier.team,
    text: soldier.isPlayer ? "已进入坦克" : "",
  });
  return true;
}

function syncCrew(soldier, tank) {
  soldier.x = tank.x;
  soldier.y = tank.y;
  soldier.z = tank.z;
  soldier.yaw = tank.turretYaw;
  soldier.pitch = tank.pitch;
}

export function leaveTank(battle, soldier, safely = true) {
  const tank = battle.tanks.find((item) => item.id === soldier.tankId);
  if (!tank || tank.driverId !== soldier.id) return false;
  if (safely) {
    const origin = {
      x: tank.x + Math.cos(tank.yaw) * 4,
      z: tank.z - Math.sin(tank.yaw) * 4,
    };
    const position = openPosition(battle, origin, 0, soldier);
    if (!position || distanceSquared(position, tank) > 10 ** 2) return false;
    Object.assign(soldier, position, {
      grounded: true,
      velocityY: 0,
      interactAt: battle.time + 0.4,
    });
  }
  soldier.tankId = null;
  tank.driverId = null;
  battle.emit("exit", soldier, {
    sourceId: soldier.id,
    targetId: tank.id,
    team: soldier.team,
    text: soldier.isPlayer && safely ? "已离开坦克" : "",
  });
  return true;
}

export function destroyTank(battle, tank, attacker) {
  const driver = battle.soldierById.get(tank.driverId);
  tank.hp = 0;
  tank.speed = 0;
  tank.ammo = 0;
  tank.reloading = 0;
  tank.respawnAt = battle.time + TANK.respawn;
  if (driver?.isPlayer) {
    if (!leaveTank(battle, driver)) leaveTank(battle, driver, false);
  } else {
    tank.driverId = null;
    if (driver) {
      driver.tankId = null;
      driver.protectedUntil = 0;
      damage(battle, driver, driver.hp, attacker, "tank");
    }
  }
  battle.emit("tank-destroyed", tank, {
    sourceId: attacker?.id,
    targetId: tank.id,
    team: attacker?.team,
    text: "坦克被摧毁",
  });
  battle.emit(
    "explosion",
    { x: tank.x, y: tank.y + 1, z: tank.z },
    { team: tank.team, weapon: "tank", radius: 7 },
  );
}

export function updateTanks(battle, dt) {
  for (const tank of battle.tanks) {
    const depot = battle.points.find((point) => point.id === tank.station);
    if (tank.hp <= 0) {
      if (tank.siegeWave || (battle.titan && !battle.titan.mayReplaceTank()))
        continue;
      const owner = depot ? depot.owner : tank.team;
      if (!owner || battle.time < tank.respawnAt) continue;
      const position = openPosition(
        battle,
        tank.home,
        0,
        tank,
        TANK.radius,
        true,
      );
      if (!position || distanceSquared(position, tank.home) > 0) {
        tank.respawnAt = battle.time + 1;
        continue;
      }
      Object.assign(tank, position, {
        team: owner,
        hp: TANK.hp,
        ammo: TANK.ammo,
        speed: 0,
        yaw: tank.homeYaw,
        turretYaw: tank.homeYaw,
        pitch: 0,
      });
      battle.emit("tank-spawn", tank, { targetId: tank.id, team: tank.team });
      continue;
    }
    if (depot && !tank.driverId && distanceSquared(tank, tank.home) < 22 ** 2)
      tank.team = depot.owner;
    const supply = depot?.owner === tank.team || !depot;
    if (
      supply &&
      tank.team &&
      tank.ammo < TANK.ammo &&
      battle.time >= tank.supplyAt &&
      distanceSquared(tank, tank.home) < 18 ** 2
    ) {
      tank.ammo++;
      tank.supplyAt = battle.time + 3;
    }
    tank.reloading = Math.max(0, tank.reloading - dt);
    if (!tank.driverId && Math.abs(tank.speed) > 0.02) {
      tank.speed *= Math.exp(-dt * 4);
      moveBody(
        battle,
        tank,
        -Math.sin(tank.yaw) * tank.speed * dt,
        -Math.cos(tank.yaw) * tank.speed * dt,
        TANK.radius,
        true,
      );
    }
  }
}

export function driveTank(battle, soldier, tank, dt, motion, aim, shoot) {
  const turning = angleDifference(motion.yaw, tank.yaw);
  const turnRate = Math.abs(tank.speed) < 2 ? 1.47 : 1.03;
  tank.yaw += clamp(turning, -dt * turnRate, dt * turnRate);
  const desired =
    Math.abs(turning) > 1.32
      ? 0
      : motion.drive * (motion.drive < 0 ? TANK.speed * 0.47 : TANK.speed);
  tank.speed += clamp(desired - tank.speed, -dt * 11, dt * 7);
  if (
    Math.abs(tank.speed) > 0.03 &&
    !moveBody(
      battle,
      tank,
      -Math.sin(tank.yaw) * tank.speed * dt,
      -Math.cos(tank.yaw) * tank.speed * dt,
      TANK.radius,
      true,
    )
  ) {
    tank.speed = 0;
  }
  tank.turretYaw += clamp(
    angleDifference(aim.yaw, tank.turretYaw),
    -dt * 2.1,
    dt * 2.1,
  );
  tank.pitch += clamp(
    clamp(aim.pitch, -0.38, 0.42) - tank.pitch,
    -dt * 1.5,
    dt * 1.5,
  );
  syncCrew(soldier, tank);
  if (shoot && Math.abs(angleDifference(aim.yaw, tank.turretYaw)) < 0.23)
    shootTank(battle, tank, soldier);
}

export function playerTankMotion(tank, input) {
  const magnitude = Math.hypot(input.moveX, input.moveZ);
  if (magnitude < 0.01) return { yaw: tank.yaw, drive: 0 };
  const yaw = aimYaw(input.moveX, input.moveZ);
  const delta = angleDifference(yaw, tank.yaw);
  if (Math.abs(delta) > 2.65)
    return { yaw: yaw + Math.PI, drive: -Math.min(1, magnitude) };
  return { yaw, drive: Math.min(1, magnitude) };
}
