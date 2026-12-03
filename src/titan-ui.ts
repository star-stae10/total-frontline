import { titanTypes } from "./logic/titan-data.js";
import { clock, escapeText as esc } from "./preferences";

export const titanRoles = {
  human: "人类军团",
  titan: "操控所选巨兽",
  spectate: "AI 对战观战",
};
export const titanNumbers = [
  ["scale", "巨兽体型倍率", 0.83, 1.17, 0.01],
  ["health", "巨兽生命倍率", 0.2, 5, 0.05],
  ["damage", "巨兽伤害倍率", 0.25, 4, 0.05],
  ["cooldown", "技能冷却倍率", 0.33, 3, 0.01],
  ["soldiers", "初始 AI 步兵", 1, 100, 1],
  ["reserves", "补充兵力总数", 0, 400, 1],
  ["reinforcementInterval", "增援间隔（秒）", 1, 60, 1],
  ["tanks", "坦克数量", 0, 8, 1],
  ["suits", "战衣站数量", 0, 3, 1],
  ["turrets", "自动防御塔", 0, 6, 1],
  ["cores", "核心设施数量", 1, 4, 1],
  ["timeLimit", "时间上限（秒，0 不限）", 0, 3600, 1],
] as const;
export const titanChecks = [
  ["phases", "启用阶段变化"],
  ["parts", "启用部位损伤"],
  ["destruction", "可摧毁路障"],
  ["events", "启用战场事件"],
  ["winFacilities", "摧毁全部核心设施可获胜"],
  ["winAttrition", "耗尽军团兵力可获胜"],
] as const;
export const titanTypeChoices = Object.fromEntries(
  Object.entries(titanTypes).map(([id, type]) => [id, type.name]),
);
export function titanProfile(id: string) {
  return Object.hasOwn(titanTypes, id)
    ? titanTypes[id as keyof typeof titanTypes]
    : titanTypes["titan-01"];
}
const skills = [
  ["charge", "Shift", "titanCharge"],
  ["cannon", "Q", "titanCannon"],
  ["pulse", "E", "titanPulse"],
  ["stomp", "R / Space", "titanStomp"],
  ["overload", "F", "titanOverload"],
] as const;
const percent = (n: number, max: number) =>
  Math.round(Math.max(0, Math.min(100, (n / max) * 100 || 0)));
const number = (n: number) => Math.ceil(n || 0).toLocaleString("zh-CN");
const meter = (label: string, value: number, max: number, css: string) =>
  `<div class="titan-meter ${css}"><span>${label}</span><progress aria-label="${label}" max="100" value="${percent(value, max)}"></progress><b>${number(value)} / ${number(max)}</b></div>`;

export function titanHeader(s: any) {
  const { boss, aliveCount, coreCount, reserves, nextReinforcementAt } =
    s.titan;
  const profile = titanProfile(s.titan.options.type);
  const beast = s.titan.options.type === "riftback";
  const wave = reserves
    ? Math.max(0, Math.ceil(nextReinforcementAt - s.time))
    : 0;
  return `<section class="titan-overview" aria-label="巨兽战争状态">
    <header><strong>${esc(boss.name)}</strong><span>阶段 ${boss.phase} · ${esc(profile.phases[boss.phase - 1]?.name ?? profile.phases[0].name)}</span></header>
    ${meter(beast ? "巨兽生命" : "机体结构", boss.hp, boss.maxHp, "structure")}
    <div class="titan-intel"><span>军团在场 <b>${aliveCount}</b></span><span>可用增援 <b>${reserves}</b>${wave ? ` · ${wave} 秒` : ""}</span><span>核心设施 <b>${coreCount}</b></span><span>${Number.isFinite(s.remaining) ? "剩余 " + clock(s.remaining) : "已进行 " + clock(s.elapsed)}</span></div>
    ${boss.activeSkill ? '<div class="titan-alert">巨兽技能 · ' + esc(skillLabel(profile, boss.activeSkill)) + "</div>" : ""}
  </section>`;
}

function skillLabel(profile: ReturnType<typeof titanProfile>, key: string) {
  return profile.skills[key as keyof typeof profile.skills]?.name ?? "准备释放";
}

export function titanStatus(s: any) {
  const { boss, options } = s.titan;
  const profile = titanProfile(options.type);
  const beast = options.type === "riftback";
  const parts: Record<string, string> = profile.partLabels;
  const finisher = profile.skills.overload;
  const unlockPhase =
    "unlockPhase" in finisher ? Number(finisher.unlockPhase) : 4;
  return `<section class="titan-status" aria-label="${beast ? "巨兽部位状态" : "泰坦部件状态"}">
    ${
      options.parts
        ? `<div class="titan-parts">${Object.entries(boss.parts)
            .map(([key, part]: [string, any]) => {
              const status = percent(part.hp, part.maxHp);
              return `<span data-health="${status === 0 ? "down" : status < 34 ? "critical" : status < 71 ? "damaged" : "healthy"}">${parts[key] ?? esc(key)} <b>${status}%</b></span>`;
            })
            .join("")}</div>`
        : ""
    }
    ${
      options.role === "titan"
        ? `${meter("能量", boss.energy, boss.maxEnergy, "energy")}${meter(profile.defenseName, boss.shield, boss.maxShield, "shield")}
      <div class="titan-skills">${skills
        .map(([id, key, action]) => {
          const wait = Math.max(0, (boss.cooldowns[id] ?? 0) - s.time);
          const locked =
            id === "overload" &&
            (options.phases
              ? boss.phase < unlockPhase
              : boss.hp >= boss.maxHp * 0.45);
          return `<button type="button" data-act="${action}" ${locked || wait > 0 ? "disabled" : ""}><kbd>${key}</kbd><b>${esc(skillLabel(profile, id))}</b><small>${locked ? (options.phases ? `阶段 ${unlockPhase} 解锁` : "生命低于 45% 解锁") : wait > 0 ? wait.toFixed(1) + " 秒" : "就绪"}</small></button>`;
        })
        .join(
          "",
        )}</div><small class="titan-hint">左键 ${esc(skillLabel(profile, "punch"))} · 右键 ${profile.defenseName} · V 视角 · 滚轮 缩放</small>`
        : ""
    }
  </section>`;
}

export function titanSummary(s: any) {
  const war = s.titan;
  const title =
    (
      {
        boss:
          war.options.type === "riftback"
            ? `${esc(war.boss.name)}被击倒`
            : `${esc(war.boss.name)} 被击毁`,
        facilities: "军团核心设施全部被摧毁",
        attrition: "军团可用兵力已耗尽",
        time: `时间结束，${esc(war.boss.name)}仍然存活`,
      } as Record<string, string>
    )[war.reason] ?? "战斗结束";
  const stats = [
    [Math.round(war.boss.hp), "巨兽剩余生命"],
    [s.teamStats.blue.deaths, "军团阵亡"],
    [war.stats.infantryKills, "巨兽击倒步兵"],
    [war.stats.facilityKills, "设施损毁"],
    [war.stats.vehicleKills, "载具损毁"],
    [war.stats.playerDamage, "玩家伤害"],
    [war.boss.phase, "最高阶段"],
  ] as const;
  return `<p>${title} · 用时 ${clock(s.elapsed)}</p><div class="resultgrid">${stats.map(([n, label]) => `<b>${number(n)}<small>${label}</small></b>`).join("")}</div>`;
}

export function drawTitanMap(
  ctx: CanvasRenderingContext2D,
  war: any,
  at: (thing: any) => { x: number; y: number },
  small: boolean,
) {
  for (const site of war.structures) {
    if (site.siteType === "barrier") continue;
    const { x, y } = at(site);
    const size = site.core ? (small ? 5 : 9) : small ? 3 : 5;
    ctx.fillStyle =
      site.hp > 0 ? (site.core ? "#65d1ff" : "#75cebd") : "#687479";
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    if (!small && site.core) {
      ctx.fillStyle = site.hp > 0 ? "#dcf4ff" : "#a8b0b3";
      ctx.fillText(site.name, x + 8, y + 4);
    }
  }
  const { x, y } = at(war.boss);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-war.boss.yaw);
  ctx.fillStyle = war.boss.hp > 0 ? "#ff916b" : "#687479";
  const r = small ? 5 : 10;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r, r * 0.66);
  ctx.lineTo(0, r * 0.38);
  ctx.lineTo(-r, r * 0.66);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
