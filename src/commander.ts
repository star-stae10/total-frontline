import { siegeHud } from "./siege-ui";
import { CommandMap, commandColors, type Position } from "./command-map";
import {
  clock,
  escapeText as esc,
  read,
  save,
  teamName,
  weapons,
} from "./preferences";
import {
  commandNames,
  commandStates,
  squadPosition,
} from "./logic/commander.js";
import type { Battle } from "./sim.js";

type Command = keyof typeof commandNames;
type OrderState = keyof typeof commandStates;
type DraftTarget = Position | string | null;
const commandIcons: Record<Command, string> = {
  attack: "➤",
  defend: "⬟",
  move: "↗",
  rally: "◎",
  follow: "➟",
  support: "＋",
  free: "◌",
};
const targetPrompts: Partial<Record<Command, string>> = {
  attack: "选择要夺取的据点",
  defend: "选择己方据点",
  move: "点击地图选择目的地",
  rally: "点击地图选择集合位置",
  support: "选择要支援的友方小队",
};
const usesPoint = (command: Command | null) =>
  command === "attack" || command === "defend";

type Squad =
  Battle["commander"]["squads"] extends Map<string, infer Value>
    ? Value
    : never;
const autoRoles: Record<string, string> = {
  attack: "争夺",
  defend: "驻守",
  reinforce: "增援",
};

export class CommanderUI {
  readonly map: CommandMap;
  private terrain = true;
  private refreshAfter = 0;
  private status: HTMLElement;
  private roster: HTMLElement;
  private rosterSignature: string | null = null;
  private detail: HTMLElement;
  private multi = false;
  private draft: Command | null = null;
  private target: DraftTarget = null;
  private lastEvent: number;
  private statusMessage: HTMLElement;
  private targetInput: HTMLSelectElement;
  private footer: HTMLElement;
  private selectedActions: HTMLButtonElement[];

  private get canCancel() {
    return this.squads.some(
      (squad) =>
        this.map.selected.has(squad.id) &&
        ["pending", "executing"].includes(squad.order?.status),
    );
  }

  private get squads(): Squad[] {
    return [...this.sim.commander.squads.values()];
  }

  constructor(
    root: HTMLElement,
    private sim: any,
    shortcut: string,
    private tone: (success: boolean) => void,
  ) {
    this.lastEvent = sim.eventId;
    const focusPoints = sim.siege
      ? sim.siege.lanes.map((lane: any) => ({
          ...lane.nodes[Math.floor(lane.nodes.length / 2)],
          id: lane.id,
          name: lane.name,
          label: lane.name,
        }))
      : sim.points.map((pt: any) => ({ ...pt, label: pt.id }));
    root.innerHTML = `<main class="command-screen">
      <header class="command-header">
        <h2>战场指挥官</h2>
        <div class="command-overview-status"></div>
        <button data-act="resume" class="command-primary">返回战斗 · ${esc(shortcut)}</button>
      </header>
      <aside class="command-sidebar">
        <div class="command-sidebar-title"><h3>己方小队</h3><button data-select="all">全选</button><button data-select="multi" aria-pressed="false">多选</button></div>
        <div class="command-roster"></div>
      </aside>
      <section class="command-map-wrap">
        ${
          read("commander-guide", false)
            ? ""
            : `<aside class="command-tutorial" aria-label="指挥官操作引导">
          <b>先选小队，再下令</b>
          <p>点击小队或左键框选。选命令、指定目标，再确认。滚轮缩放，右键拖动；触屏可直接拖动地图。</p>
          <button data-tutorial>知道了</button>
        </aside>`
        }
        <canvas tabindex="0" class="command-map" aria-label="实时战术地图"></canvas>
        <div class="command-map-tools">
          ${focusPoints.map((pt: any) => `<button data-focus="${esc(pt.id)}" title="${esc(pt.name)}">${esc(pt.label)}</button>`).join("")}
          <button data-focus="all">全图</button>
          <button data-zoom="1" aria-label="放大地图">＋</button>
          <button data-zoom="-1" aria-label="缩小地图">－</button>
          <button data-terrain aria-pressed="false">实景</button><button data-box aria-pressed="false">框选</button>
        </div>
      </section>
      <aside class="command-sidebar"><h3>小队详情</h3><div class="command-detail"></div></aside>
      <div class="command-footer" role="group" aria-label="指挥命令">
        <div class="command-actions">${(
          Object.entries(commandNames) as [Command, string][]
        )
          .filter(([id]) => !sim.siege || !usesPoint(id))
          .map(
            ([id, name]) =>
              `<button data-order="${id}" aria-pressed="false"><span aria-hidden="true">${commandIcons[id]}</span> ${name}</button>`,
          )
          .join("")}</div>
        <div class="command-execute">
          <span class="command-hint" id="command-prompt"></span>
          <select class="command-target" aria-label="命令目标" hidden></select>
          <button data-confirm class="command-primary" disabled>确认命令</button>
          <button data-cancel disabled>取消任务</button>
        </div>
        <div class="command-message" role="status"></div>
      </div>
    </main>`;
    this.status = root.querySelector(".command-overview-status")!;
    this.roster = root.querySelector(".command-roster")!;
    this.detail = root.querySelector(".command-detail")!;
    this.footer = root.querySelector(".command-footer")!;
    this.statusMessage = root.querySelector(".command-message")!;
    this.targetInput = root.querySelector(".command-target")!;
    this.selectedActions = [
      ...this.footer.querySelectorAll<HTMLButtonElement>("[data-order]"),
    ];
    this.targetInput.addEventListener("change", () => {
      this.target = this.targetInput.value || null;
      this.refreshActions();
    });
    this.map = new CommandMap(root.querySelector(".command-map")!, sim);
    this.refreshSquads();
    this.map.onPick = (location, at, additive) => {
      const squad = sim.commander.nearestSquad(location, 16 / this.map.scale);
      if (this.draft === "move" || this.draft === "rally") {
        this.target = location;
      } else if (usesPoint(this.draft)) {
        const point = sim.points.find((pt: any) => {
          const item = this.map.point(pt);
          return Math.hypot(item.x - at.x, item.y - at.y) <= 19;
        });
        if (!point) return this.message("请点击地图上的据点标记。", false);
        this.target = point.id;
      } else if (this.draft === "support") {
        if (!squad || this.map.selected.has(squad.id))
          return this.message("请点击一支未选中的友方小队。", false);
        this.target = squad.id;
      } else {
        this.select(squad ? [squad.id] : [], additive || this.multi);
      }
      this.refreshActions();
    };
    this.map.drawOrders = (ctx) => this.drawOrders(ctx);
    this.map.onBox = (a, b, additive) => {
      const minX = Math.min(a.x, b.x),
        maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y),
        maxY = Math.max(a.y, b.y);
      const ids = this.squads
        .filter((squad) =>
          squad.members.some((member: any) => {
            if (member.hp <= 0) return false;
            const at = this.map.point(member);
            return at.x >= minX && at.x <= maxX && at.y >= minY && at.y <= maxY;
          }),
        )
        .map((squad) => squad.id);
      this.select(ids, additive || this.multi, false);
    };
    this.map.drawSquads = () => {
      const color = commandColors[sim.player.team as "blue" | "red"];
      for (const squad of this.squads) {
        const position = squadPosition(squad);
        const selected = this.map.selected.has(squad.id);
        if (!position || (!selected && this.map.scale < 0.78)) continue;
        const at = this.map.point(position);
        this.map.text(
          String(squad.id),
          at.x,
          at.y - 8,
          selected ? "#f6d591" : color,
        );
      }
    };
    root
      .querySelector(".command-screen")!
      .addEventListener("click", (event) => {
        const button = (event.target as HTMLElement).closest("button");
        if (!button) return;
        if (button.dataset.squad)
          this.select(
            [button.dataset.squad],
            this.multi || (event as MouseEvent).shiftKey,
          );
        if (button.dataset.order) {
          const command = button.dataset.order as Command;
          this.draft = this.draft === command ? null : command;
          this.target = null;
          this.refreshActions();
        }
        if (button.hasAttribute("data-confirm")) this.confirm();
        if (button.hasAttribute("data-cancel")) {
          const count = sim.commander.cancel(this.map.selected);
          if (count) {
            this.message(`已取消 ${count} 支小队的任务。`, true);
            this.tone(true);
          }
          this.refreshSquads();
          this.refreshActions();
        }
        if (button.hasAttribute("data-tutorial")) {
          save("commander-guide", true);
          button.closest(".command-tutorial")?.remove();
          this.map.canvas.focus();
        }
        if (button.dataset.select === "all")
          this.select(
            this.squads.map((squad) => squad.id),
            false,
          );
        if (button.dataset.select === "multi") {
          this.multi = !this.multi;
          button.setAttribute("aria-pressed", String(this.multi));
        }
        if (button.hasAttribute("data-box")) {
          this.map.boxMode = !this.map.boxMode;
          button.setAttribute("aria-pressed", String(this.map.boxMode));
        }
        if (button.dataset.focus) {
          const point = focusPoints.find(
            (pt: any) => pt.id === button.dataset.focus,
          );
          this.map.focus(point);
          if (point && usesPoint(this.draft)) {
            this.target = point.id;
            this.refreshActions();
          }
        }
        if (button.dataset.zoom)
          this.map.changeZoom(button.dataset.zoom === "1" ? 1.25 : 0.8);
        if (button.hasAttribute("data-terrain")) {
          this.terrain = !this.terrain;
          button.setAttribute("aria-pressed", String(!this.terrain));
        }
      });
    this.refreshActions();
  }
  private select(ids: string[], additive: boolean, toggle = true) {
    if (!additive) this.map.selected.clear();
    for (const id of ids) {
      if (additive && toggle && this.map.selected.has(id))
        this.map.selected.delete(id);
      else this.map.selected.add(id);
    }
    if (
      this.draft === "support" &&
      typeof this.target === "string" &&
      this.map.selected.has(this.target)
    )
      this.target = null;
    if (!this.map.selected.size) {
      this.draft = null;
      this.target = null;
    }
    this.refreshSquads();
    this.refreshActions();
  }

  private targetPosition(kind: Command, target: DraftTarget): Position | null {
    if (usesPoint(kind))
      return this.sim.points.find((pt: any) => pt.id === target) ?? null;
    if (kind === "support") {
      const partner = this.sim.commander.squads.get(target);
      return partner ? squadPosition(partner) : null;
    }
    if (kind === "follow") return this.sim.player;
    return typeof target === "object" ? target : null;
  }

  private drawOrders(c: CanvasRenderingContext2D) {
    const draft = this.draft
      ? this.targetPosition(this.draft, this.target)
      : null;
    const own = commandColors[this.sim.player.team as "blue" | "red"];
    for (const squad of this.squads) {
      const selected = this.map.selected.has(squad.id);
      const order = squad.order;
      const live =
        order && (order.status === "pending" || order.status === "executing");
      if (!live && !(selected && draft)) continue;
      const final =
        selected && draft
          ? draft
          : (order?.goal?.point ??
            this.targetPosition(
              order?.kind as Command,
              order?.target?.id ?? order?.target ?? null,
            ));
      if (!final) continue;
      const start = squadPosition(squad);
      const end = this.map.point(final);
      c.strokeStyle = selected ? "#f6d591" : own;
      c.globalAlpha = selected ? 0.95 : 0.5;
      c.lineWidth = selected ? 1.6 : 1;
      if (start) {
        const from = this.map.point(start);
        const guide = squad.members.find(
          (member: any) => member.hp > 0 && member.navGoal,
        );
        c.setLineDash([5, 5]);
        c.beginPath();
        c.moveTo(from.x, from.y);
        if (guide && live && !(selected && draft)) {
          const waypoint = this.map.point(guide.navGoal);
          c.lineTo(waypoint.x, waypoint.y);
        }
        c.lineTo(end.x, end.y);
        c.stroke();
        c.setLineDash([]);
      }
      c.beginPath();
      c.arc(end.x, end.y, 14, 0, Math.PI * 2);
      c.stroke();
      this.map.text(
        commandIcons[(selected && draft ? this.draft : order?.kind) as Command],
        end.x + 14,
        end.y - 11,
        selected ? "#f6d591" : own,
        13,
      );
      c.globalAlpha = 1;
    }
  }

  private refreshActions() {
    const selected = this.map.selected.size;
    for (const button of this.selectedActions) {
      button.disabled = selected === 0;
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.order === this.draft),
      );
    }
    const kind = this.draft;
    const needsTarget = kind && Boolean(targetPrompts[kind]);
    const isPoint = usesPoint(kind);
    const targetOptions = isPoint
      ? this.sim.points.filter((pt: any) =>
          kind === "defend"
            ? pt.owner === this.sim.player.team
            : pt.owner !== this.sim.player.team,
        )
      : kind === "support"
        ? this.squads.filter((squad) => !this.map.selected.has(squad.id))
        : [];
    const showSelect = isPoint || kind === "support";
    this.targetInput.hidden = !showSelect;
    if (showSelect) {
      const html =
        '<option value="">选择目标</option>' +
        targetOptions
          .map(
            (entry: { id: string; name: string }) =>
              `<option value="${esc(entry.id)}">${esc(entry.id)} · ${esc(entry.name)}</option>`,
          )
          .join("");
      if (this.targetInput.innerHTML !== html)
        this.targetInput.innerHTML = html;
      this.targetInput.value =
        typeof this.target === "string" ? this.target : "";
    }
    const label =
      typeof this.target === "object" && this.target
        ? `目标 ${Math.round(this.target.x)}, ${Math.round(this.target.z)}`
        : typeof this.target === "string" && kind
          ? ((isPoint
              ? this.sim.points.find((pt: any) => pt.id === this.target)?.name
              : this.sim.commander.squads.get(this.target)?.name) ?? "")
          : "";
    this.footer.querySelector("#command-prompt")!.textContent = !selected
      ? "选择一支或多支小队"
      : !kind
        ? `已选 ${selected} 支小队 · 选择命令`
        : label ||
          targetPrompts[kind] ||
          `向 ${selected} 支小队发布${commandNames[kind]}`;
    this.footer.querySelector<HTMLButtonElement>("[data-confirm]")!.disabled =
      !selected || !kind || (Boolean(needsTarget) && !this.target);
    this.footer.querySelector<HTMLButtonElement>("[data-cancel]")!.disabled =
      !this.canCancel;
  }

  private confirm() {
    if (!this.draft) return;
    const result = this.sim.commander.issue(
      this.map.selected,
      this.draft,
      this.target,
    );
    this.tone(result.ok);
    if (!result.ok) return this.message(result.reason, false);
    this.message(
      `已向 ${result.count} 支小队发布${commandNames[this.draft]}。`,
      true,
    );
    this.draft = null;
    this.target = null;
    this.refreshSquads();
    this.refreshActions();
  }

  private message(text: string, success: boolean) {
    this.statusMessage.textContent = text;
    this.statusMessage.dataset.state = success ? "ok" : "failed";
  }

  private refreshSquads() {
    const selected = this.map.selected;
    const list: string[] = [];
    const squads = this.squads;
    const signature = squads.map((squad) => squad.id).join(",");
    if (this.rosterSignature !== signature) {
      this.rosterSignature = signature;
      const ids = new Set(squads.map((squad) => squad.id));
      for (const id of selected) if (!ids.has(id)) selected.delete(id);
      if (!selected.size) {
        this.draft = null;
        this.target = null;
      } else if (
        this.draft === "support" &&
        typeof this.target === "string" &&
        !ids.has(this.target)
      ) {
        this.target = null;
      }
      this.roster.innerHTML =
        squads
          .map(
            (squad) =>
              `<button data-squad="${esc(squad.id)}" aria-pressed="false"><b>${esc(squad.name)}</b><span></span><small></small></button>`,
          )
          .join("") ||
        `<p class="command-hint">${this.sim.siege ? "等待基地出兵。" : "本局没有己方 AI 士兵。"}</p>`;
    }
    for (const squad of squads) {
      const at = squadPosition(squad);
      const leader = squad.members.find((member: any) => member.hp > 0);
      const squadOrder = (leader as any)?.order;
      const order = squad.order;
      const task = order
        ? `${commandNames[order.kind as Command]}${order.target?.name ? " " + order.target.name : ""} · ${order.stage && order.status === "executing" ? order.stage : commandStates[order.status as OrderState]}`
        : !leader
          ? "等待增援"
          : leader.siegeLane
            ? `推进 · ${leader.siegeLane.name}`
            : squadOrder
              ? `自主 · ${autoRoles[squadOrder.role]} ${squadOrder.point.name}`
              : "自主机动";
      const item = this.roster.querySelector<HTMLButtonElement>(
        `[data-squad="${squad.id}"]`,
      )!;
      item.setAttribute("aria-pressed", String(selected.has(squad.id)));
      item.dataset.status = order?.status ?? "";
      item.title = order?.reason ?? "";
      item.querySelector("span")!.textContent =
        `${at?.alive ?? 0}/${squad.members.length}`;
      item.querySelector("small")!.textContent = task;
      if (selected.has(squad.id))
        list.push(
          `<article><b>${esc(squad.name)}</b><small>${esc(task)}${order?.reason ? ` · ${esc(order.reason)}` : ""}</small>${selected.size === 1 ? squad.members.map((member: any) => `<div>${esc(member.name)} <span>${member.hp > 0 ? esc(weapons[member.weapon as keyof typeof weapons] ?? member.weapon) : "待增援"}</span></div>`).join("") : ""}</article>`,
        );
    }
    const content =
      list.join("") ||
      `<p class="command-hint">${teamName(this.sim.player.team)} · 选择小队查看成员与任务。</p><p class="command-hint">绿框标记可用重生点。</p>`;
    if (this.detail.innerHTML !== content) this.detail.innerHTML = content;
  }

  update(now: number) {
    this.map.render(now, this.terrain);
    if (now < this.refreshAfter) return;
    this.refreshAfter = now + 180;
    this.refreshSquads();
    this.refreshActions();
    const s = this.sim;
    const notes = s.events.filter(
      (event: any) =>
        event.id > this.lastEvent &&
        event.type === "command-status" &&
        (event.status === "completed" || event.status === "failed"),
    );
    this.lastEvent = s.eventId;
    if (notes.length) {
      const event =
        notes.find((entry: any) => entry.status === "failed") ??
        notes[notes.length - 1];
      this.message(
        notes.length > 1
          ? `${event.text}（共 ${notes.length} 项任务更新）`
          : event.text,
        event.status !== "failed",
      );
    }
    if (s.siege) {
      this.status.innerHTML =
        siegeHud(s) +
        `<span>${s.paused ? "战斗暂停" : "实时"} · 生命 ${Math.ceil(s.player.hp)}</span>`;
      return;
    }
    const time =
      s.options.mode === "timed"
        ? `剩余 ${clock(s.remaining)}`
        : `已进行 ${clock(s.elapsed)}`;
    this.status.innerHTML = `<b class="command-blue">蓝军 ${s.counts.blue}/5</b><b class="command-red">红军 ${s.counts.red}/5</b><b>${time}</b><span>${s.paused ? "战斗暂停" : s.overtime ? "加时" : s.holdTeam ? `占领保持 ${Math.ceil(s.holdTime)}秒` : "实时"} · 生命 ${Math.ceil(s.player.hp)}</span>`;
  }
}
