import {
  AI,
  TANK,
  WEAPONS,
  aimYaw,
  clamp,
  distanceSquared,
  eyeHeight,
} from "./config.js";
import {
  aircraftHit,
  groundRay,
  heightAt,
  lineOfSight,
  soldierHit,
  structureHit,
  tankHit,
} from "./spatial.js";
import { reinforcementDelay } from "./rules.js";
import { destroyAircraft, leaveAir } from "./air.js";
import { destroySuit } from "./suit.js";
import { isStructure, structureAimHeight } from "./siege.js";

function playerVehicle(battle) {
  const air = battle.airSupport.active;
  if (air && air.kind !== "drone") return air;
  return battle.tanks.find((tank) => tank.id === battle.player.tankId);
}

export function isPlayerControlled(battle, target) {
  const player = battle.player;
  return (
    player.isPlayer &&
    (target === player ||
      target.driverId === player.id ||
      target === battle.airSupport.active)
  );
}

export function damage(
  battle,
  target,
  amount,
  attacker,
  weapon = "unknown",
  part,
) {
  if (!target || target.hp <= 0 || amount <= 0 || battle.winner) return false;
  if (target.kind === "titan" || target.kind === "titan-site")
    return (
      battle.titan?.damage(target, amount, attacker, weapon, part) ?? false
    );
  if (target.isPlayer) target = playerVehicle(battle) ?? target;
  if (attacker?.isPlayer && battle.growth) amount *= battle.growth.damage;
  if (isStructure(target)) {
    if (attacker?.isPlayer && battle.growth) amount *= battle.growth.building;
    return battle.siege?.strike(target, amount, attacker, weapon) ?? false;
  }
  if (battle.growth && isPlayerControlled(battle, target))
    amount *= battle.growth.armor;
  if (
    attacker &&
    attacker !== target &&
    attacker.team === target.team &&
    !battle.options.friendlyFire
  )
    return false;
  if ((target.protectedUntil ?? 0) > battle.time && attacker !== target)
    return false;
  const enemyAttack = attacker && attacker.team !== target.team;
  if (
    weapon !== "unknown" &&
    enemyAttack &&
    !attacker.isPlayer &&
    target.isPlayer
  ) {
    const protection = AI[battle.options.difficulty].playerDamage;
    // A tank shell can apply both impact damage and splash damage.
    amount *= weapon === "tank" ? protection * 0.65 : protection;
  }
  const received = Math.min(amount, target.hp);
  target.hp -= received;
  if (
    attacker &&
    attacker !== target &&
    attacker.team !== target.team &&
    "deaths" in target
  ) {
    const record = target.damageSources.get(attacker.id);
    target.damageSources.set(attacker.id, {
      amount: received + (record?.amount ?? 0),
      time: battle.time,
    });
  }
  battle.emit("hit", target, {
    sourceId: attacker?.id,
    targetId: target.id,
    amount: Math.round(received),
    team: attacker?.team,
    weapon,
    down: target.hp === 0,
  });
  if (target.hp > 0) return true;

  if ("deaths" in target) {
    target.deaths++;
    battle.teamStats[target.team].deaths++;
    target.respawnAt = battle.time + reinforcementDelay(battle, target);
    if (target.siegeLane) target.siegeRemoveAt = battle.time + 4.5;
    if (target.isPlayer) {
      battle.suit.assembly = null;
      leaveAir(battle, true);
    }
    if (target.tankId) battle.leaveTank(target, false);
    if (target.facilityId) battle.leaveFacility(target);
    if (target.slots[0]) battle.placeDrop(target, target.slots[0], false);
    target.velocityY = 0;
    target.target = null;
    const enemyKill =
      attacker && attacker !== target && attacker.team !== target.team;
    if (enemyKill) {
      if ("kills" in attacker) attacker.kills++;
      battle.teamStats[attacker.team].kills++;
    }
    for (const [id, source] of target.damageSources) {
      if (
        id === attacker?.id ||
        source.amount < 18 ||
        battle.time - source.time > 12
      )
        continue;
      const helper = battle.soldierById.get(id);
      if (helper) {
        helper.assists++;
        battle.teamStats[helper.team].assists++;
      }
    }
    target.damageSources.clear();
    battle.emit("kill", target, {
      sourceId: attacker?.id,
      targetId: target.id,
      team: attacker?.team,
      weapon,
      confirmed: Boolean(enemyKill),
      targetName: target.name,
      text:
        attacker && attacker !== target
          ? `${attacker.name} 击倒了 ${target.name}`
          : `${target.name} 阵亡`,
    });
  } else if (target.kind === "suit") {
    destroySuit(battle, target, attacker);
  } else if (target.kind === "helicopter" || target.kind === "drone") {
    destroyAircraft(battle, target, attacker);
  } else {
    battle.destroyTank(target, attacker);
  }
  return true;
}

export function updateWeapons(soldier, dt) {
  for (const slot of soldier.slots) updateMagazine(slot, dt);
  if (soldier.mountedSlot) updateMagazine(soldier.mountedSlot, dt);
  soldier.kick = Math.max(0, soldier.kick - dt * 0.11);
}

function updateMagazine(slot, dt) {
  if (!slot) return;
  if (slot.cooldown) slot.cooldown = Math.max(0, slot.cooldown - dt);
  if (!slot.reload) return;
  slot.reload = Math.max(0, slot.reload - dt);
  if (slot.reload) return;
  const refill = Math.min(WEAPONS[slot.key].magazine - slot.ammo, slot.reserve);
  slot.ammo += refill;
  slot.reserve -= refill;
}

export function startReload(battle, soldier) {
  const slot = soldier.currentSlot;
  if (
    !slot ||
    slot.reload > 0 ||
    slot.ammo >= WEAPONS[slot.key].magazine ||
    slot.reserve <= 0
  )
    return false;
  slot.reload =
    WEAPONS[slot.key].reload *
    (soldier.isPlayer ? (battle.growth?.reload ?? 1) : 1);
  battle.emit("reload", soldier, {
    sourceId: soldier.id,
    team: soldier.team,
    weapon: slot.key,
  });
  return true;
}

function directionAt(yaw, pitch) {
  const horizontal = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * horizontal,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * horizontal,
  };
}

function projectileHit(battle, origin, direction, range, shooterId, tankId) {
  let limit = groundRay(origin, direction, range);
  let victim;
  let head = false;
  let part;
  const air = battle.airSupport.active;
  const titanHit = battle.titan?.rayHit(origin, direction, limit);
  if (titanHit && titanHit.distance < limit) {
    limit = titanHit.distance;
    victim = titanHit.target;
    part = titanHit.part;
  }
  if (battle.siege) {
    for (const site of battle.siege.structures) {
      const hit = structureHit(origin, direction, site, limit);
      if (hit >= limit) continue;
      limit = hit;
      victim = site;
      part = undefined;
    }
  }
  for (const target of battle.soldiers) {
    if (
      target.id === shooterId ||
      (battle.titan &&
        !battle.options.friendlyFire &&
        target.team === "blue") ||
      target.hp <= 0 ||
      target.tankId ||
      (target.isPlayer && air && air.kind !== "drone")
    )
      continue;
    const bounds = soldierHit(origin, direction, target, limit);
    if (bounds.distance < limit) {
      limit = bounds.distance;
      victim = target;
      head = bounds.head;
      part = undefined;
    }
  }
  for (const tank of battle.tanks) {
    if (tank.id === tankId || tank.hp <= 0) continue;
    const hit = tankHit(origin, direction, tank, limit);
    if (hit < limit) {
      limit = hit;
      victim = tank;
      head = false;
      part = undefined;
    }
  }
  if (air && battle.player.id !== shooterId) {
    const hit = aircraftHit(origin, direction, air, limit);
    if (hit < limit) {
      limit = hit;
      victim = air;
      head = false;
      part = undefined;
    }
  }
  return {
    x: origin.x + direction.x * limit,
    y: origin.y + direction.y * limit,
    z: origin.z + direction.z * limit,
    victim,
    head,
    part,
    distance: limit,
  };
}

export function shootSuit(battle, craft) {
  if (craft.shots <= 0 || craft.fireAt > battle.time) return;
  const player = battle.player;
  const origin = { x: craft.x, y: craft.y + 0.49, z: craft.z };
  const range = 135;
  const trace = projectileHit(
    battle,
    origin,
    directionAt(craft.yaw, craft.pitch),
    range,
    player.id,
  );
  craft.shots--;
  craft.fireAt = battle.time + 0.32;
  craft.shotAt = battle.time;
  battle.emit("shot", origin, {
    sourceId: player.id,
    team: player.team,
    weapon: "suit-pulse",
    impact: trace.distance < range,
    toX: trace.x,
    toY: trace.y,
    toZ: trace.z,
  });
  damage(battle, trace.victim, 46, player, "suit-pulse", trace.part);
}

export function shootSoldier(battle, soldier) {
  const slot = soldier.currentSlot;
  if (!slot || slot.reload > 0 || slot.cooldown > 0) return false;
  const weapon = WEAPONS[slot.key];
  if (slot.ammo <= 0) {
    slot.cooldown = 0.28;
    battle.emit("empty", soldier, {
      sourceId: soldier.id,
      team: soldier.team,
      weapon: slot.key,
    });
    return false;
  }
  slot.ammo--;
  slot.cooldown =
    weapon.interval *
    (soldier.isPlayer ? 1 : AI[battle.options.difficulty].interval);
  soldier.protectedUntil = 0;
  const origin = {
    x: soldier.x,
    y: soldier.y + eyeHeight(soldier),
    z: soldier.z,
  };
  if (slot.key === "mortar") {
    fireMortar(battle, soldier, origin, weapon);
    return true;
  }
  const stance = soldier.crouch ? 0.75 : 1;
  const movement = soldier.isPlayer && soldier.moving && !soldier.ads ? 1.2 : 1;
  const spread = weapon.spread * (soldier.ads ? 0.23 : 1) * stance * movement;
  const inaccuracy = soldier.isPlayer
    ? 0
    : AI[battle.options.difficulty].accuracy *
      (soldier.crouch ? 0.7 : 1) *
      (soldier.target && isPlayerControlled(battle, soldier.target)
        ? AI[battle.options.difficulty].playerAccuracy
        : 1);
  const jitter = () => battle.random() + battle.random() - 1;
  const yaw = soldier.yaw + jitter() * inaccuracy;
  const pitch = soldier.pitch + jitter() * inaccuracy;
  const to = new Map();
  let trace;
  for (let i = 0; i < weapon.pellets; i++) {
    const direction = directionAt(
      yaw + jitter() * spread,
      pitch + jitter() * spread + soldier.kick * 0.42,
    );
    const hit = projectileHit(
      battle,
      origin,
      direction,
      weapon.range,
      soldier.id,
    );
    trace ??= hit;
    if (!hit.victim) continue;
    const falloff = clamp(1.15 - hit.distance / weapon.range, 0.25, 1);
    const amount =
      weapon.damage *
      falloff *
      (hit.head ? 1.52 : 1) *
      ("deaths" in hit.victim ||
      isStructure(hit.victim) ||
      hit.victim.kind === "titan" ||
      hit.victim.kind === "titan-site"
        ? 1
        : hit.victim.kind
          ? 0.65
          : 0.095);
    const key = hit.part ? hit.victim.id + ":" + hit.part : hit.victim;
    const total = to.get(key);
    if (total) total.amount += amount;
    else to.set(key, { victim: hit.victim, amount, part: hit.part });
  }
  soldier.kick = Math.min(
    0.088,
    soldier.kick + weapon.recoil * (soldier.ads ? 0.64 : 1),
  );
  battle.emit("shot", origin, {
    sourceId: soldier.id,
    team: soldier.team,
    weapon: slot.key,
    toX: trace.x,
    toY: trace.y,
    toZ: trace.z,
  });
  soldier.shotAt = battle.time;
  for (const { victim, amount, part } of to.values())
    damage(battle, victim, amount, soldier, slot.key, part);
  return true;
}

export function face(soldier, target) {
  const dx = target.x - soldier.x;
  const dz = target.z - soldier.z;
  const y =
    "deaths" in target
      ? target.y + (target.crouch ? 0.86 : 1.37)
      : target.kind === "titan"
        ? target.y + target.height * 0.59
        : isStructure(target)
          ? structureAimHeight(target)
          : target.y + (target.kind ? 0 : 1.2);
  soldier.yaw = aimYaw(dx, dz);
  soldier.pitch = Math.atan2(
    y - (soldier.y + eyeHeight(soldier)),
    Math.hypot(dx, dz),
  );
}

export function shootTank(battle, tank, soldier) {
  if (tank.reloading > 0) return false;
  if (tank.ammo <= 0) {
    tank.reloading = 0.35;
    battle.emit("empty", tank, {
      sourceId: soldier.id,
      team: soldier.team,
      weapon: "tank",
    });
    return false;
  }
  const direction = directionAt(tank.turretYaw, tank.pitch);
  const origin = { x: tank.x, y: tank.y + 2.2, z: tank.z };
  tank.ammo--;
  tank.reloading = TANK.reload;
  tank.supplyAt = Math.max(tank.supplyAt, battle.time + 3);
  const hit = projectileHit(
    battle,
    origin,
    direction,
    TANK.range,
    soldier.id,
    tank.id,
  );
  battle.emit("shot", origin, {
    sourceId: soldier.id,
    team: soldier.team,
    weapon: "tank",
    toX: hit.x,
    toY: hit.y,
    toZ: hit.z,
  });
  soldier.shotAt = battle.time;
  const speed = 155;
  battle.shells.push({
    id: battle.nextId(),
    ...origin,
    to: hit,
    team: soldier.team,
    sourceId: soldier.id,
    weapon: "tank",
    vx: direction.x * speed,
    vy: direction.y * speed,
    vz: direction.z * speed,
    life: hit.distance / speed,
  });
  return true;
}

function fireMortar(battle, soldier, origin, weapon) {
  const elevation = clamp((soldier.pitch + 0.15) / 0.9, 0, 1);
  const distance = 24 + (weapon.range - 24) * elevation;
  const direction = directionAt(soldier.yaw, 0);
  const x = origin.x + direction.x * distance;
  const z = origin.z + direction.z * distance;
  const landing = { x, z, y: heightAt(x, z) + 0.15 };
  const life = 1.65 + elevation * 1.15;
  soldier.shotAt = battle.time;
  soldier.kick = weapon.recoil;
  battle.shells.push({
    id: battle.nextId(),
    ...origin,
    origin,
    to: landing,
    sourceId: soldier.id,
    team: soldier.team,
    life,
    totalLife: life,
    weapon: "mortar",
  });
  battle.emit("shot", origin, {
    sourceId: soldier.id,
    team: soldier.team,
    weapon: "mortar",
    toX: x,
    toY: landing.y,
    toZ: z,
  });
}

export function throwGrenade(battle, soldier) {
  if (soldier.grenades <= 0 || soldier.facilityId || soldier.tankId)
    return false;
  const direction = directionAt(
    soldier.yaw,
    clamp(soldier.pitch * 0.62 + 0.3, -0.28, 0.91),
  );
  soldier.protectedUntil = 0;
  soldier.grenades--;
  const grenade = {
    id: battle.nextId(),
    x: soldier.x + direction.x * 0.55,
    y: soldier.y + eyeHeight(soldier),
    z: soldier.z + direction.z * 0.55,
    team: soldier.team,
    sourceId: soldier.id,
    life: 2.25,
    vx: direction.x * 17,
    vy: direction.y * 17,
    vz: direction.z * 17,
  };
  battle.grenades.push(grenade);
  battle.emit("grenade", grenade, {
    sourceId: soldier.id,
    team: soldier.team,
    weapon: "grenade",
  });
  return true;
}

export function blast(
  battle,
  origin,
  radius,
  power,
  attacker,
  weapon,
  shielded = playerVehicle(battle),
) {
  battle.emit("explosion", origin, {
    sourceId: attacker?.id,
    team: attacker?.team,
    weapon,
    radius,
  });
  const start = {
    x: origin.x,
    y: Math.max(origin.y, heightAt(origin.x, origin.z) + 0.3),
    z: origin.z,
  };
  const air = battle.airSupport.active;
  const targets = [...battle.soldiers, ...battle.tanks];
  if (air) targets.push(air);
  if (battle.siege) targets.push(...battle.siege.structures);
  if (battle.titan) targets.push(battle.titan.boss, ...battle.titan.structures);
  for (const target of targets) {
    if (target.hp <= 0 || target.tankId || (target.isPlayer && shielded))
      continue;
    const position = {
      x: target.x,
      y: target.y + (target.kind ? 0 : 0.82),
      z: target.z,
    };
    if (
      isStructure(target) ||
      target.kind === "titan" ||
      target.kind === "titan-site"
    ) {
      const dx = start.x - target.x;
      const dz = start.z - target.z;
      const spread = Math.hypot(dx, dz);
      const edge = Math.min(1, target.radius / Math.max(spread, 0.001));
      position.x += dx * edge;
      position.z += dz * edge;
      position.y = clamp(start.y, target.y + 0.25, target.y + target.height);
    }
    const distance = Math.hypot(
      start.x - position.x,
      start.y - position.y,
      start.z - position.z,
    );
    if (distance >= radius) continue;
    const falloff = 1 - (distance / radius) ** 1.55;
    const cover = distance < 0.5 || lineOfSight(start, position) ? 1 : 0.22;
    damage(battle, target, power * falloff * cover, attacker, weapon);
  }
}

export function updateProjectiles(battle, dt) {
  for (let i = battle.grenades.length - 1; i >= 0; i--) {
    const grenade = battle.grenades[i];
    const speed = Math.hypot(grenade.vx, grenade.vy, grenade.vz);
    if (speed > 0.05) {
      const direction = {
        x: grenade.vx / speed,
        y: grenade.vy / speed,
        z: grenade.vz / speed,
      };
      const length = speed * dt;
      let travel = groundRay(grenade, direction, length);
      if (battle.siege) {
        for (const site of battle.siege.structures) {
          const hit = structureHit(grenade, direction, site, travel);
          if (hit < travel) travel = Math.max(0, hit - 0.025);
        }
      }
      grenade.x += direction.x * travel;
      grenade.y += direction.y * travel;
      grenade.z += direction.z * travel;
      if (
        travel < length - 0.0001 ||
        grenade.y <= heightAt(grenade.x, grenade.z) + 0.04
      ) {
        grenade.y = Math.max(grenade.y, heightAt(grenade.x, grenade.z) + 0.055);
        grenade.vx *= 0.36;
        grenade.vz *= 0.36;
        grenade.vy = Math.abs(grenade.vy) * 0.38;
        if (grenade.vy < 0.22) grenade.vy = 0;
      }
      grenade.vy -= 13.6 * dt;
    }
    grenade.life -= dt;
    if (grenade.life <= 0) {
      blast(
        battle,
        grenade,
        8.2,
        133,
        battle.soldierById.get(grenade.sourceId),
        "grenade",
      );
      battle.grenades.splice(i, 1);
    }
  }
  for (let i = battle.shells.length - 1; i >= 0; i--) {
    const shell = battle.shells[i];
    if (shell.totalLife !== undefined) {
      shell.life -= dt;
      const t = clamp(1 - shell.life / shell.totalLife, 0, 1);
      shell.x = shell.origin.x + (shell.to.x - shell.origin.x) * t;
      shell.z = shell.origin.z + (shell.to.z - shell.origin.z) * t;
      shell.y =
        shell.origin.y +
        (shell.to.y - shell.origin.y) * t +
        (shell.arc ?? 90) * t * (1 - t);
      if (shell.life <= 0) {
        blast(
          battle,
          shell.to,
          shell.blastRadius ?? 13.5,
          shell.power ?? WEAPONS.mortar.damage,
          battle.soldierById.get(shell.sourceId),
          shell.weapon,
        );
        battle.shells.splice(i, 1);
      }
      continue;
    }
    shell.x += shell.vx * dt;
    shell.y += shell.vy * dt;
    shell.z += shell.vz * dt;
    shell.life -= dt;
    if (shell.life <= 0) {
      const attacker = battle.soldierById.get(shell.sourceId);
      const shielded = playerVehicle(battle);
      if (
        shell.to.victim &&
        (isStructure(shell.to.victim) ||
          shell.to.victim.kind === "titan" ||
          shell.to.victim.kind === "titan-site" ||
          distanceSquared(shell.to, shell.to.victim) < 3 ** 2)
      ) {
        damage(battle, shell.to.victim, 132, attacker, "tank", shell.to.part);
      }
      blast(
        battle,
        shell.to,
        TANK.blast,
        TANK.damage,
        attacker,
        "tank",
        shielded,
      );
      battle.shells.splice(i, 1);
    }
  }
}
