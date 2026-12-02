import { clock, escapeText as esc, teamName } from "./preferences";

const teams = ["blue", "red"] as const;
type Team = (typeof teams)[number];
type Location = { x: number; z: number };
type Lane = {
  id: string;
  name: string;
  nodes: Location[];
  towers: Record<Team, Structure[]>;
  state: Record<
    Team,
    { alive: number; towers: number; progress: number; super: boolean }
  >;
};
type Structure = Location & {
  kind: "tower" | "crystal";
  team: Team;
  hp: number;
  maxHp: number;
  shielded: boolean;
};
type Status = {
  lanes: Lane[];
  structures: Structure[];
  crystals: Record<Team, Structure>;
  wave: number;
  nextWaveAt: number;
};
const colors = { blue: "#80cdfa", red: "#fb8f80" };
const pct = (value: number) =>
  Math.max(0, Math.min(100, Math.ceil(100 * value)));
const hp = (structure: Structure) => pct(structure.hp / structure.maxHp);
const livingTowers = (siege: Status, team: Team) =>
  siege.structures.filter(
    (v) => v.team === team && v.kind === "tower" && v.hp > 0,
  ).length;

export function siegeHud(s: any) {
  const siege: Status = s.siege;
  const wave = Math.max(0, Math.ceil(siege.nextWaveAt - s.time));
  return `<div class="siege-status">
    ${teams
      .map((team) => {
        const crystal = siege.crystals[team];
        return `<div class="siege-base siege-${team}">
        <div><b>${teamName(team)}水晶</b><span>${hp(crystal)}%</span></div>
        <meter min="0" max="100" value="${hp(crystal)}" aria-label="${teamName(team)}水晶生命"></meter>
        <small>${crystal.shielded && crystal.hp > 0 ? "屏障保护" : crystal.hp > 0 ? "可攻击" : "已摧毁"} · 防御塔 ${livingTowers(siege, team)}</small>
      </div>`;
      })
      .join("")}
    <div class="siege-wave"><strong>第 ${siege.wave} 波</strong><small>援军 ${wave} 秒 · ${s.options.siege.timeLimit ? "余 " + clock(s.remaining) : clock(s.elapsed)}</small></div>
  </div>`;
}

export function siegeLanes(siege: Status) {
  return siege.lanes
    .map((lane) => {
      const counts = teams.map(
        (team) => lane.towers[team].filter((v) => v.hp > 0).length,
      );
      const states = lane.state;
      const blue = states?.blue;
      const red = states?.red;
      const title = `${lane.name} · 蓝塔 ${counts[0]} · 红塔 ${counts[1]} · 兵力 ${blue?.alive ?? 0}/${red?.alive ?? 0} · 推进 ${pct(blue?.progress ?? 0)}%/${pct(red?.progress ?? 0)}%`;
      return `<div class="siege-lane" title="${esc(title)}"><b>${esc(lane.name)}</b><span class="siege-blue">${counts[0]}${blue?.super ? "✦" : ""}</span><div class="siege-lane-line"><i style="width:${pct(blue?.progress ?? 0)}%"></i><i style="width:${pct(red?.progress ?? 0)}%"></i></div><span class="siege-red">${red?.super ? "✦" : ""}${counts[1]}</span></div>`;
    })
    .join("");
}

export function siegeScoreboard(s: any) {
  const siege: Status = s.siege;
  return `<table class="table"><thead><tr><th>阵营</th><th>水晶</th><th>余塔</th><th>击杀</th><th>阵亡</th><th>助攻</th></tr></thead><tbody>${teams.map((team) => `<tr><td>${teamName(team)}</td><td>${hp(siege.crystals[team])}%</td><td>${livingTowers(siege, team)}</td><td>${s.teamStats[team].kills}</td><td>${s.teamStats[team].deaths}</td><td>${s.teamStats[team].assists}</td></tr>`).join("")}</tbody></table>`;
}

type Project = (at: Location) => { x: number; y: number };

function trace(
  ctx: CanvasRenderingContext2D,
  route: Location[],
  project: Project,
  progress: number,
) {
  const start = project(route[0]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  let portion = Math.max(0, Math.min(1, progress)) * (route.length - 1);
  for (let i = 1; portion > 0 && i < route.length; i++, portion--) {
    const prev = project(route[i - 1]);
    const next = project(route[i]);
    const t = Math.min(1, portion);
    ctx.lineTo(prev.x + (next.x - prev.x) * t, prev.y + (next.y - prev.y) * t);
  }
  ctx.stroke();
}

export function drawSiegeMap(
  ctx: CanvasRenderingContext2D,
  siege: Status,
  project: Project,
  small = false,
) {
  ctx.save();
  for (const lane of siege.lanes) {
    if (lane.nodes.length < 2) continue;
    ctx.lineWidth = small ? 1 : 2;
    ctx.strokeStyle = "#e5e7c477";
    ctx.setLineDash([4, 4]);
    trace(ctx, lane.nodes, project, 1);
    ctx.setLineDash([]);
    for (const team of teams) {
      const stats = lane.state?.[team];
      if (!stats?.progress) continue;
      ctx.strokeStyle = colors[team] + "c4";
      ctx.lineWidth = small ? 1.4 : 2;
      trace(
        ctx,
        team === "blue" ? lane.nodes : lane.nodes.slice().reverse(),
        project,
        stats.progress,
      );
    }
    if (!small) {
      const at = project(lane.nodes[Math.floor(lane.nodes.length / 2)]);
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = "#112522";
      ctx.lineWidth = 3;
      ctx.strokeText(lane.name, at.x, at.y - 10);
      ctx.fillStyle = "#eae6cd";
      ctx.fillText(lane.name, at.x, at.y - 10);
    }
  }
  for (const structure of siege.structures) {
    const { x, y } = project(structure);
    const crystal = structure.kind === "crystal";
    const living = structure.hp > 0;
    const size = crystal ? (small ? 6 : 9) : small ? 3 : 5;
    ctx.strokeStyle = living ? colors[structure.team] : "#929c96";
    ctx.lineWidth = 1.3;
    ctx.fillStyle = living ? colors[structure.team] : "#344641";
    if (crystal) {
      ctx.beginPath();
      ctx.moveTo(x, y - size * 1.25);
      ctx.lineTo(x + size, y);
      ctx.lineTo(x, y + size * 1.25);
      ctx.lineTo(x - size, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (structure.shielded && living) {
        ctx.beginPath();
        ctx.arc(x, y, size * 1.65, 0, 2 * Math.PI);
        ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
      ctx.strokeRect(x - size, y - size, size * 2, size * 2);
    }
    if (!living) {
      ctx.beginPath();
      ctx.moveTo(x - size, y - size);
      ctx.lineTo(x + size, y + size);
      ctx.moveTo(x + size, y - size);
      ctx.lineTo(x - size, y + size);
      ctx.stroke();
    }
  }
  ctx.restore();
}
