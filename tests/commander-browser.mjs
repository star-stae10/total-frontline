import assert from "node:assert/strict";
import { chromium, devices } from "@playwright/test";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  logLevel: "error",
});
await server.listen();
const executablePath = process.env.FRONTLINE_BROWSER;
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
  });
  const errors = [];
  async function launch(team, map, commanderPause, viewport) {
    const mobile = viewport.width < 600;
    const page = await browser.newPage({
      ...(mobile ? devices["iPhone 13"] : {}),
      viewport,
      deviceScaleFactor: 1,
    });
    page.setDefaultTimeout(25000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(
      ({ team, map, commanderPause }) => {
        localStorage.setItem(
          "frontline.v1.setup",
          JSON.stringify({
            team,
            map,
            commanderPause,
            blue: 9,
            red: 9,
            duration: 600,
          }),
        );
        localStorage.setItem(
          "frontline.v1.settings",
          JSON.stringify({
            quality: "low",
            shadow: "off",
            scale: 0.5,
            distance: 400,
            volume: 0,
          }),
        );
      },
      { team, map, commanderPause },
    );
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(
      () => window.frontline?.view?.renderer?.info.render.calls > 0,
    );
    await page.locator('[data-act="deploy"]').first().click();
    await page.locator('[data-act="skip-opening"]').click();
    return page;
  }
  const waitScreen = (page, expected) =>
    page.waitForFunction(
      (expected) => window.frontline.screen === expected,
      expected,
    );
  const desktop = await launch("blue", "frontier", false, {
    width: 920,
    height: 630,
  });
  await waitScreen(desktop, "battle");
  const originalYaw = await desktop.evaluate(
    () => window.frontline.sim.player.yaw,
  );
  await desktop.keyboard.press("k");
  await waitScreen(desktop, "commander");
  const map = desktop.locator(".command-map");
  await map.waitFor();
  assert.equal(await desktop.evaluate(() => document.pointerLockElement), null);
  const tick = await desktop.evaluate(() => window.frontline.sim.tick);
  await desktop.waitForFunction(
    (tick) => window.frontline.sim.tick > tick,
    tick,
  );
  await desktop.waitForFunction(
    () => window.frontline.view.camera.position.y > 500,
  );
  await desktop.locator("[data-tutorial]").click();
  await desktop.locator("[data-terrain]").click();
  const earlierHeight = await desktop.evaluate(
    () => window.frontline.view.camera.position.y,
  );
  await desktop.locator('[data-zoom="1"]').click();
  await desktop.waitForFunction(
    (height) => window.frontline.view.camera.position.y < height - 40,
    earlierHeight,
  );
  const beforePan = await desktop.evaluate(
    () => window.frontline.view.camera.position.x,
  );
  const bounds = await map.boundingBox();
  const middleX = bounds.x + bounds.width / 2;
  const middleY = bounds.y + bounds.height / 2;
  await desktop.mouse.move(middleX, middleY);
  await desktop.mouse.down({ button: "right" });
  await desktop.mouse.move(middleX + 55, middleY + 10, { steps: 4 });
  await desktop.mouse.up({ button: "right" });
  await desktop.waitForFunction(
    (x) => Math.abs(window.frontline.view.camera.position.x - x) > 25,
    beforePan,
  );

  await desktop.locator('[data-focus="all"]').click();
  const mapBox = await map.boundingBox();
  const plotted = await desktop.evaluate(({ width, height }) => {
    const { sim } = window.frontline;
    const unit = sim.soldiers.find(
      (unit) => unit !== sim.player && unit.team === sim.player.team,
    );
    const scale = Math.min(width, height) / sim.layout.size;
    return { x: width / 2 + unit.x * scale, y: height / 2 + unit.z * scale };
  }, mapBox);
  await desktop.mouse.click(mapBox.x + plotted.x, mapBox.y + plotted.y);
  assert.equal(
    await desktop.locator('[data-squad][aria-pressed="true"]').count(),
    1,
  );
  await desktop.mouse.move(mapBox.x + 15, mapBox.y + 25);
  await desktop.mouse.down();
  await desktop.mouse.move(
    mapBox.x + mapBox.width - 15,
    mapBox.y + mapBox.height - 65,
    { steps: 3 },
  );
  await desktop.mouse.up();
  assert.ok(
    (await desktop.locator('[data-squad][aria-pressed="true"]').count()) > 1,
  );

  await desktop.locator('[data-squad="1"]').click();
  await desktop.locator('[data-squad="2"]').click({ modifiers: ["Shift"] });
  assert.equal(
    await desktop.locator('[data-squad][aria-pressed="true"]').count(),
    2,
  );
  await desktop.locator('[data-order="attack"]').click();
  await desktop.locator(".command-target").selectOption("C");
  await desktop.locator("[data-confirm]").click();
  await desktop.waitForFunction(() =>
    ["1", "2"].every(
      (id) =>
        window.frontline.sim.commander.squads.get(id).order?.status ===
        "executing",
    ),
  );
  await desktop.locator('[data-order="follow"]').click();
  await desktop.locator("[data-confirm]").click();
  await desktop.waitForFunction(() =>
    ["1", "2"].every(
      (id) =>
        window.frontline.sim.commander.squads.get(id).order?.kind === "follow",
    ),
  );
  await desktop.locator("[data-cancel]").click();
  assert.equal(await desktop.locator('[data-status="canceled"]').count(), 2);
  await desktop.keyboard.press("k");
  await waitScreen(desktop, "battle");
  await desktop.waitForFunction(
    () =>
      !!document.pointerLockElement &&
      window.frontline.view.camera.position.y < 200,
  );
  assert.equal(
    await desktop.evaluate(() => window.frontline.sim.player.yaw),
    originalYaw,
  );
  await desktop.keyboard.press("k");
  await waitScreen(desktop, "commander");
  assert.equal(await desktop.locator(".command-tutorial").count(), 0);
  await desktop.evaluate(() => {
    const { sim } = window.frontline;
    sim.damage(sim.player, 200);
  });
  await waitScreen(desktop, "dead");
  await desktop.locator("#respawnButton").waitFor();
  await desktop.close();

  const phone = await launch("red", "city", true, { width: 390, height: 750 });
  await waitScreen(phone, "battle");
  await phone.locator('[data-touch="commander"]').tap();
  await waitScreen(phone, "commander");
  const before = await phone.evaluate(() => window.frontline.sim.tick);
  await phone.waitForTimeout(550);
  assert.equal(await phone.evaluate(() => window.frontline.sim.tick), before);
  assert.match(
    await phone.locator(".command-overview-status").innerText(),
    /战斗暂停/,
  );
  assert.equal(
    await phone
      .locator(".command-map")
      .evaluate((el) => el.getBoundingClientRect().width > 300),
    true,
  );
  await phone.locator('[data-select="all"]').tap();
  await phone.locator('[data-order="defend"]').tap();
  const owned = await phone.evaluate(
    () => window.frontline.sim.points.find((point) => point.owner === "red").id,
  );
  await phone.locator(".command-target").selectOption(owned);
  await phone.locator("[data-confirm]").tap();
  await phone.waitForFunction(() =>
    [...window.frontline.sim.commander.squads.values()].every(
      (squad) => squad.order?.status === "pending",
    ),
  );
  await phone.locator('[data-act="resume"]').tap();
  await waitScreen(phone, "battle");
  await phone.waitForFunction(() =>
    [...window.frontline.sim.commander.squads.values()].every(
      (squad) => squad.order?.status === "executing",
    ),
  );
  await phone.close();

  assert.deepEqual(errors, []);
  console.log(
    "PASS commander browser flow on desktop/frontier/blue and touch/city/red",
  );
} finally {
  await browser?.close();
  await server.close();
}
