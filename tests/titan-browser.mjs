import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  logLevel: "error",
});
let browser, page;
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.FRONTLINE_BROWSER,
    args: ["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
  });
  page = await browser.newPage({ viewport: { width: 1080, height: 720 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack || error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("favicon"))
      errors.push(message.text());
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      "frontline.v1.settings",
      JSON.stringify({ quality: "low", shadow: "off", scale: 0.5, volume: 0 }),
    );
  });

  const screen = (name) =>
    page.waitForFunction((name) => window.frontline?.screen === name, name);
  const action = (name) => page.locator(`[data-act="${name}"]`).first();
  const field = (name) => page.locator(`#setup [name="${name}"]`);
  const start = () => page.locator("#setup button.primary").click();
  const deploy = async () => {
    await screen("opening");
    assert.equal(await page.evaluate(() => window.frontline.sim.tick), 0);
    await action("skip-opening").click();
    await screen("battle");
    await page.waitForFunction(
      () => document.pointerLockElement?.id === "world",
    );
  };
  const home = async () => {
    await page.goto(url);
    await screen("home");
  };
  const titanSetup = async (role, map, type = "titan-01") => {
    await action("setup-titan").click();
    assert.equal(await field("mode").inputValue(), "titan");
    assert.equal(await page.locator("#titan-options").isVisible(), true);
    assert.equal(await field("siege.lanes").isDisabled(), true);
    assert.equal(await field("blue").isDisabled(), true);
    await field("map").selectOption(map);
    await field("titan.role").selectOption(role);
    await field("titan.type").selectOption(type);
    await field("titan.soldiers").fill("15");
    await field("titan.reserves").fill("31");
  };

  await home();
  await titanSetup("titan", "city");
  await start();
  await deploy();
  await page.getByRole("region", { name: "巨兽战争状态" }).waitFor();
  await page.getByRole("region", { name: "泰坦部件状态" }).waitFor();
  await page.waitForFunction(() => {
    const { sim, view } = window.frontline;
    const model = view.titan.model;
    return (
      sim.layout.id === "city" &&
      sim.titan.options.role === "titan" &&
      sim.titan.reserves === 31 &&
      sim.titan.boss.height === 30 &&
      sim.soldiers.length === 15 &&
      view.titan.group.visible &&
      model?.root?.visible &&
      model.root.scale.y === 30 &&
      view.titan.sites.size > 0 &&
      view.renderer.info.render.calls > 0
    );
  });
  const begin = await page.evaluate(() => {
    const { x, z } = window.frontline.sim.titan.boss;
    return { x, z };
  });
  await page.keyboard.down("w");
  await page.waitForFunction((begin) => {
    const { x, z } = window.frontline.sim.titan.boss;
    return Math.hypot(x - begin.x, z - begin.z) > 2;
  }, begin);
  await page.keyboard.up("w");
  await page.keyboard.press("q");
  await page.waitForFunction(() => {
    const { sim } = window.frontline;
    const { boss } = sim.titan;
    return boss.cooldowns.cannon > sim.time && boss.energy < boss.maxEnergy;
  });
  assert.equal(await action("titanCannon").isDisabled(), true);
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/titan-city.png" });
  await page.keyboard.press("m");
  await page.locator("#fullmap").waitFor();
  await page.keyboard.press("m");
  assert.equal(await page.locator("#fullmap").count(), 0);
  console.log(
    "PASS City / Titan, live 3D model, HUD, pointer lock, movement, cannon cooldown and map",
  );

  // Trigger the finishing blow directly so the ending and restart run through the normal UI.
  await page.evaluate(() => {
    const { sim } = window.frontline;
    sim.damage(
      sim.titan.boss,
      sim.titan.boss.maxHp * 1000,
      sim.soldiers[0],
      "tank",
      "core",
    );
  });
  await screen("titan-ending");
  await page.waitForFunction(
    () => window.frontline.view.titan.model.fallAge > 0,
  );
  await screen("result");
  await page.getByRole("heading", { name: "人类军团获胜" }).waitFor();
  await action("deploy").click();
  await screen("opening");
  assert.equal(
    await page.evaluate(() => {
      const { sim } = window.frontline;
      return (
        sim.tick === 0 &&
        sim.winner === null &&
        sim.titan.reserves === 31 &&
        sim.titan.boss.hp === sim.titan.boss.maxHp &&
        sim.titan.structures.every((site) => site.hp === site.maxHp)
      );
    }),
    true,
  );
  console.log("PASS visible Titan fall, human victory and clean restart");

  for (const role of ["human", "spectate"]) {
    await home();
    await titanSetup(role, "frontier");
    await start();
    await deploy();
    const initial = await page.evaluate(() => {
      const { sim } = window.frontline;
      const { x, z } = sim.titan.boss;
      return {
        x,
        z,
        role: sim.titan.options.role,
        isPlayer: sim.player.isPlayer,
      };
    });
    assert.equal(initial.role, role);
    assert.equal(initial.isPlayer, role === "human");
    await page.waitForFunction((initial) => {
      const { sim } = window.frontline;
      const { x, z } = sim.titan.boss;
      return (
        sim.layout.id === "frontier" &&
        Math.hypot(x - initial.x, z - initial.z) > 2
      );
    }, initial);
    console.log(`PASS Frontier / ${role}, Titan AI advances`);
  }

  await home();
  await titanSetup("human", "city", "riftback");
  await page
    .locator("#setup-briefing")
    .getByText("裂脊兽", { exact: true })
    .waitFor();
  await start();
  await screen("opening");
  await page
    .locator(".opening-line:visible")
    .getByText(/裂脊兽/)
    .waitFor();
  await deploy();
  await page
    .locator(".titan-overview")
    .getByText("裂脊兽", { exact: true })
    .waitFor();
  await page.waitForFunction(() => {
    const { sim, view } = window.frontline;
    return (
      sim.titan.boss.type === "riftback" &&
      sim.titan.boss.isPlayer === false &&
      sim.player.isPlayer &&
      view.titan.model?.root.visible &&
      view.titan.model.root.scale.y === sim.titan.boss.height
    );
  });
  await page.waitForFunction(
    () => window.frontline.sim.titan.boss.motionSpeed > 1,
  );
  await page.screenshot({ path: "test-results/riftback-human.png" });
  await home();
  await action("setup-titan").click();
  assert.equal(await field("titan.type").inputValue(), "riftback");
  await field("titan.role").selectOption("titan");
  await start();
  await deploy();
  await page.getByRole("region", { name: "巨兽部位状态" }).waitFor();
  await action("titanCannon").getByText("裂源吐息").waitFor();
  await page.keyboard.press("q");
  await page.waitForFunction(() => {
    const { sim } = window.frontline;
    return (
      sim.titan.boss.type === "riftback" &&
      sim.titan.boss.cooldowns.cannon > sim.time &&
      sim.titan.boss.energy < sim.titan.boss.maxEnergy
    );
  });
  await page.screenshot({ path: "test-results/riftback-player.png" });
  console.log(
    "PASS Riftback opponent, model and AI, saved selection and controllable breath",
  );

  for (const mode of ["timed", "siege"]) {
    await home();
    await action("setup").click();
    await field("mode").selectOption(mode);
    assert.equal(await field("titan.role").isDisabled(), true);
    if (mode === "timed") {
      await field("blue").fill("4");
      await field("red").fill("4");
    } else {
      await field("siege.lanes").fill("1");
      await field("siege.towers").fill("1");
    }
    await start();
    await deploy();
    assert.equal(
      await page.evaluate((mode) => {
        const { sim } = window.frontline;
        return (
          sim.options.mode === mode &&
          !sim.titan &&
          (mode === "siege" ? Boolean(sim.siege) : sim.points.length === 5)
        );
      }, mode),
      true,
    );
    console.log(`PASS previous mode still deploys: ${mode}`);
  }
  assert.deepEqual(errors, []);
} catch (error) {
  await mkdir("test-results", { recursive: true });
  await page
    ?.screenshot({
      path: "test-results/titan-browser-failure.png",
      timeout: 5000,
    })
    .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
