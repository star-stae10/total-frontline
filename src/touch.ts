const button = (action: string, label: string, style = "") =>
  `<button type="button" data-touch="${action}" class="${style}">${label}</button>`;

export class TouchInput {
  readonly panel = document.createElement("div");
  readonly pressed = new Set<string>();
  enabled =
    matchMedia("(pointer: coarse)").matches ||
    (navigator.maxTouchPoints > 0 && !matchMedia("(hover: hover)").matches);
  forward = 0;
  right = 0;
  private stick: HTMLElement;
  private thumb: HTMLElement;
  private movePointer: number | null = null;
  private lookPointer: number | null = null;
  private lookX = 0;
  private lookY = 0;
  private buttons = new Map<number, HTMLButtonElement>();

  constructor(
    private canvas: HTMLCanvasElement,
    private active: () => boolean,
    private gameplay: () => boolean,
    private press: (key: string) => void,
    private look: (x: number, y: number) => void,
  ) {
    this.panel.id = "touch-controls";
    this.panel.setAttribute("aria-label", "触屏操作");
    this.panel.innerHTML = `
      <div class="touch-tools">
        ${button("map", "地图")}${button("touchScore", "战绩")}
        ${button("commander", "指挥")}${button("camera", "视角")}${button("pause", "暂停")}
      </div>
      <div class="touch-move">
        ${button("sprint", "冲刺")}
        <div class="touch-stick" aria-label="移动摇杆"><i></i></div>
      </div>
      <div class="touch-actions">
        ${button("grenade", "手雷")}${button("drop", "丢枪")}${button("supply", "配装")}
        ${button("swap", "切枪")}${button("reload", "换弹")}${button("interact", "交互")}
        ${button("jump", "跳跃")}${button("crouch", "蹲伏")}${button("shoot", "开火", "touch-fire")}
        ${button("aim", "瞄准")}${button("suit", "战衣")}
      </div>`;
    this.stick = this.panel.querySelector<HTMLElement>(".touch-stick")!;
    this.thumb = this.stick.querySelector<HTMLElement>("i")!;
    document.body.append(this.panel);
    this.sync();
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !this.enabled &&
          event.pointerType === "touch" &&
          !document.pointerLockElement
        ) {
          this.enabled = true;
          this.sync();
        }
      },
      { capture: true },
    );

    this.stick.addEventListener("pointerdown", (event) => {
      if (!this.gameplay() || this.movePointer !== null) return;
      event.preventDefault();
      this.stick.setPointerCapture(event.pointerId);
      this.movePointer = event.pointerId;
      this.moveStick(event);
    });
    this.stick.addEventListener("pointermove", (event) => {
      if (event.pointerId === this.movePointer) this.moveStick(event);
    });
    this.canvas.addEventListener("pointerdown", (event) => {
      if (
        !this.enabled ||
        !this.active() ||
        !this.gameplay() ||
        event.pointerType !== "touch" ||
        this.lookPointer !== null ||
        event.clientX <
          this.canvas.getBoundingClientRect().left + this.canvas.clientWidth / 2
      )
        return;
      event.preventDefault();
      this.canvas.setPointerCapture(event.pointerId);
      this.lookPointer = event.pointerId;
      this.lookX = event.clientX;
      this.lookY = event.clientY;
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (event.pointerId !== this.lookPointer) return;
      this.look(event.clientX - this.lookX, event.clientY - this.lookY);
      this.lookX = event.clientX;
      this.lookY = event.clientY;
    });

    this.panel.addEventListener("pointerdown", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        "button[data-touch]",
      );
      if (!button || !this.active() || event.button !== 0) return;
      event.preventDefault();
      const action = button.dataset.touch!;
      if (this.pressed.has(action)) return;
      button.setPointerCapture(event.pointerId);
      this.buttons.set(event.pointerId, button);
      button.classList.add("held");
      this.pressed.add(action);
      this.press(action);
    });
    this.panel.addEventListener("click", (event) => {
      if (event.detail !== 0 || !this.active()) return;
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        "button[data-touch]",
      );
      if (button) this.press(button.dataset.touch!);
    });

    for (const target of [this.panel, this.canvas]) {
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
        target.addEventListener(name, (event) =>
          this.release((event as PointerEvent).pointerId),
        );
    }
  }

  sync(overlay = "", flight = false) {
    document.body.classList.toggle("touch-mode", this.enabled);
    this.panel.hidden = !this.enabled || !this.active();
    this.panel.dataset.overlay = overlay;
    this.panel.querySelector<HTMLElement>('[data-touch="jump"]')!.textContent =
      flight ? "上升" : "跳跃";
    this.panel.querySelector<HTMLElement>(
      '[data-touch="crouch"]',
    )!.textContent = flight ? "下降" : "蹲伏";
    this.panel
      .querySelector<HTMLElement>('[data-touch="map"]')!
      .setAttribute("aria-pressed", String(overlay === "map"));
    this.panel
      .querySelector<HTMLElement>('[data-touch="touchScore"]')!
      .setAttribute("aria-pressed", String(overlay === "score"));
  }

  clear() {
    for (const [id, button] of this.buttons) {
      this.release(id);
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
    }
    for (const [id, element] of [
      [this.movePointer, this.stick],
      [this.lookPointer, this.canvas],
    ] as const) {
      if (id === null) continue;
      this.release(id);
      if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
    }
  }

  private moveStick(event: PointerEvent) {
    const box = this.stick.getBoundingClientRect();
    const radius = box.width * 0.31;
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    const distance = Math.hypot(x, y);
    const travel = Math.min(radius, distance);
    const strength = Math.max(0, (travel / radius - 0.12) / 0.88);
    this.right = distance ? (x / distance) * strength : 0;
    this.forward = distance ? (-y / distance) * strength : 0;
    this.setThumb(this.right * radius, -this.forward * radius);
  }

  private setThumb(x: number, y: number) {
    this.thumb.style.transform = `translate(${x}px, ${y}px)`;
  }

  private release(id: number) {
    if (this.movePointer === id) {
      this.movePointer = null;
      this.right = this.forward = 0;
      this.setThumb(0, 0);
    }
    if (this.lookPointer === id) this.lookPointer = null;
    const button = this.buttons.get(id);
    if (!button) return;
    this.buttons.delete(id);
    this.pressed.delete(button.dataset.touch!);
    button.classList.remove("held");
  }
}
