import {
  defaults,
  prefDefaults,
  weapons,
  keyNames,
  keyLabel,
  teamName,
  clock,
  escapeText as esc,
} from "./preferences";
import { getMap, MAPS } from "./map.js";
import {
  titanChecks,
  titanNumbers,
  titanRoles,
  titanProfile,
  titanTypeChoices,
} from "./titan-ui";
import { briefingFor } from "./briefing.js";
import { briefingScene } from "./briefing-scene";
import { upgrades } from "./logic/siege-growth.js";
import { suitPaintId, suitPaints } from "./suit-paint.js";
export type Setup = typeof defaults;
export type Prefs = typeof prefDefaults;
export const button = (act: string, label: string, cls = "") =>
  `<button class="${cls}" data-act="${act}">${label}</button>`;
const logo =
  '<span class="emblem" aria-hidden="true"><i></i><i></i><i></i></span>';
export const mast = `<header class="mast"><div class="brand">${logo}<b>FRONTLINE</b><span>COMMAND</span></div><div class="sys"><i></i> 系统在线 <b>/</b> LOCAL</div></header>`;
export const home = (map: string) =>
  `${mast}<main class="home"><div class="hero"><div class="kicker"><i></i> SINGLE PLAYER &nbsp; / &nbsp; CONQUEST</div><h1>全面战线<span>TOTAL FRONTLINE</span></h1><p>选择阵营，部署前线，争夺战场控制权。</p><div class="actions">${button("deploy", "<b>▶</b> 快速部署 <span>↗</span>", "primary")}${button("setup", "自定义战役 <span>＋</span>", "secondary")}${button("setup-siege", "水晶攻防战", "secondary")}${button("setup-titan", "巨兽战争", "secondary")}</div><nav>${button("guide", "操作手册")}${button("armory", "装备图鉴")}${button("history", "战斗记录")}${button("settings", "游戏设置")}</nav></div><section class="theater"><div class="region"><i></i> 战区侦察 <small>LIVE</small></div><div class="region-map"><canvas id="overview" width="250" height="115"></canvas></div><div class="region-caption"><div><small>当前战场</small><strong>${getMap(map).name}</strong></div><b>5 <small>据点</small></b></div></section></main><footer><span>TF &nbsp; / &nbsp; 战区指挥终端</span><span>单人战役 &nbsp; · &nbsp; 本地运行</span></footer>`;
export const panel = (
  eyebrow: string,
  title: string,
  content: string,
  back = "home",
) =>
  `${mast}<main class="overlay"><section class="panel"><header><div><div class="kicker">${eyebrow}</div><h2>${title}</h2></div>${button(back, "返回 ↩", "back")}</header>${content}</section></main>`;
const opts = (entries: Record<string, string>, v: any) =>
  Object.entries(entries)
    .map(
      ([k, n]) =>
        `<option value="${k}" ${String(v) === k ? "selected" : ""}>${n}</option>`,
    )
    .join("");
const select = (
  k: string,
  label: string,
  items: Record<string, string>,
  v: any,
) => `<label>${label}<select name="${k}">${opts(items, v)}</select></label>`;
const num = (
  k: string,
  label: string,
  v: number,
  min: number,
  max: number,
  step = 1,
) =>
  `<label>${label}<input name="${k}" type="number" required value="${v}" min="${min}" max="${max}" step="${step}"></label>`;
const check = (k: string, label: string, v: boolean) =>
  `<label class="check"><input name="${k}" type="checkbox" ${v ? "checked" : ""}>${label}</label>`;
export function briefingContent(
  map: string,
  team: string,
  siege = false,
  titanType?: string,
) {
  if (titanType) {
    const profile = titanProfile(titanType);
    return `<header class="briefing-head"><h3>巨兽战争</h3><span>${esc(profile.name)}</span></header><p>${esc(profile.description)}</p><p>${titanType === "riftback" ? "裂脊兽会扑向附近的军团单位，用獠牙与扇形吐息攻击。分散站位，优先打击背脊和后腿。" : "军团应集中火力攻击泰坦的部件并保护核心设施。泰坦可切断装甲、能源和增援补给。"}</p>`;
  }

  if (siege) {
    return `<header class="briefing-head"><h3>水晶攻防战</h3><span>${teamName(team)}</span></header>${briefingScene(map, team)}<p>跟随基地出兵，在任意一路击退敌军并摧毁沿线防御塔。</p><p class="briefing-order">启用屏障时，攻破任意一路即可解除敌方水晶保护。摧毁水晶即可获胜，防御塔在本局中不会重建。</p>`;
  }
  const { title, role, setting, reason, order } = briefingFor(map, team);
  return `<header class="briefing-head"><h3>${esc(title)}</h3><span>${esc(role)}</span></header>${briefingScene(map, team)}<p>${esc(setting)}</p><p>${esc(reason)}</p><p class="briefing-order">${esc(order)}</p>`;
}

export function openingBriefing(
  map: string,
  team: string,
  titanRole?: keyof typeof titanRoles,
  titanType?: string,
) {
  const { title, incident, role, opening, order } = titanRole
    ? {
        title: "巨兽战争",
        role: titanRoles[titanRole],
        incident: `${titanProfile(titanType ?? "titan-01").name}已进入战区。军团必须守住核心设施。`,
        opening:
          titanType === "riftback"
            ? "分散站位，避开裂源吐息和扑击，集中攻击怪兽的背脊和后腿。"
            : "军团用掩体和重装备进攻机甲，集中打击胸部和背部。",
        order: "巨兽可以摧毁核心设施，或耗尽军团的作战单位和预备兵力。",
      }
    : briefingFor(map, team);
  return `<section class="opening-view" data-phase="0">
    ${briefingScene(map, team)}
    <div class="opening-briefing" id="opening-briefing">
      <span class="opening-role">${esc(role)}</span>
      <h2>${esc(title)}</h2>
      <p class="opening-line" data-line="0">${esc(incident)}</p>
      <p class="opening-line" data-line="1" hidden>${esc(opening)}</p>
      <p class="opening-line" data-line="2" hidden>${esc(order)}</p>
    </div>
    ${button("skip-opening", "跳过剧情", "secondary opening-skip")}
  </section>`;
}

export function briefing(
  map: string,
  team: string,
  siege = false,
  titanType?: string,
) {
  return panel(
    "FIELD BRIEFING",
    "战地简报",
    `<section class="briefing">${briefingContent(map, team, siege, titanType)}</section>`,
    "pause",
  );
}

export function setup(o: Setup) {
  const owners = { blue: "蓝军", neutral: "中立", red: "红军" };
  const maps = Object.fromEntries(
    Object.values(MAPS).map((map) => [map.id, map.name]),
  );
  const points = getMap(o.map).points;
  const paint = suitPaintId(o.suitPaint);
  const paints = Object.entries(suitPaints)
    .map(
      ([id, name]) =>
        `<label class="paint-choice" data-paint="${id}"><input type="radio" name="suitPaint" value="${id}"${id === paint ? " checked" : ""}><i aria-hidden="true"></i><span>${name}</span></label>`,
    )
    .join("");
  const siege = o.mode === "siege";
  const titan = o.mode === "titan";
  return panel(
    "BATTLE CONFIGURATION",
    "自定义战役",
    `<form id="setup" data-mode="${o.mode}" data-team="${o.team === "red" ? "red" : "blue"}">
      <h3>战场部署</h3>
      <div class="formgrid">
        ${select("mode", "对局模式", { timed: "限时争夺", conquest: "全面征服", siege: "水晶攻防战", titan: "巨兽战争" }, o.mode)}
        ${select("map", "战场地图", maps, o.map)}
        ${select("team", "加入阵营", { blue: "蓝军", red: "红军" }, o.team)}
        ${select("weapon", "初始装备", weapons, o.weapon)}
        ${select("difficulty", "AI 难度", { easy: "新兵", normal: "常规", hard: "精锐" }, o.difficulty)}
        ${num("respawn", "重生间隔（秒）", o.respawn, 1, 30)}
        ${num("seed", "战场随机种子", o.seed, 1, 2147483647)}
      </div>
      <fieldset class="setup-mode-options" id="capture-options" ${siege || titan ? "hidden disabled" : ""}>
        <legend>据点规则</legend>
        <div class="formgrid">
          ${num("blue", "蓝军兵力", o.blue, 1, 30)}
          ${num("red", "红军兵力", o.red, 1, 30)}
          ${num("duration", "限时时长（秒）", o.duration, 10, 7200)}
        </div>
        <div class="owners">${points.map((point, i) => select("owner" + i, point.id + " " + point.name, owners, o.owners[i])).join("")}</div>
        <div class="checks">${check("tanks", "启用坦克", o.tanks)}${check("overtime", "平局加时", o.overtime)}</div>
      </fieldset>
      <fieldset class="setup-mode-options" id="siege-options" ${siege ? "" : "hidden disabled"}>
        <legend>水晶战规则</legend>
        <div class="formgrid">
          ${num("siege.lanes", "进攻路线", o.siege.lanes, 1, 4)}
          ${num("siege.towers", "每路每方防御塔", o.siege.towers, 1, 5)}
          ${num("siege.towerHealth", "防御塔生命倍率", o.siege.towerHealth, 0.25, 4, 0.05)}
          ${num("siege.towerDamage", "防御塔伤害倍率", o.siege.towerDamage, 0.25, 4, 0.05)}
          ${num("siege.crystalHealth", "水晶生命倍率", o.siege.crystalHealth, 0.25, 4, 0.05)}
          ${num("siege.waveInterval", "出兵间隔（秒）", o.siege.waveInterval, 3, 90)}
          ${num("siege.waveSize", "每路每方单波兵力", o.siege.waveSize, 1, 12)}
          ${num("siege.maxAlive", "每路每方存活上限", o.siege.maxAlive, 1, Math.floor(120 / o.siege.lanes))}
          ${num("siege.eliteEvery", "每隔几波强化（0 关闭）", o.siege.eliteEvery, 0, 20)}
          ${num("siege.timeLimit", "时间上限（秒，0 不限）", o.siege.timeLimit, 0, 86400)}
        </div>
        <div class="checks">
          ${check("siege.superSoldiers", "启用破路超级士兵", o.siege.superSoldiers)}
          ${check("siege.vehicles", "启用坦克和其他载具", o.siege.vehicles)}
          ${check("siege.suit", "启用霁光战衣", o.siege.suit)}
          ${check("siege.growth", "启用局内成长", o.siege.growth)}
          ${check("siege.shield", "启用水晶保护屏障", o.siege.shield)}
        </div>
      </fieldset>
      <fieldset class="setup-mode-options" id="titan-options" ${titan ? "" : "hidden disabled"}>
        <legend>巨兽战规则</legend>
        <div class="formgrid">
          ${select("titan.role", "出战方式", titanRoles, o.titan.role)}
          ${select("titan.type", "巨兽类型", titanTypeChoices, o.titan.type)}
          ${select("titan.difficulty", "巨兽 AI 难度", { easy: "新兵", normal: "常规", hard: "精锐" }, o.titan.difficulty)}
          ${titanNumbers.map(([key, label, min, max, step]) => num("titan." + key, label, o.titan[key], min, max, step)).join("")}
        </div>
        <div class="checks">${titanChecks.map(([key, label]) => check("titan." + key, label, o.titan[key])).join("")}</div>
      </fieldset>
      <fieldset class="suit-paints"><legend>霁光战衣涂装</legend><div class="paint-choices">${paints}</div></fieldset>
      <section id="setup-briefing" class="briefing" aria-live="polite">${briefingContent(o.map, o.team, siege, titan ? o.titan.type : undefined)}</section>
      <div class="checks">
        ${check("mortar", "启用迫击炮", o.mortar)}
        ${check("friendlyFire", "友军伤害", o.friendlyFire)}
        ${check("commanderPause", "指挥期间暂停战斗", o.commanderPause)}
      </div>
      <button class="primary">部署到战场 →</button>
    </form>`,
  );
}

export function siegeUpgrade(growth: {
  credits: number;
  nextCost: number;
  offer: (keyof typeof upgrades)[];
}) {
  return panel(
    "FIELD UPGRADES",
    "战斗强化",
    `<p>战斗资源 ${growth.credits} · 本次消耗 ${growth.nextCost} · 选择一项</p>
    <div class="catalog siege-upgrades">${growth.offer.map((key) => `<article><h3>${esc(upgrades[key].name)}</h3><p>${esc(upgrades[key].text)}</p>${button("upgrade-" + key, "选择", "secondary")}</article>`).join("")}</div>`,
    "resume",
  );
}

export function settings(p: Prefs, back: string) {
  const quality = { low: "低", medium: "中", high: "高" };
  return panel(
    "SYSTEM SETTINGS",
    "游戏设置",
    `<form id="settings"><div class="formgrid">${num("sensitivity", "视角灵敏度", p.sensitivity, 0.1, 5, 0.1)}${num("fov", "视野 FOV", p.fov, 55, 110)}${num("volume", "主音量 %", p.volume, 0, 100)}${num("sfx", "音效音量 %", p.sfx, 0, 100)}${num("music", "背景音乐 %", p.music, 0, 100)}${num("shake", "镜头震动 %", p.shake, 0, 100)}${select("quality", "画质", quality, p.quality)}${select("shadow", "阴影", { off: "关闭", ...quality }, p.shadow)}${num("distance", "视距（米）", p.distance, 200, 1600)}${num("scale", "渲染比例", p.scale, 0.5, 1.5, 0.1)}</div><div class="checks">${check("fps", "显示帧率", p.fps)}</div><details><summary>自定义键位</summary><div class="keygrid">${Object.entries(
      keyNames,
    )
      .map(
        ([k, n]) =>
          `<label>${n}<button type="button" data-bind="${k}">${keyLabel(p.keys[k as keyof typeof p.keys])}</button></label>`,
      )
      .join(
        "",
      )}</div></details><button class="primary">保存设置 ✓</button></form>`,
    back,
  );
}
export function guide(p: Prefs) {
  return panel(
    "FIELD MANUAL",
    "操作手册",
    `<p>进入据点范围即可参与占领。双方同时在场时进度暂停。全面征服需控制五个据点并保持 15 秒，限时争夺以结束时的据点数决定胜负。水晶攻防战中跟随波次推进，攻破一路后可摧毁敌方水晶。靠近己方补给箱按交互键补给，按配装键选择武器。</p><p>触屏操作使用左侧摇杆移动，在屏幕右半侧空白处拖动视角。飞行时，「跳跃」和「蹲伏」会切换成「上升」和「下降」。击杀三名敌兵可召唤霁光战衣，也可在己方占领的据点使用变身器。</p><div class="keygrid">${Object.entries(
      keyNames,
    )
      .map(
        ([k, v]) =>
          `<label>${v}<kbd>${keyLabel(p.keys[k as keyof typeof p.keys])}</kbd></label>`,
      )
      .join(
        "",
      )}<label>瞄准 / 开火<kbd>右键 / 左键</kbd></label><label>暂停<kbd>Esc</kbd></label></div>`,
  );
}
export function armory() {
  const desc = [
    "适合中距离持续交战。",
    "高射速，适合近距离移动交战。",
    "高倍率瞄准，射击间隔长。",
    "大弹匣，换弹时间长。",
    "多弹丸散布，适合短距离。",
    "轻便副武器，可随时切换。",
    "范围伤害，数量有限。",
    "进入驾驶位后可独立转动炮塔。",
  ];
  return panel(
    "FIELD EQUIPMENT",
    "装备图鉴",
    `<div class="catalog">${[...Object.values(weapons), "手雷", "主战坦克"].map((w, i) => `<article><small>TF / ${String(i + 1).padStart(2, "0")}</small><h3>${w}</h3><p>${desc[i]}</p></article>`).join("")}</div>`,
  );
}
export function history(records: any[], totals: any) {
  return panel(
    "AFTER ACTION",
    "战斗记录",
    `<p>累计完成 ${Number(totals.matches) || 0} 局 · 击杀 ${Number(totals.kills) || 0} · 阵亡 ${Number(totals.deaths) || 0} · 助攻 ${Number(totals.assists) || 0}</p>${
      records.length
        ? records
            .slice(0, 30)
            .map(
              (r) =>
                `<div class="row"><b>${esc(r.date)}</b><span>${r.mode === "siege" ? "水晶攻防战 · " : r.mode === "titan" ? "巨兽战争 · " : ""}${teamName(r.team)} · ${r.winner === "draw" ? "平局" : teamName(r.winner) + "获胜"}</span><samp>${clock(r.time)}</samp></div>`,
            )
            .join("")
        : "<p>首场战役结束后，这里将保存对局结果。</p>"
    }`,
  );
}
