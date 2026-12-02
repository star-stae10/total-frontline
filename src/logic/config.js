export const WEAPONS = Object.freeze({
  rifle: {
    name: "突击步枪",
    damage: 30,
    interval: 0.145,
    magazine: 30,
    reserve: 120,
    reload: 1.7,
    range: 155,
    recoil: 0.011,
    spread: 0.014,
    zoom: 1.4,
    mobility: 1,
    automatic: true,
    pellets: 1,
  },
  smg: {
    name: "冲锋枪",
    damage: 20,
    interval: 0.09,
    magazine: 32,
    reserve: 128,
    reload: 1.35,
    range: 90,
    recoil: 0.007,
    spread: 0.023,
    zoom: 1.25,
    mobility: 1.1,
    automatic: true,
    pellets: 1,
  },
  sniper: {
    name: "狙击步枪",
    damage: 88,
    interval: 0.98,
    magazine: 5,
    reserve: 25,
    reload: 2.4,
    range: 340,
    recoil: 0.047,
    spread: 0.012,
    zoom: 3.3,
    mobility: 0.88,
    automatic: false,
    pellets: 1,
  },
  lmg: {
    name: "轻机枪",
    damage: 25,
    interval: 0.118,
    magazine: 60,
    reserve: 180,
    reload: 3.2,
    range: 150,
    recoil: 0.017,
    spread: 0.022,
    zoom: 1.4,
    mobility: 0.81,
    automatic: true,
    pellets: 1,
  },
  shotgun: {
    name: "霰弹枪",
    damage: 15,
    interval: 0.72,
    magazine: 7,
    reserve: 28,
    reload: 2.25,
    range: 52,
    recoil: 0.035,
    spread: 0.075,
    zoom: 1.23,
    mobility: 0.96,
    automatic: false,
    pellets: 9,
  },
  pistol: {
    name: "手枪",
    damage: 23,
    interval: 0.24,
    magazine: 12,
    reserve: 48,
    reload: 1.25,
    range: 90,
    recoil: 0.014,
    spread: 0.02,
    zoom: 1.22,
    mobility: 1.12,
    automatic: false,
    pellets: 1,
  },
  mounted: {
    name: "固定机枪",
    damage: 31,
    interval: 0.092,
    magazine: 90,
    reserve: 270,
    reload: 2.8,
    range: 200,
    recoil: 0.006,
    spread: 0.012,
    zoom: 1.5,
    mobility: 0,
    automatic: true,
    pellets: 1,
  },
  mortar: {
    name: "固定迫击炮",
    damage: 126,
    interval: 2.9,
    magazine: 1,
    reserve: 7,
    reload: 2.5,
    range: 145,
    recoil: 0.065,
    spread: 0.016,
    zoom: 1,
    mobility: 0,
    automatic: false,
    pellets: 1,
  },
});

export const LOADOUTS = Object.keys(WEAPONS).filter(
  (key) => WEAPONS[key].mobility > 0,
);
export const TEAMS = ["blue", "red"];
export const STEP = 1 / 60;
export const CAPTURE_RATE = 0.14;
export const TANK = {
  hp: 300,
  ammo: 12,
  radius: 2.55,
  speed: 14,
  reload: 2.35,
  range: 230,
  blast: 10.5,
  damage: 155,
  respawn: 24,
};
export const AI = {
  easy: {
    thought: 0.52,
    sight: 105,
    accuracy: 0.034,
    interval: 1.39,
    approach: 0.59,
    playerSight: 0.4,
    playerReaction: 1.35,
    playerAccuracy: 2.5,
    playerDamage: 0.36,
    playerBurst: 2,
    playerReaim: 1.3,
  },
  normal: {
    thought: 0.38,
    sight: 130,
    accuracy: 0.024,
    interval: 1.14,
    approach: 0.66,
    playerSight: 0.5,
    playerReaction: 0.95,
    playerAccuracy: 1.9,
    playerDamage: 0.52,
    playerBurst: 3,
    playerReaim: 1.0,
  },
  hard: {
    thought: 0.28,
    sight: 148,
    accuracy: 0.019,
    interval: 0.96,
    approach: 0.78,
    playerSight: 0.62,
    playerReaction: 0.55,
    playerAccuracy: 1.3,
    playerDamage: 0.72,
    playerBurst: 5,
    playerReaim: 0.7,
  },
};

export const otherTeam = (team) => (team === "blue" ? "red" : "blue");
export const teamSign = (team) => (team === "blue" ? 1 : -1);
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const eyeHeight = (soldier) => (soldier.crouch ? 1.04 : 1.62);
export const aimYaw = (dx, dz) => Math.atan2(-dx, -dz);
export const angleDifference = (target, actual) =>
  Math.atan2(Math.sin(target - actual), Math.cos(target - actual));

export function randomSource(seed) {
  let state = 2166136261;
  for (const char of String(seed))
    state = Math.imul(state ^ char.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function magazine(key) {
  return {
    key,
    ammo: WEAPONS[key].magazine,
    reserve: WEAPONS[key].reserve,
    reload: 0,
    cooldown: 0,
  };
}
