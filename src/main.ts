import "./style.css";
import "./briefing-scene.css";
import "./siege-briefing.css";
import "./commander.css";
import "./siege.css";
import "./titan.css";
import { CommanderUI } from "./commander";
import { View } from "./world.js";
import { Battle, WEAPONS } from "./sim.js";
import { getMap, heightAt, selectMap } from "./map.js";
import { aimYaw } from "./logic/config.js";
import { SUIT } from "./logic/suit.js";
import { suitPaintId } from "./suit-paint.js";
import { Controls } from "./controls";
import { Sound } from "./sound";
import { siegeBriefing } from "./siege-briefing";
import { hud, refreshHud, flags, el, scoreboard } from "./hud";
import * as menu from "./menu";
import {
  clock,
  defaults,
  escapeText as esc,
  keyLabel,
  prefDefaults,
  read,
  save,
  siegeDefaults,
  teamName,
  weapons,
} from "./preferences";
import { normalizeTitanOptions } from "./logic/titan.js";
import { titanChecks, titanNumbers, titanSummary } from "./titan-ui";
import { drawMap } from "./cartography";
const root = el("interface"),
  canvas = el("world") as HTMLCanvasElement,
  sound = new Sound();
let options = { ...defaults, ...read("setup", defaults) },
  prefs = { ...prefDefaults, ...read("settings", prefDefaults) };
options.siege = { ...siegeDefaults, ...options.siege };
options.titan = normalizeTitanOptions(options.titan);
const savedKeys = prefs.keys;
prefs.keys = { ...prefDefaults.keys, ...savedKeys };
for (const action of ["commander", "growth"] as const) {
  if (Object.hasOwn(savedKeys, action)) continue;
  const used = new Set(
    Object.entries(prefs.keys)
      .filter(([key]) => key !== action)
      .map(([, code]) => code),
  );
  prefs.keys[action] =
    [prefs.keys[action], "KeyJ", "KeyL", "KeyI", "KeyH", "KeyN", "F8"].find(
      (key) => !used.has(key),
    ) ?? prefs.keys[action];
}

let sim: any = null,
  view: any,
  screen = "home",
  over = "",
  mapOpen = false,
  thirdPerson = false,
  scoreHeld = false,
  back = "home",
  binding = "",
  draft = { ...prefs.keys };
let lastEvent = 0,
  hit = 0,
  hurt = 0,
  lastHp = 100,
  feed: { text: string; time: number }[] = [],
  lastHud = 0,
  stepAudio = 0,
  acc = 0,
  fps = 60,
  lastFrame = 0,
  lastMenuFrame = 0,
  debug = false,
  frames = 0,
  fpsStarted = 0;
let respawnSignature = "",
  noticeTimer = 0,
  openingEndsAt = 0,
  lastKillAt = -Infinity,
  killStreak = 0,
  killFeedbackUntil = 0;
let commander: CommanderUI | null = null;
let overviewIntel: CommanderUI["map"]["intel"] | undefined;
let overview = { x: 0, z: 0, height: 1050 };
let lastOverviewFrame = 0;
let overviewBlend = 0;
let siegeEndsAt = 0;
let titanClose = false;
let titanShake = 0;

const openingDuration = 12000;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const controls = new Controls(
  canvas,
  () => prefs,
  () => screen === "battle",
  () => !over,
  command,
  () => sim?.titan?.options.role,
);
if (controls.touch.enabled && !read("settings", null))
  prefs = {
    ...prefs,
    quality: "low",
    shadow: "off",
    scale: 0.8,
    distance: 540,
  };
function notify(s: string) {
  el("notice").textContent = s;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (el("notice").textContent = ""), 3000);
}
function unlock() {
  controls.clear();
  if (document.pointerLockElement) document.exitPointerLock();
}
function updateMusic() {
  const scene = document.hidden
    ? "off"
    : screen === "battle" || (screen === "commander" && !sim?.paused)
      ? "battle"
      : screen === "opening" || screen === "opening-ready"
        ? sim?.siege
          ? screen === "opening"
            ? "siege-briefing"
            : "off"
          : "briefing"
        : "off";
  sound.setMusic(scene, (prefs.volume * prefs.music) / 10000);
}
function applyPrefs() {
  sound.gain = (prefs.volume * prefs.sfx) / 10000;
  view?.setQuality?.({ ...prefs, renderDistance: prefs.distance });
  updateMusic();
}
function show(s: string) {
  screen = s;
  updateMusic();
  over = "";
  mapOpen = false;
  scoreHeld = false;
  binding = "";
  commander = null;
  root.className =
    s === "battle" ? "" : s === "commander" ? "commanding" : "menu";
  if (s !== "battle") unlock();
  controls.touch.sync("", Boolean(sim?.airSupport.active));
  switch (s) {
    case "home":
      sim = null;
      root.innerHTML = menu.home(options.map);
      drawMap(el("overview") as HTMLCanvasElement, null);
      break;
    case "setup":
    case "setup-siege":
    case "setup-titan":
      root.innerHTML = menu.setup(
        s === "setup"
          ? options
          : { ...options, mode: s === "setup-titan" ? "titan" : "siege" },
      );
      break;
    case "settings":
      draft = { ...prefs.keys };
      root.innerHTML = menu.settings(prefs, back);
      break;
    case "guide":
      root.innerHTML = menu.guide(prefs);
      break;
    case "armory":
      root.innerHTML = menu.armory();
      break;
    case "history":
      root.innerHTML = menu.history(read("history", []), read("totals", {}));
      break;
    case "opening":
      root.innerHTML = sim.siege
        ? siegeBriefing(sim.options.map, sim.player.team, sim.options.siege)
        : menu.openingBriefing(
            sim.options.map,
            sim.player.team,
            sim.titan?.options.role,
            sim.titan?.options.type,
          );
      break;
    case "commander":
      commander = new CommanderUI(
        root,
        sim,
        keyLabel(prefs.keys.commander),
        (success) => sound.play(success ? "capture" : "reload", 0.62),
      );
      break;
    case "battle":
      root.innerHTML = hud(
        keyLabel(prefs.keys.commander),
        Boolean(sim.siege),
        sim.growth ? keyLabel(prefs.keys.growth) : "",
        sim.titan?.options.role,
      );
      lastHud = -1;
      break;
    case "briefing":
      root.innerHTML = menu.briefing(
        sim.options.map,
        sim.player.team,
        Boolean(sim.siege),
        sim.titan?.options.type,
      );
      break;
    case "pause":
      root.innerHTML = menu.panel(
        "SIMULATION PAUSED",
        "战役暂停",
        `<p>${sim.layout.name}　·　${teamName(sim.player.team)}　·　已进行 ${clock(sim.elapsed)}</p><div class="pausebuttons">${menu.button("resume", "继续战斗 →", "primary")}${sim.titan ? "" : menu.button("commander", "战场指挥官", "secondary")}${menu.button("briefing", "战地简报", "secondary")}${menu.button("settings", "游戏设置", "secondary")}${menu.button("abandon", "结束本局并返回", "secondary")}</div>`,
        "resume",
      );
      break;
    case "abandon":
      root.innerHTML = menu.panel(
        "END SORTIE",
        "离开本局？",
        `<p>当前战役进度将结束。</p>${menu.button("home", "离开战场", "primary")}`,
        "pause",
      );
      break;
    case "dead":
      respawnSignature = "";
      root.innerHTML = menu.panel(
        "REDEPLOYMENT",
        "等待重新部署",
        `<canvas class="respmap" id="deathmap" width="410" height="410"></canvas><form id="respawn"><div class="formgrid"><label>出生位置<select id="spawn" name="spawn"></select></label><label>重新配装<select name="weapon">${Object.entries(
          weapons,
        )
          .map(
            ([v, n]) =>
              `<option value="${v}" ${v === options.weapon ? "selected" : ""}>${n}</option>`,
          )
          .join(
            "",
          )}</select></label></div><div class="checks"><span class="deathtime" id="cooldown"></span><button class="primary" id="respawnButton">重新部署 →</button></div></form>`,
        "pause",
      );
      updateDeath();
      break;
    case "supply":
      root.innerHTML = menu.panel(
        "FIELD SUPPLY",
        "补给站配装",
        `<div class="choices">${Object.entries(weapons)
          .map(([k, n]) => menu.button("equip-" + k, n, "choice"))
          .join("")}</div>`,
        "resume",
      );
      break;
    case "siege-upgrade":
      root.innerHTML = menu.siegeUpgrade(sim.growth);
      break;
    case "siege-ending":
      root.innerHTML = `<div class="siege-ending" role="status">${teamName(sim.winner === "blue" ? "red" : "blue")}水晶已粉碎</div>`;
      break;
    case "titan-ending":
      root.innerHTML = `<div class="siege-ending" role="status">${esc(sim.titan.boss.name)} ${sim.titan.options.type === "riftback" ? "已倒下" : "已击毁"}</div>`;
      break;
    case "result": {
      if (sim.titan) {
        root.innerHTML = menu.panel(
          "TITAN WAR",
          sim.winner === "blue"
            ? "人类军团获胜"
            : esc(sim.titan.boss.name) + "获胜",
          `${titanSummary(sim)}<div class="actions">${menu.button("deploy", "再次部署 →", "primary")}${menu.button("setup-titan", "更换角色或配置", "secondary")}</div>`,
        );
        break;
      }
      const p = sim.player;
      const resultText = sim.siege
        ? sim.winner === "draw"
          ? "双方水晶生命比例与剩余防御塔数相同"
          : sim.siege.resultReason === "crystal"
            ? teamName(sim.winner) + "摧毁了敌方基地水晶"
            : teamName(sim.winner) +
              (sim.siege.resultReason === "towers"
                ? "以剩余防御塔数取胜"
                : "以水晶剩余生命比例取胜")
        : sim.winner === "draw"
          ? "双方控制相同数量的据点"
          : teamName(sim.winner) + "赢得" + sim.layout.name;
      const personal = sim.siege
        ? [
            ["kills", "击杀"],
            ["deaths", "阵亡"],
            ["assists", "助攻"],
          ]
        : [
            ["kills", "击杀"],
            ["deaths", "阵亡"],
            ["assists", "助攻"],
            ["captures", "参与占领"],
          ];
      root.innerHTML = menu.panel(
        "AFTER ACTION REPORT",
        sim.winner === "draw"
          ? "战役平局"
          : sim.winner === p.team
            ? "战役胜利"
            : "战役失利",
        `<p>${resultText}　/　用时 ${clock(sim.elapsed)}${sim.siege ? `　/　第 ${sim.siege.wave} 波` : ""}</p><div class="flags">${sim.siege ? "" : flags(sim)}</div><h3>个人战绩</h3><div class="resultgrid">${personal.map(([key, label]) => `<b>${p[key] || 0}<small>${label}</small></b>`).join("")}${sim.growth ? `<b>${sim.growth.level}<small>已选强化</small></b>` : ""}</div><h3>阵营战报</h3>${scoreboard(sim)}<div class="actions">${menu.button("deploy", "再次部署 →", "primary")}${menu.button("setup", "调整战役", "secondary")}</div>`,
      );
      break;
    }
  }
}
function updateDeath() {
  const choices = sim.spawnChoices().filter((a: any) => a.allowed),
    signature = choices.map((a: any) => a.id).join(",");
  if (signature !== respawnSignature) {
    const sel = el("spawn") as HTMLSelectElement,
      prev = sel.value;
    sel.innerHTML = choices
      .map((c: any) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
      .join("");
    if (choices.some((c: any) => c.id === prev)) sel.value = prev;
    respawnSignature = signature;
  }
  const n = Math.max(0, Math.ceil(sim.player.respawnAt - sim.elapsed));
  el("cooldown").textContent = !choices.length
    ? "无可用增援"
    : n
      ? "增援抵达　" + n + " 秒"
      : "增援已就绪";
  (el("respawnButton") as HTMLButtonElement).disabled =
    n > 0 || !choices.length;
  drawMap(el("deathmap") as HTMLCanvasElement, sim);
}
function start() {
  if (!view) {
    notify("WebGL2 渲染器未就绪，请启用浏览器硬件加速后刷新。");
    return;
  }
  siegeEndsAt = 0;
  const owners = Object.fromEntries(
    options.owners.map((v, i) => [
      String.fromCharCode(65 + i),
      v === "neutral" ? null : v,
    ]),
  );
  sim = new Battle({ ...options, owners });
  if (view.layout !== sim.layout) {
    view.dispose();
    view = new View(canvas);
    applyPrefs();
  }
  controls.yaw =
    sim.titan?.options.role !== "human" && sim.titan
      ? sim.titan.boss.yaw
      : sim.player.yaw;
  controls.pitch = sim.titan && sim.titan.options.role !== "human" ? -0.14 : 0;
  controls.titanZoom = 1;
  titanClose = false;
  titanShake = 0;
  lastEvent = 0;
  overviewBlend = 0;
  overviewIntel = undefined;
  hit = hurt = killFeedbackUntil = killStreak = 0;
  lastKillAt = -Infinity;
  feed = [];
  lastHp = sim.player.hp;
  acc = 0;
  stepAudio = 0;
  sound.unlock();
  openingEndsAt = performance.now() + openingDuration;
  lastHud = -1;
  show("opening");
}
function enterBattle() {
  if (screen !== "opening" && screen !== "opening-ready") return;
  show("battle");
  controls.lock();
}
function enterCommander() {
  if (!sim || sim.titan || sim.winner || sim.player.hp <= 0) return;
  if (screen !== "battle" && screen !== "pause") return;
  overview = { x: 0, z: 0, height: sim.layout.size };
  lastOverviewFrame = 0;
  sim.setPaused(sim.options.commanderPause);
  acc = 0;
  show("commander");
}
function resume() {
  if (!sim) return show("home");
  sim.setPaused(false);
  acc = 0;
  if (sim.player.hp <= 0) {
    show("dead");
    return;
  }
  show("battle");
  controls.lock();
}
function pause() {
  if (sim && !sim.winner && ["battle", "dead"].includes(screen)) {
    sim.setPaused(true);
    acc = 0;
    show("pause");
  }
}
function finish() {
  const p = sim.player,
    row = {
      date: new Date().toLocaleString("zh-CN"),
      team: sim.titan?.options.role === "titan" ? "red" : p.team,
      mode: sim.options.mode,
      winner: sim.winner,
      time: sim.elapsed,
      kills: sim.titan?.boss.isPlayer ? sim.titan.stats.infantryKills : p.kills,
      deaths: p.deaths,
      assists: p.assists,
    };
  save("history", [row, ...read<any[]>("history", [])].slice(0, 50));
  const totals = read("totals", {
    matches: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
  });
  totals.matches++;
  totals.kills += row.kills;
  totals.deaths += p.deaths;
  totals.assists += p.assists;
  save("totals", totals);
  show("result");
}
function openGrowth() {
  if (
    screen !== "battle" ||
    !sim?.growth?.offer.length ||
    sim.winner ||
    sim.player.hp <= 0
  )
    return;
  sim.setPaused(true);
  show("siege-upgrade");
}
function command(key: string, down: boolean) {
  if (key === "lockFailed") {
    notify("点击战场以启用鼠标视角。");
    return;
  }
  if (screen !== "battle") return;
  if (key === "growth" && down) {
    openGrowth();
    return;
  }
  if (key === "commander" && down) {
    enterCommander();
    return;
  }
  if (key === "pause" && down) {
    pause();
    return;
  }
  if (key === "swap" && down) {
    controls.wheelSlot = sim.player.activeSlot === 1 ? 2 : 1;
    return;
  }
  if (key === "camera" && down) {
    if (sim.titan && sim.titan.options.role !== "human") {
      titanClose = !titanClose;
      return;
    }
    thirdPerson = !thirdPerson;
    notify(thirdPerson ? "第三人称视角" : "第一人称视角");
    return;
  }
  if (key === "supply" && down) {
    if (sim.canEquipAtSupply?.()) {
      sim.setPaused(true);
      show("supply");
    } else notify("靠近己方补给箱后可更换装备");
    return;
  }
  if (key === "map" && down) {
    if (controls.touch.enabled) scoreHeld = false;
    mapOpen = !mapOpen;
  } else if (key === "touchScore" && down) {
    scoreHeld = !scoreHeld;
    mapOpen = false;
  } else if (key === "score") scoreHeld = down;
  else return;
  controls.clear();
  over = scoreHeld ? "score" : mapOpen ? "map" : "";
  controls.touch.sync(over, Boolean(sim.airSupport.active));
  const ui = el("float");
  ui.hidden = !over;
  ui.innerHTML =
    over === "map"
      ? '<section><h3>战场地图</h3><canvas width="530" height="530" id="fullmap"></canvas></section>'
      : over === "score"
        ? '<section><h3>战绩面板</h3><div id="scoretable"></div></section>'
        : "";
  lastHud = -1;
}
document.addEventListener("pointerlockchange", () => {
  if (
    !controls.touch.enabled &&
    !document.pointerLockElement &&
    screen === "battle"
  )
    pause();
});
window.addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  updateMusic();
});
window.addEventListener("keydown", (e) => {
  if (e.code === "F3" && screen === "battle") {
    e.preventDefault();
    debug = !debug;
    return;
  }
  if (binding) {
    e.preventDefault();
    if (e.code !== "Escape") {
      const other = Object.entries(draft).find(
        ([k, v]) => k !== binding && v === e.code,
      );
      if (other) {
        notify("该键已被使用");
        return;
      }
      draft[binding as keyof typeof draft] = e.code;
    }
    const b = root.querySelector<HTMLElement>('[data-bind="' + binding + '"]');
    if (b) b.textContent = keyLabel(draft[binding as keyof typeof draft]);
    binding = "";
    return;
  }
  if (
    !e.defaultPrevented &&
    screen === "commander" &&
    (e.code === "Escape" || controls.action(e.code) === "commander")
  ) {
    e.preventDefault();
    if (!e.repeat) resume();
    return;
  }
  if (e.code === "Escape") {
    if (screen === "briefing") show("pause");
    else if (screen === "siege-upgrade") resume();
    else pause();
  }
});
root.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.bind) {
    binding = b.dataset.bind;
    b.textContent = "按下新键";
    return;
  }
  const action = b.dataset.act;
  if (!action) return;
  if (action === "growth") return openGrowth();
  if (
    screen === "battle" &&
    sim.titan?.options.role === "titan" &&
    /^titan(Cannon|Pulse|Stomp|Overload|Charge)$/.test(action)
  ) {
    controls.taps.add(action);
    return;
  }
  if (action.startsWith("upgrade-")) {
    if (screen === "siege-upgrade" && sim.growth?.choose(action.slice(8))) {
      sound.play("capture", 0.7);
      resume();
    }
    return;
  }
  if (action.startsWith("equip-")) {
    sim.setPaused(false);
    if (sim.equipAtSupply(action.slice(6))) notify("新装备已领取");
    resume();
    return;
  }
  if (action === "deploy") start();
  else if (action === "skip-opening" || action === "enter-opening")
    enterBattle();
  else if (action === "resume") resume();
  else if (action === "commander") enterCommander();
  else {
    if (action === "settings")
      back = sim && screen === "pause" ? "pause" : "home";
    show(action);
  }
});
root.addEventListener("change", (e) => {
  const field = e.target as HTMLSelectElement;
  const form = field.form;
  if (
    form?.id !== "setup" ||
    !["map", "team", "mode", "siege.lanes", "titan.type"].includes(field.name)
  )
    return;
  const values = new FormData(form);
  const map = String(values.get("map"));
  const team = String(values.get("team"));
  const siege = values.get("mode") === "siege";
  const titan = values.get("mode") === "titan";
  for (const pane of form.querySelectorAll<HTMLFieldSetElement>(
    "#capture-options, #siege-options, #titan-options",
  )) {
    pane.disabled = pane.hidden =
      pane.id !==
      (titan ? "titan-options" : siege ? "siege-options" : "capture-options");
  }
  if (field.name === "siege.lanes") {
    const limit = form.elements.namedItem("siege.maxAlive") as HTMLInputElement;
    limit.max = String(Math.floor(120 / Math.max(1, Number(field.value))));
    if (Number(limit.value) > Number(limit.max)) limit.value = limit.max;
  }
  form.dataset.team = team;
  form.dataset.mode = String(values.get("mode"));
  el("setup-briefing").innerHTML = menu.briefingContent(
    map,
    team,
    siege,
    titan ? String(values.get("titan.type")) : undefined,
  );
  if (field.name === "map") {
    for (const [i, point] of getMap(map).points.entries()) {
      const label = form.querySelector(`[name="owner${i}"]`)?.parentElement;
      if (label?.firstChild)
        label.firstChild.textContent = point.id + " " + point.name;
    }
  }
});
root.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement,
    d = new FormData(f),
    str = (k: string) => String(d.get(k)),
    num = (k: string) => Number(d.get(k));
  if (f.id === "setup") {
    const siege = str("mode") === "siege";
    const titan = str("mode") === "titan";
    const capture = !siege && !titan;
    const titanOptions = titan
      ? normalizeTitanOptions({
          role: str("titan.role"),
          type: str("titan.type"),
          difficulty: str("titan.difficulty"),
          ...Object.fromEntries(
            titanNumbers.map(([key]) => [key, num("titan." + key)]),
          ),
          ...Object.fromEntries(
            titanChecks.map(([key]) => [key, d.has("titan." + key)]),
          ),
        })
      : options.titan;
    const config = { ...options.siege };
    if (siege) {
      for (const field of [
        "lanes",
        "towers",
        "towerHealth",
        "towerDamage",
        "crystalHealth",
        "waveInterval",
        "waveSize",
        "maxAlive",
        "eliteEvery",
        "timeLimit",
      ] as const)
        config[field] = num("siege." + field);
      for (const field of [
        "superSoldiers",
        "vehicles",
        "suit",
        "growth",
        "shield",
      ] as const)
        config[field] = d.has("siege." + field);
    }
    options = {
      ...options,
      map: getMap(str("map")).id,
      suitPaint: suitPaintId(str("suitPaint")),
      team: str("team"),
      mode: str("mode"),
      siege: config,
      titan: titanOptions,
      duration: !capture ? options.duration : num("duration"),
      difficulty: str("difficulty"),
      respawn: num("respawn"),
      weapon: str("weapon"),
      blue: !capture ? options.blue : num("blue"),
      red: !capture ? options.red : num("red"),
      seed: num("seed"),
      owners: !capture
        ? options.owners
        : [0, 1, 2, 3, 4].map((i) => str("owner" + i)),
      overtime: !capture ? options.overtime : d.has("overtime"),
      friendlyFire: d.has("friendlyFire"),
      commanderPause: d.has("commanderPause"),
      tanks: !capture ? options.tanks : d.has("tanks"),
      mortar: d.has("mortar"),
    };
    save("setup", options);
    start();
  }
  if (f.id === "settings") {
    prefs = {
      ...prefs,
      keys: { ...draft },
      quality: str("quality"),
      shadow: str("shadow"),
      sensitivity: num("sensitivity"),
      fov: num("fov"),
      volume: num("volume"),
      sfx: num("sfx"),
      music: num("music"),
      shake: num("shake"),
      distance: num("distance"),
      scale: num("scale"),
      fps: d.has("fps"),
    };
    save("settings", prefs);
    applyPrefs();
    show(back);
    notify("设置已保存");
  }
  if (f.id === "respawn") {
    if (sim.respawn(str("spawn"), str("weapon"))) {
      controls.yaw = sim.player.yaw;
      controls.pitch = 0;
      lastHp = sim.player.hp;
      resume();
    } else updateDeath();
  }
});
function effects() {
  const p = sim.player;
  const now = performance.now();
  let sounds = 0;
  for (const ev of sim.events) {
    if (ev.id <= lastEvent) continue;
    lastEvent = ev.id;
    const observer =
      sim.titan && sim.titan.options.role !== "human" ? sim.titan.boss : p;
    const dist = Math.hypot(ev.x - observer.x, ev.z - observer.z),
      mine =
        ev.sourceId === (sim.titan?.boss.isPlayer ? sim.titan.boss.id : p.id);
    if (
      [
        "capture",
        "neutral",
        "kill",
        "enter",
        "exit",
        "resupply",
        "pickup",
        "drop",
        "airstrike",
        "suit",
        "tower-destroyed",
        "crystal-hit",
        "crystal-exposed",
        "crystal-destroyed",
        "super-unlocked",
        "titan-site-destroyed",
        "titan-phase",
        "titan-event",
        "titan-reinforcement",
        "titan-cast",
        "titan-fall",
      ].includes(ev.type) &&
      ev.text &&
      (ev.type !== "kill" || mine || ev.targetId === p.id || dist < 65)
    ) {
      feed.push({ text: ev.text, time: now });
      if (feed.length > 4) feed.shift();
    }
    if (
      ev.type === "command-status" &&
      (ev.status === "completed" || ev.status === "failed")
    ) {
      feed.push({ text: ev.text, time: now });
      if (feed.length > 4) feed.shift();
    }
    if (ev.type.startsWith("titan-") && dist < 125 && sounds < 4) {
      const proximity = Math.max(0, 1 - dist / 125);
      sound.titan(
        ev.type,
        ev.skill,
        proximity,
        sim.titan?.options.type === "riftback",
      );
      if (
        [
          "titan-impact",
          "titan-fall",
          "titan-site-destroyed",
          "titan-step",
        ].includes(ev.type)
      )
        titanShake = Math.max(
          titanShake,
          proximity * (ev.type === "titan-step" ? 0.16 : 0.72),
        );
      sounds++;
    }
    if (ev.type === "crystal-destroyed") sound.crystalBreak();
    if (ev.type === "crystal-exposed" || ev.type === "super-unlocked")
      sound.play("capture", 0.82);
    if (ev.type === "suit" && ev.phase)
      sound.play(ev.phase === "locked" ? "capture" : "reload", 0.75);
    if (ev.type === "hit" && mine && screen === "battle") {
      if (hit <= now + 190) {
        delete el("hit").dataset.kill;
        hit = now + 190;
      }
    }
    if (ev.type === "kill" && ev.targetId === p.id) lastKillAt = -Infinity;
    if (ev.type === "kill" && mine && ev.confirmed && screen === "battle") {
      killStreak = ev.time - lastKillAt <= 4 ? killStreak + 1 : 1;
      lastKillAt = ev.time;
      killFeedbackUntil = now + 1750;
      const confirmation = el("kill-confirmation");
      confirmation.hidden = false;
      el("kill-label").textContent =
        killStreak > 1 ? `${killStreak} 连杀` : "击杀确认";
      el("kill-target").textContent = ev.targetName;
      el("hit").dataset.kill = "true";
      hit = now + 420;
      sound.confirmKill(killStreak);
    }
    const level =
      mine || ev.type === "capture" ? 1 : Math.max(0, 1 - dist / 160) * 0.55;
    if (
      (mine || sounds < 4) &&
      level > 0 &&
      [
        "shot",
        "grenade",
        "explosion",
        "capture",
        "reload",
        "hit",
        "enter",
      ].includes(ev.type)
    ) {
      sound.play(ev.type, level, ev.weapon);
      sounds++;
    }
  }
  if (p.hp < lastHp) hurt = now + 280;
  lastHp = p.hp;
  feed = feed.filter((f) => now - f.time < 5000);
}
function markers() {
  const p = sim.player;
  if (!view.project) return;
  const titanCamera = sim.titan && sim.titan.options.role !== "human";
  const observer = titanCamera ? sim.titan.boss : p;
  const items = sim.points.map((pt: any) => ({
    ...pt,
    y: heightAt(pt.x, pt.z) + 8,
    label: pt.id,
  }));
  if (sim.siege) {
    for (const structure of sim.siege.structures) {
      if (
        structure.hp <= 0 ||
        (structure.kind === "tower" &&
          Math.hypot(p.x - structure.x, p.z - structure.z) > 170)
      )
        continue;
      items.push({
        ...structure,
        y:
          structure.y +
          structure.height * (structure.kind === "crystal" ? 1.24 : 1.08),
        owner: structure.team,
        label:
          structure.kind === "crystal"
            ? teamName(structure.team) + "水晶"
            : structure.name,
        detail: structure.shielded
          ? "屏障保护"
          : `${Math.ceil((100 * structure.hp) / structure.maxHp)}%`,
      });
    }
  }
  if (sim.titan) {
    const critical = sim.titan.structures
      .filter((site: any) => site.core && site.hp > 0)
      .map((site: any) => ({
        site,
        distance: Math.hypot(observer.x - site.x, observer.z - site.z),
      }))
      .filter(({ distance }: { distance: number }) => distance < 180)
      .sort((a: any, b: any) => a.distance - b.distance)
      .slice(0, 2);
    for (const { site } of critical)
      items.push({
        ...site,
        y: site.y + site.height * 1.18,
        owner: site.team,
        label: site.name,
        detail: `${Math.ceil((100 * site.hp) / site.maxHp)}%`,
      });
  }
  for (const s of titanCamera ? [] : sim.soldiers) {
    if (
      s !== p &&
      s.hp > 0 &&
      s.team === p.team &&
      Math.hypot(p.x - s.x, p.z - s.z) < 55
    )
      items.push({
        ...s,
        y: s.y + 2.3,
        label: s.siegeRole === "super" ? "✦" : "▾",
        owner: p.team,
      });
  }
  const air = sim.airSupport;
  for (const station of titanCamera || air.enabled === false
    ? []
    : [air.helicopter, air.drone]) {
    if (
      !station.inUse &&
      (station.readyAt ?? 0) <= sim.time &&
      Math.hypot(station.x - p.x, station.z - p.z) < 85
    )
      items.push({
        ...station,
        y: station.y + 4,
        label: station.name,
        owner: p.team,
      });
  }
  for (const station of titanCamera ? [] : sim.facilities) {
    if (
      station.kind === "suit-station" &&
      station.team === p.team &&
      Math.hypot(station.x - p.x, station.z - p.z) < 65
    )
      items.push({
        ...station,
        y: station.y + 2.6,
        label: "变身器",
        name: "变身器",
        owner: p.team,
      });
  }
  el("markers").innerHTML = items
    .map((v: any) => {
      const pos = view.project(v.x, v.y, v.z);
      if (!pos || pos.visible === false) return "";
      return `<span class="marker" style="left:${pos.x}px;top:${pos.y}px"><b class="${v.owner || ""}">${esc(v.label)}</b>${v.detail ? "<small>" + esc(v.detail) + "</small>" : v.name && v.label !== "▾" ? "<small>" + Math.round(Math.hypot(v.x - observer.x, v.z - observer.z)) + " m</small>" : ""}</span>`;
    })
    .join("");
}
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - (lastFrame || now)) / 1000);
  lastFrame = now;
  frames++;
  if (now - fpsStarted >= 750) {
    fps = (frames * 1000) / (now - fpsStarted);
    fpsStarted = now;
    frames = 0;
  }
  if (screen === "opening" && !document.hidden) {
    const remaining = openingEndsAt - now;
    const phase = String(
      Math.max(
        0,
        Math.min(
          2,
          Math.floor((openingDuration - remaining) / (openingDuration / 3)),
        ),
      ),
    );
    const opening = root.querySelector<HTMLElement>(".opening-view")!;
    if (opening.dataset.phase !== phase) {
      opening.dataset.phase = phase;
      for (const line of opening.querySelectorAll<HTMLElement>(".opening-line"))
        line.hidden = line.dataset.line !== phase;
    }
    if (remaining <= 0) {
      if (controls.touch.enabled) enterBattle();
      else {
        screen = "opening-ready";
        updateMusic();
        const button =
          opening.querySelector<HTMLButtonElement>(".opening-skip")!;
        button.dataset.act = "enter-opening";
        button.classList.replace("secondary", "primary");
        button.textContent = "进入战场";
      }
      return;
    }
  }
  const commanding = screen === "commander";
  if (commanding || overviewBlend > 0) {
    const delta = reducedMotion.matches ? 1 : dt / 0.46;
    overviewBlend = Math.max(
      0,
      Math.min(1, overviewBlend + (commanding ? delta : -delta)),
    );
  }
  const ending = screen === "siege-ending" || screen === "titan-ending";
  if (ending && now >= siegeEndsAt) {
    finish();
    return;
  }
  const active = screen === "battle" || screen === "dead" || commanding;
  if (active && sim) {
    acc += dt;
    while (acc >= 1 / 60) {
      if (screen === "battle" && !over) {
        const input = controls.sample();
        const titanAim =
          input.titanCannon && sim.titan?.options.role === "titan"
            ? view.titanAim(sim)
            : undefined;
        sim.step(1 / 60, { ...input, titanAim });
      } else {
        sim.step(
          1 / 60,
          commanding && !sim.airSupport.active
            ? { crouch: sim.player.crouch }
            : {},
        );
      }
      acc -= 1 / 60;
      if (sim.winner) break;
    }
    effects();
    if (sim.winner) {
      if (sim.siege?.resultReason === "crystal") {
        siegeEndsAt = now + (reducedMotion.matches ? 850 : 2200);
        overviewBlend = 0;
        show("siege-ending");
      } else if (sim.titan?.reason === "boss") {
        siegeEndsAt = now + (reducedMotion.matches ? 850 : 3600);
        show("titan-ending");
      } else finish();
      return;
    }
    if ((screen === "battle" || commanding) && sim.player.hp <= 0) {
      sim.setPaused(false);
      overviewBlend = 0;
      show("dead");
      lastHud = -1;
      return;
    }
  }
  if (commander) {
    commander.update(now);
    overview = commander.map.camera();
    overviewIntel = commander.map.intel;
  }
  if (!view) return;
  if (!sim) {
    if (now - lastMenuFrame > 32) {
      view.update(null, { menu: true, fov: 55 }, (now - lastMenuFrame) / 1000);
      lastMenuFrame = now;
    }
    return;
  }
  const p = sim.player,
    air = sim.airSupport.active,
    assembly = sim.suit.assembly,
    t = p.tankId != null ? sim.tanks.find((t: any) => t.id === p.tankId) : null;
  const boost = el("suit-boost");
  if (boost) {
    const flight =
      screen === "battle" && !over && air?.kind === "suit" && air.flying;
    boost.dataset.thrust =
      flight && !thirdPerson ? (air.thrust > 0.7 ? "boost" : "hover") : "";
  }
  const boss = sim.titan?.boss;
  const titanOrbit = boss && sim.titan.options.role !== "human";
  titanShake *= Math.exp(-dt * 5);
  const shake = reducedMotion.matches
    ? 0
    : (Math.sin(now / 31) * titanShake * prefs.shake) / 100;
  const camera = {
    x: titanOrbit ? boss.x : (air?.x ?? p.x),
    y: titanOrbit
      ? boss.y + boss.height * 0.62
      : shake +
        (air?.kind === "suit"
          ? air.y + 0.49
          : (air?.y ?? p.y + (t ? 2.85 : p.crouch ? 1.04 : 1.62))),
    z: titanOrbit ? boss.z : (air?.z ?? p.z),
    titanOrbit: titanOrbit
      ? boss.height * (titanClose ? 0.55 : 1.05) * controls.titanZoom
      : null,
    shake,
    cameraSites: sim.titan?.structures,
    yaw: assembly
      ? assembly.yaw +
        0.42 +
        (1 - Math.min(1, (sim.time - assembly.startedAt) / SUIT.assembly)) *
          0.83
      : t
        ? t.turretYaw
        : controls.yaw,
    pitch: t ? t.pitch : controls.pitch + (air ? 0 : p.kick || 0),
    air: air?.kind,
    thirdPerson: titanOrbit || thirdPerson || Boolean(assembly),
    assemblingSuit: Boolean(assembly),
    fov: p.ads
      ? prefs.fov / (WEAPONS[p.weapon as keyof typeof WEAPONS]?.zoom || 1.3)
      : prefs.fov,
    menu: false,
    ads: p.ads,
    weapon: p.weapon,
    reload: p.reloading,
    kick: p.kick || 0,
    tankId: t?.id,
    moving: p.moving,
    sprint: controls.held("sprint"),
    overview: overviewBlend > 0 ? { ...overview, blend: overviewBlend } : null,
    recon: overviewBlend > 0 ? overviewIntel : undefined,
  };
  if (ending && boss) {
    const yaw = boss.yaw + 2.3;
    view.update(
      sim,
      {
        menu: false,
        ending: true,
        fov: 56,
        x: boss.x,
        y: boss.y + boss.height * 0.5,
        z: boss.z,
        yaw,
        pitch: -0.14,
        titanOrbit: boss.height * 1.15,
      },
      dt,
    );
    return;
  }
  if (ending) {
    const crystal = sim.siege.crystals[sim.winner === "blue" ? "red" : "blue"];
    const offset = sim.winner === "blue" ? -1 : 1;
    const dx = offset * 19;
    const dz = 22;
    view.update(
      sim,
      {
        menu: false,
        thirdPerson: false,
        ending: true,
        fov: 55,
        x: crystal.x + dx,
        y: crystal.y + 13,
        z: crystal.z + dz,
        yaw: aimYaw(-dx, -dz),
        pitch: Math.atan2(crystal.height * 0.53 - 13, Math.hypot(dx, dz)),
      },
      dt,
    );
    return;
  }
  if (
    (active || lastHud < 0) &&
    (!commanding || overviewBlend < 1 || now - lastOverviewFrame > 30)
  ) {
    const renderStep = commanding
      ? (now - (lastOverviewFrame || now)) / 1000
      : dt;
    lastOverviewFrame = now;
    view.update(sim, camera, active ? renderStep : 0);
    if (!active) lastHud = now;
  }
  if (screen === "battle") {
    const hitMark = el("hit");
    hitMark.hidden = now > hit;
    if (hitMark.hidden) delete hitMark.dataset.kill;
    el("kill-confirmation").hidden = now > killFeedbackUntil;
  }
  if (active && now - lastHud > 90) {
    lastHud = now;
    if (screen === "dead") updateDeath();
    else if (commanding) return;
    else {
      refreshHud(
        sim,
        over,
        fps,
        prefs.fps,
        feed.map((f) => f.text),
        hurt,
        camera.thirdPerson,
      );
      if (controls.touch.enabled) {
        controls.touch.sync(over, Boolean(air));
        el("interact").textContent =
          p.interaction.replace(/^E\s*/, "") ||
          (air?.kind === "drone" ? "瞄准地面后点按开火" : "");
      } else {
        if (p.interaction)
          el("interact").textContent =
            p.interaction.replace(
              /^E\s*/,
              keyLabel(prefs.keys.interact) + "　",
            ) +
            (sim.canEquipAtSupply()
              ? "　·　" + keyLabel(prefs.keys.supply) + " 配装"
              : "");
        if (air)
          el("interact").textContent +=
            `　·　${keyLabel(prefs.keys.jump)} 上升　·　${keyLabel(prefs.keys.crouch)} 下降　·　左键 ${air.kind === "drone" ? "瞄准地面发射导弹" : air.kind === "suit" ? "发射脉冲炮" : "发射火箭"}`;
      }
      const suitStatus = el("suit-status");
      const suitKey = controls.touch.enabled
        ? "战衣"
        : keyLabel(prefs.keys.suit);
      if (sim.siege && !sim.options.siege.suit) suitStatus.textContent = "";
      else if (sim.titan && !sim.titan.suitAvailable())
        suitStatus.textContent = "";
      else if (assembly) suitStatus.textContent = "霁光战衣 · 正在装配";
      else if (air || t) suitStatus.textContent = "";
      else if (sim.time < sim.suit.readyAt)
        suitStatus.textContent = `战衣冷却 ${Math.ceil(sim.suit.readyAt - sim.time)} 秒`;
      else
        suitStatus.textContent =
          p.kills >= SUIT.kills
            ? `${suitKey}　召唤战衣`
            : `战衣 ${p.kills}/${SUIT.kills} · 或使用己方据点变身器`;
      if (debug)
        el("fps").textContent =
          Math.round(fps) +
          " FPS　·　实体 " +
          sim.soldiers.length +
          "　·　Draw calls " +
          view.renderer.info.render.calls +
          "　·　Tick " +
          sim.tick;
      markers();
      if (
        air?.kind !== "drone" &&
        now - stepAudio > (t ? 270 : controls.held("sprint") ? 260 : 420) &&
        controls.moving
      ) {
        sound.play(t || air ? "engine" : "step", 0.32);
        stepAudio = now;
      }
    }
  }
}
try {
  selectMap(options.map);
  view = new View(canvas);
  applyPrefs();
} catch (e) {
  console.error(e);
  notify("无法建立 WebGL2 场景，请检查浏览器硬件加速。");
}
show("home");
requestAnimationFrame(frame);
if (import.meta.env.DEV)
  Object.defineProperty(window, "frontline", {
    get: () => ({ sim, view, screen, fps }),
  });
