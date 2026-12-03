import { normalizeTitanOptions } from "./logic/titan.js";
import { SIEGE_DEFAULTS } from "./logic/siege-layout.js";

export const weapons = {
  rifle: "突击步枪",
  smg: "冲锋枪",
  sniper: "狙击步枪",
  lmg: "轻机枪",
  shotgun: "霰弹枪",
  pistol: "手枪",
};
type SiegeSettings = {
  -readonly [
    K in keyof typeof SIEGE_DEFAULTS
  ]: (typeof SIEGE_DEFAULTS)[K] extends number ? number : boolean;
};
export const siegeDefaults: SiegeSettings = { ...SIEGE_DEFAULTS };
export const defaults = {
  map: "frontier",
  suitPaint: "team",
  team: "blue",
  blue: 30,
  red: 30,
  mode: "timed",
  siege: siegeDefaults,
  titan: normalizeTitanOptions(),
  duration: 600,
  difficulty: "normal",
  respawn: 5,
  tanks: true,
  mortar: true,
  overtime: false,
  friendlyFire: false,
  commanderPause: false,
  weapon: "rifle",
  seed: 1947,
  spawn: "hq",
  owners: ["blue", "blue", "neutral", "red", "red"],
};
export const keyDefaults = {
  forward: "KeyW",
  back: "KeyS",
  left: "KeyA",
  right: "KeyD",
  sprint: "ShiftLeft",
  jump: "Space",
  crouch: "ControlLeft",
  reload: "KeyR",
  interact: "KeyE",
  grenade: "KeyG",
  drop: "KeyX",
  map: "KeyM",
  score: "Tab",
  primary: "Digit1",
  secondary: "Digit2",
  supply: "KeyB",
  camera: "KeyC",
  suit: "KeyV",
  commander: "KeyK",
  growth: "KeyU",
};
export const keyNames = {
  forward: "前进",
  back: "后退",
  left: "左移",
  right: "右移",
  sprint: "奔跑",
  jump: "跳跃",
  crouch: "蹲伏",
  reload: "换弹",
  interact: "交互 / 进出载具",
  grenade: "手雷",
  drop: "丢弃武器",
  map: "战场地图",
  score: "战绩面板",
  primary: "主武器",
  secondary: "副武器",
  supply: "补给站配装",
  camera: "切换第一 / 第三人称",
  suit: "召唤霁光战衣",
  commander: "切换指挥官模式",
  growth: "选择水晶战强化",
};
export const prefDefaults = {
  sensitivity: 1,
  fov: 76,
  volume: 65,
  sfx: 80,
  music: 55,
  shake: 60,
  quality: "medium",
  shadow: "medium",
  distance: 850,
  scale: 1,
  fps: false,
  keys: keyDefaults,
};
export function read<T>(key: string, fallback: T): T {
  try {
    const value = JSON.parse(
      localStorage.getItem("frontline.v1." + key) || "null",
    );
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem("frontline.v1." + key, JSON.stringify(value));
  } catch {
    /* Storage may be unavailable in private sessions. */
  }
}
export const teamName = (key: string) =>
  key === "blue" ? "蓝军" : key === "red" ? "红军" : "中立";
export const clock = (seconds: number) =>
  Math.floor(Math.max(0, seconds) / 60)
    .toString()
    .padStart(2, "0") +
  ":" +
  Math.floor(Math.max(0, seconds) % 60)
    .toString()
    .padStart(2, "0");
export const keyLabel = (code: string) =>
  code
    .replace(/^Key|^Digit/, "")
    .replace("Left", "")
    .replace("Control", "Ctrl");
export const escapeText = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
