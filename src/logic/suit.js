import { clamp, distanceSquared } from "./config.js";
import { groundUnder, moveBody } from "./spatial.js";

export const SUIT = Object.freeze({
  kills: 3,
  assembly: 2.4,
  hp: 180,
  shots: 24,
  duration: 60,
  cooldown: 40,
  stationRange: 5.5,
  name: "霁光战衣",
});

export function beginSuit(battle, station = null) {
  const p = battle.player;
  const state = battle.suit;
  if (
    (battle.siege && !battle.options.siege.suit) ||
    (battle.titan && !battle.titan.suitAvailable()) ||
    !p.isPlayer ||
    p.hp <= 0 ||
    !p.grounded ||
    p.tankId ||
    p.facilityId ||
    battle.airSupport.active ||
    state.assembly ||
    battle.paused ||
    battle.winner
  )
    return false;
  if (battle.time < state.readyAt) {
    battle.emit("suit", p, {
      text: `战衣冷却中 · ${Math.ceil(state.readyAt - battle.time)} 秒`,
    });
    return false;
  }
  const point =
    station?.kind === "suit-station" && battle.facilities.includes(station)
      ? battle.points.find((point) => point.id === station.pointId)
      : null;
  const fromStation =
    (point?.owner === p.team ||
      ((battle.siege || battle.titan) &&
        station?.team === p.team &&
        battle.facilities.includes(station))) &&
    distanceSquared(p, station) <= SUIT.stationRange ** 2 &&
    Math.abs(station.y - p.y) < 2.8;
  if (p.kills < SUIT.kills && !fromStation) {
    battle.emit("suit", p, {
      text: `战衣召唤 ${p.kills}/${SUIT.kills} · 也可使用己方据点的变身器`,
    });
    return false;
  }
  state.assembly = {
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    startedAt: battle.time,
  };
  p.ads = p.moving = p.crouch = false;
  battle.emit("suit", p, { phase: "assembly", text: "霁光战衣 · 开始装配" });
  return true;
}

export function advanceSuitAssembly(battle) {
  const state = battle.suit;
  const assembly = state.assembly;
  if (!assembly) return false;
  if (battle.titan && !battle.titan.suitAvailable()) {
    state.assembly = null;
    return false;
  }
  if (battle.time - assembly.startedAt < SUIT.assembly) return true;
  const p = battle.player;
  battle.airSupport.active = {
    id: "suit",
    kind: "suit",
    team: p.team,
    x: assembly.x,
    y: assembly.y + 1.1,
    z: assembly.z,
    yaw: assembly.yaw,
    pitch: 0,
    maxHp: SUIT.hp,
    hp: SUIT.hp,
    shots: SUIT.shots,
    fireAt: 0,
    batteryUntil: battle.time + SUIT.duration,
    flying: false,
    thrust: 0,
    roll: 0,
  };
  state.assembly = null;
  battle.emit("suit", p, {
    phase: "locked",
    text: "霁光战衣 · 飞行与脉冲炮就绪",
  });
  return true;
}

export function flySuit(battle, motion, input, actions, aim, dt) {
  const craft = battle.airSupport.active;
  if (craft.batteryUntil <= battle.time) {
    endSuit(battle, "战衣能量耗尽，已脱离");
    return;
  }
  const p = battle.player;
  const ascent =
    Number(Boolean(input.ascend || actions.jump)) -
    Number(Boolean(input.crouch));
  const length = Math.max(1, Math.hypot(motion.moveX, motion.moveZ));
  const previousGround = groundUnder(craft.x, craft.z, p.y);
  const speed = craft.flying ? (input.sprint ? 34 : 23) : 8.7;
  p.y = clamp(p.y + ascent * 13 * dt, previousGround, previousGround + 56);
  const dx = (motion.moveX * speed * dt) / length;
  const dz = (motion.moveZ * speed * dt) / length;
  p.moving = moveBody(battle, p, dx, dz);
  const ground = groundUnder(p.x, p.z, p.y);
  p.y = clamp(p.y, ground, ground + 56);
  if (ascent <= 0 && !craft.flying && p.y - ground < 0.65) p.y = ground;
  p.grounded = p.y - ground < 0.12;
  p.velocityY = 0;
  p.yaw = aim.yaw;
  p.pitch = aim.pitch;
  p.ads = p.crouch = false;
  craft.x = p.x;
  craft.y = p.y + 1.1;
  craft.z = p.z;
  craft.yaw = aim.yaw;
  craft.pitch = aim.pitch;
  craft.flying = !p.grounded;
  craft.thrust = craft.flying ? (ascent > 0 || input.sprint ? 1 : 0.48) : 0;
  craft.roll = clamp(
    (motion.moveX * Math.cos(aim.yaw) - motion.moveZ * Math.sin(aim.yaw)) * 0.3,
    -0.3,
    0.3,
  );
}

export function endSuit(battle, text) {
  const craft = battle.airSupport.active;
  if (craft?.kind !== "suit") return false;
  battle.airSupport.active = null;
  craft.hp = 0;
  battle.suit.readyAt = battle.time + SUIT.cooldown;
  battle.player.interactAt = battle.time + 0.4;
  battle.emit("suit", battle.player, { text: text ?? "已离开战衣" });
  return true;
}

export function destroySuit(battle, craft, attacker) {
  endSuit(battle, "战衣损毁，驾驶员已脱离");
  battle.emit("explosion", craft, {
    sourceId: attacker?.id,
    targetId: craft.id,
    weapon: "suit",
    team: craft.team,
    radius: 3,
  });
}
