import { clamp, distanceSquared } from "./config.js";
import { openPosition } from "./rules.js";
import {
  groundRay,
  groundUnder,
  MAP,
  structureCollision,
  structureHit,
} from "./spatial.js";

const aircraftHealth = { helicopter: 240, drone: 45 };
const edge = MAP.size / 2 - 6;
const clearance = (kind) => (kind === "helicopter" ? 1.5 : 2);

export function createAirSupport(battle, team) {
  const base = MAP.bases[team];
  const side = team === "blue" ? 1 : -1;
  const station = (kind, offset, name) => {
    const position = openPosition(
      battle,
      {
        x: base.x + 13 * side,
        z: base.z + offset,
      },
      0,
      null,
      2,
    );
    return {
      ...(position ?? {
        x: base.x,
        z: base.z,
        y: groundUnder(base.x, base.z, Infinity),
      }),
      id: kind,
      kind,
      name,
      team,
      yaw: (-side * Math.PI) / 2,
    };
  };
  const helicopter = station("helicopter", 13, "武装直升机");
  const drone = station("drone", -13, "无人机终端");
  return {
    helicopter,
    helicopterHome: { ...helicopter },
    drone,
    active: null,
    missiles: 2,
    missileReadyAt: 0,
    droneReadyAt: 0,
  };
}

export function airInteraction(battle, soldier) {
  if (!soldier.isPlayer) return null;
  const { active, helicopter, drone, droneReadyAt } = battle.airSupport;
  if (active)
    return {
      kind: "leave-air",
      label: active.kind === "drone" ? "E 收回无人机" : "E 着陆后离开直升机",
    };
  const station = [helicopter, drone].find(
    (item) =>
      distanceSquared(soldier, item) < 7 ** 2 &&
      Math.abs(soldier.y - item.y) < 3,
  );
  if (!station) return null;
  const wait = station === drone ? droneReadyAt : (station.readyAt ?? 0);
  return {
    kind: wait > battle.time ? "air-cooling" : "enter-air",
    item: station,
    label:
      wait > battle.time
        ? `${station.name}准备中 · ${Math.ceil(wait - battle.time)} 秒`
        : `E 使用${station.name}`,
  };
}

export function enterAir(battle, station) {
  const support = battle.airSupport;
  const drone = station.kind === "drone";
  const floor = groundUnder(station.x, station.z, Infinity);
  support.active = {
    ...station,
    y: floor + (drone ? 9 : clearance(station.kind)),
    pitch: 0,
    shots: station.shots ?? 12,
    maxHp: aircraftHealth[station.kind],
    hp: station.hp ?? aircraftHealth[station.kind],
    fireAt: 0,
    batteryUntil: drone ? battle.time + 75 : Infinity,
  };
  if (!drone) {
    station.inUse = true;
    battle.player.protectedUntil = 0;
  }
}

export function leaveAir(battle, destroyed = false) {
  const support = battle.airSupport;
  const craft = support.active;
  if (!craft) return false;
  if (craft.kind === "drone") {
    support.droneReadyAt = battle.time + 12;
  } else {
    const floor = groundUnder(craft.x, craft.z, Infinity, 2);
    if (!destroyed && craft.y > floor + clearance(craft.kind) + 0.15)
      return false;
    const helicopter = support.helicopter;
    helicopter.inUse = false;
    if (destroyed) {
      Object.assign(helicopter, support.helicopterHome, {
        readyAt: battle.time + 25,
        hp: aircraftHealth.helicopter,
        shots: 12,
      });
    } else {
      Object.assign(helicopter, {
        x: craft.x,
        y: floor,
        z: craft.z,
        yaw: craft.yaw,
        shots: craft.shots,
        hp: craft.hp,
      });
    }
    if (battle.player.hp > 0) {
      const position = openPosition(
        battle,
        { x: craft.x + 4, z: craft.z },
        0,
        battle.player,
      );
      Object.assign(
        battle.player,
        position ?? { x: craft.x, y: floor, z: craft.z },
        { grounded: false, velocityY: 0, interactAt: battle.time + 0.4 },
      );
    }
  }
  craft.hp = 0;
  support.active = null;
  return true;
}

export function destroyAircraft(battle, craft, attacker) {
  leaveAir(battle, true);
  const helicopter = craft.kind === "helicopter";
  battle.emit("explosion", craft, {
    sourceId: attacker?.id,
    targetId: craft.id,
    team: craft.team,
    weapon: craft.kind,
    radius: helicopter ? 7 : 2,
  });
  battle.emit("exit", craft, {
    text: helicopter
      ? "直升机被摧毁，驾驶员已撤离"
      : "无人机被击落，正在准备替换机",
  });
}

function fireAir(battle, craft) {
  const support = battle.airSupport;
  const drone = craft.kind === "drone";
  if (
    drone
      ? support.missiles <= 0 || battle.time < support.missileReadyAt
      : craft.shots <= 0 || battle.time < craft.fireAt
  )
    return;
  const pitch = craft.pitch;
  const direction = {
    x: -Math.sin(craft.yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(craft.yaw) * Math.cos(pitch),
  };
  const range = drone ? 700 : 280;
  let distance = groundRay(craft, direction, range);
  const titanHit = battle.titan?.rayHit(craft, direction, distance);
  if (titanHit) distance = titanHit.distance;
  for (const structure of battle.siege?.structures ?? [])
    distance = Math.min(
      distance,
      structureHit(craft, direction, structure, distance),
    );
  const x = craft.x + direction.x * distance;
  const z = craft.z + direction.z * distance;
  if (distance >= range || Math.abs(x) > edge || Math.abs(z) > edge) return;
  const to = { x, y: craft.y + direction.y * distance, z };
  const origin = { x: craft.x, y: craft.y, z: craft.z };
  const life = drone ? 3.2 : 0.75;
  const weapon = drone ? "airstrike" : "rocket";
  battle.shells.push({
    id: battle.nextId(),
    ...origin,
    origin,
    to,
    sourceId: battle.player.id,
    team: battle.player.team,
    life,
    totalLife: life,
    arc: drone ? 180 : 0,
    blastRadius: drone ? 65 : 9,
    power: drone ? 235 : 144,
    weapon,
  });
  if (drone) {
    support.missiles--;
    support.missileReadyAt = battle.time + 25;
    battle.emit("airstrike", to, { text: "导弹已发射 · 预计 3 秒后命中" });
  } else {
    craft.shots--;
    craft.fireAt = battle.time + 0.6;
  }
  battle.emit("shot", origin, {
    sourceId: battle.player.id,
    team: battle.player.team,
    weapon,
    toX: x,
    toY: to.y,
    toZ: z,
  });
}

export function flyAir(battle, controls, input, actions, aim, dt) {
  const craft = battle.airSupport.active;
  if (craft.batteryUntil <= battle.time) {
    leaveAir(battle);
    battle.emit("airstrike", battle.player, { text: "无人机电量耗尽，已收回" });
    return;
  }
  const drone = craft.kind === "drone";
  const speed = drone ? 33 : 44;
  const length = Math.max(1, Math.hypot(controls.moveX, controls.moveZ));
  craft.yaw = aim.yaw;
  craft.pitch = aim.pitch;
  const nextX = clamp(
    craft.x + (controls.moveX * speed * dt) / length,
    -edge,
    edge,
  );
  const nextZ = clamp(
    craft.z + (controls.moveZ * speed * dt) / length,
    -edge,
    edge,
  );
  const radius = drone ? 0.5 : 2;
  if (!structureCollision(battle, nextX, craft.y - radius, craft.z, radius))
    craft.x = nextX;
  if (!structureCollision(battle, craft.x, craft.y - radius, nextZ, radius))
    craft.z = nextZ;
  let floor = groundUnder(craft.x, craft.z, Infinity, radius);
  for (const site of (battle.siege ?? battle.titan)?.structures ?? []) {
    if (
      site.hp > 0 &&
      distanceSquared(site, craft) < (site.radius + radius) ** 2
    )
      floor = Math.max(floor, site.y + site.height);
  }
  craft.y = clamp(
    craft.y +
      (Number(Boolean(input.ascend || actions.jump)) -
        Number(Boolean(input.crouch))) *
        18 *
        dt,
    floor + clearance(craft.kind),
    floor + (drone ? 120 : 90),
  );
  const player = battle.player;
  player.ads = false;
  player.moving = false;
  if (!drone) {
    Object.assign(player, {
      x: craft.x,
      y: craft.y - 1,
      z: craft.z,
      yaw: craft.yaw,
      pitch: craft.pitch,
      grounded: false,
      crouch: false,
    });
  }
  if (actions.shoot) fireAir(battle, craft);
}
