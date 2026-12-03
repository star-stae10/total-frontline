import { teamName, clock, escapeText as esc, weapons } from "./preferences";
import { siegeHud, siegeLanes, siegeScoreboard } from "./siege-ui";
import { titanHeader, titanStatus, titanSummary } from "./titan-ui";
import { drawMap } from "./cartography";
export const hud = (
  commanderKey: string,
  siege = false,
  growthKey = "",
  titanRole = "",
) =>
  `<div class="hud" ${titanRole ? `data-titan="${esc(titanRole)}"` : ""}><div class="suit-boost" id="suit-boost" aria-hidden="true"></div><div id="markers"></div><div class="tophud${siege ? " siege-tophud" : ""}"><div class="flags" id="flags"></div><div class="time" id="time"></div>${growthKey ? `<button class="hud-growth-entry" data-act="growth" data-key="${esc(growthKey)}" disabled></button>` : ""}${titanRole ? "" : `<button class="hud-command-entry" data-act="commander" title="切换指挥官模式">指挥官 · ${esc(commanderKey)}</button>`}</div><div class="scope" id="scope" hidden></div><div class="cross">＋</div><div class="hitmark" id="hit" hidden>×</div><div class="kill-confirmation" id="kill-confirmation" role="status" hidden><strong id="kill-label"></strong><span id="kill-target"></span></div><div class="damage" id="hurt" hidden></div><div class="tactical"><canvas id="mini" width="182" height="182"></canvas><div>TACTICAL MAP · N ↑</div></div><div class="feed" id="feed"></div><div class="loadout" id="load"></div><div class="interact" id="interact"></div><div class="suit-status" id="suit-status"></div><div class="capture" id="capture"></div><div class="status" id="fps"></div></div><div class="floating" id="float" hidden></div>`;
export const el = (id: string) => document.getElementById(id)!;
export function flags(s: any) {
  return s.points
    .map(
      (v: any) =>
        `<b class="flag ${v.owner || ""}" title="${v.name}">${v.id}</b>`,
    )
    .join("");
}
export function scoreboard(s: any) {
  if (s.titan) return titanSummary(s);
  if (s.siege) return siegeScoreboard(s);
  return `<table class="table"><thead><tr><th>阵营</th><th>兵力</th><th>击杀</th><th>阵亡</th><th>助攻</th><th>占领</th><th>据点</th></tr></thead><tbody>${[
    "blue",
    "red",
  ]
    .map((t) => {
      const army = s.soldiers.filter((a: any) => a.team === t),
        sum = (k: string) =>
          army.reduce((n: number, a: any) => n + (a[k] || 0), 0);
      return `<tr><td>${teamName(t)}</td><td>${army.length}</td><td>${sum("kills")}</td><td>${sum("deaths")}</td><td>${sum("assists")}</td><td>${s.teamStats?.[t]?.captures ?? sum("captures")}</td><td>${s.points.filter((v: any) => v.owner === t).length}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}
export function refreshHud(
  s: any,
  over: string,
  fps: number,
  showFps: boolean,
  feed: string[],
  hurt: number,
  thirdPerson: boolean,
) {
  const p = s.player,
    t = p.tankId != null ? s.tanks.find((v: any) => v.id === p.tankId) : null;
  if (s.titan) el("flags").innerHTML = titanHeader(s);
  else if (s.siege) {
    el("flags").innerHTML = siegeHud(s);
    el("time").innerHTML =
      `<div class="siege-lanes">${siegeLanes(s.siege)}</div>`;
    const growth =
      document.querySelector<HTMLButtonElement>("[data-act=growth]");
    if (growth) {
      const ready = s.growth.offer.length > 0;
      growth.disabled = !ready;
      growth.textContent = ready
        ? `资源 ${s.growth.credits} · 选择强化 ${growth.dataset.key}`
        : `战斗资源 ${s.growth.credits}/${s.growth.nextCost}`;
    }
  } else {
    el("flags").innerHTML =
      '<span class="armycount sky">蓝 ' +
      s.counts.blue +
      "</span>" +
      flags(s) +
      '<span class="armycount ember">' +
      s.counts.red +
      " 红</span>";
    el("time").textContent =
      s.options.mode === "timed"
        ? "" + (s.overtime ? "加时争夺　" : "限时争夺　") + clock(s.remaining)
        : "全面征服　" +
          (s.holdTeam
            ? teamName(s.holdTeam) + " " + Math.floor(s.holdTime) + "/15"
            : clock(s.elapsed));
  }
  const air = s.airSupport.active;
  const weapon = t
    ? "坦克主炮"
    : p.facilityId
      ? p.weapon === "mortar"
        ? "固定迫击炮"
        : "固定机枪"
      : weapons[p.weapon as keyof typeof weapons] || p.weapon;
  el("load").innerHTML =
    `<label>${esc(weapon)}　/　${teamName(p.team)}</label><strong>${t ? t.ammo : p.ammo}</strong><small> / ${t ? "装甲" : p.reserve}</small><div>${(t?.reloading || p.reloading) > 0 ? "装填中　" : ""}${t ? `装甲 ${Math.ceil(t.hp)} / ${t.maxHp}　·　驾驶员生命 ${Math.ceil(p.hp)}` : `生命 ${Math.ceil(p.hp)}　·　手雷 ${p.grenades}`}</div><div class="health"><i style="width:${Math.min(100, Math.max(0, t ? (100 * t.hp) / t.maxHp : p.hp))}%"></i></div>`;
  if (air) {
    const drone = air.kind === "drone";
    const suit = air.kind === "suit";
    const cooldown = Math.ceil(
      Math.max(0, s.airSupport.missileReadyAt - s.time),
    );
    const status = drone
      ? `电量 ${Math.ceil(air.batteryUntil - s.time)} 秒　·　${cooldown ? `导弹冷却 ${cooldown} 秒` : "爆炸半径 65 米"}`
      : suit
        ? `脉冲炮 · 能量 ${Math.ceil(air.batteryUntil - s.time)} 秒`
        : "火箭弹";
    el("load").innerHTML =
      `<label>${drone ? "无人机遥控" : suit ? "霁光战衣" : "武装直升机"}</label><strong>${drone ? s.airSupport.missiles : air.shots}</strong><small> / ${status}</small><div>${drone ? "地面操作者" : "驾驶员"}生命 ${Math.ceil(p.hp)}　·　${drone ? "机体" : "装甲"} ${Math.ceil(air.hp)} / ${air.maxHp}</div><div class="health"><i style="width:${(100 * air.hp) / air.maxHp}%"></i></div>`;
  }
  if (s.titan?.options.role !== "human" && s.titan)
    el("load").innerHTML = titanStatus(s);
  else if (s.titan) el("load").innerHTML += titanStatus(s);
  el("scope").hidden = !(
    p.ads &&
    p.weapon === "sniper" &&
    !t &&
    !air &&
    !thirdPerson
  );
  el("hurt").hidden = performance.now() > hurt;
  el("feed").innerHTML = feed.map((x) => "<div>" + esc(x) + "</div>").join("");
  el("fps").textContent = showFps ? Math.round(fps) + " FPS" : "";
  el("interact").textContent = p.interaction || "";
  const pt = s.points.find(
    (v: any) => Math.hypot(v.x - p.x, v.z - p.z) < (v.radius || 24),
  );
  el("capture").style.setProperty(
    "--progress",
    pt ? Math.round(Math.abs(pt.progress) * 100) + "%" : "0%",
  );
  el("capture").textContent = pt
    ? `${pt.id}　${pt.name}　${pt.contested ? "双方争夺" : teamName(pt.owner)}　${Math.round(Math.abs(pt.progress) * 100)}%`
    : "";
  drawMap(el("mini") as HTMLCanvasElement, s, true);
  if (over === "map") drawMap(el("fullmap") as HTMLCanvasElement, s);
  if (over === "score") el("scoretable").innerHTML = scoreboard(s);
}
