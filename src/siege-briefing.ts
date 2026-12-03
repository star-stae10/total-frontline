import { getMap } from "./map.js";
import { escapeText, teamName } from "./preferences";
import type { Setup } from "./menu";

export function siegeBriefing(
  map: string,
  team: string,
  rules: Setup["siege"],
) {
  const enemy = team === "red" ? "blue" : "red";
  const targetLane = Math.floor(rules.lanes / 2);
  const towers = '<i class="siege-intro-tower"></i>'.repeat(rules.towers);
  const troops =
    '<span class="siege-intro-troops"><i></i><i></i><i></i></span>';
  const routes = Array.from(
    { length: rules.lanes },
    (_, index) => `
    <div class="siege-intro-route"${index === targetLane ? ' data-target="true"' : ""}>
      <span class="siege-intro-towers">${towers}</span>
      <span class="siege-intro-towers">${towers}</span>
      ${troops}${troops}
    </div>`,
  ).join("");
  const core = '<i class="siege-intro-crystal"></i>';
  const chapters = [
    [
      "跟随兵线",
      `双方基地每 ${rules.waveInterval} 秒向各路派兵。选一条路线，跟随己方士兵推进。`,
    ],
    [
      "集中推塔",
      "和队友一起拆掉敌方任意一路上的所有防御塔。防御塔摧毁后，本局不会重建。",
    ],
    [
      "摧毁水晶",
      rules.shield
        ? "打通一路后，敌方水晶的保护屏障就会解除。摧毁水晶即可获胜。"
        : "本局水晶屏障已关闭。突入敌方基地，摧毁水晶即可获胜。",
    ],
  ];
  return `<section class="opening-view siege-intro" data-phase="0" data-team="${team === "red" ? "red" : "blue"}">
    <div class="siege-intro-art" aria-hidden="true">
      <div class="siege-intro-map">
        <div class="siege-intro-base"><span>${teamName(team)}基地</span>${core}</div>
        <div class="siege-intro-routes">${routes}</div>
        <div class="siege-intro-base"><span>${teamName(enemy)}基地</span>${core}</div>
      </div>
      <div class="siege-intro-finale">
        <div class="siege-intro-objective">
          <i class="siege-intro-plinth"></i>
          ${rules.shield ? '<i class="siege-intro-shield"></i>' : ""}
          <div class="siege-intro-core">${core}<i></i><i></i><i></i><i></i></div>
        </div>
      </div>
    </div>
    <div class="opening-briefing" id="opening-briefing">
      <span class="opening-role">${escapeText(getMap(map).name)} · ${teamName(team)}</span>
      <h2>水晶攻防战</h2>
      ${chapters.map(([title, text], index) => `<div class="opening-line" data-line="${index}"${index ? " hidden" : ""}><strong>${title}</strong><p>${text}</p></div>`).join("")}
      <div class="siege-intro-progress" aria-hidden="true"><i></i><i></i><i></i></div>
    </div>
    <button class="secondary opening-skip" data-act="skip-opening">跳过介绍</button>
  </section>`;
}
