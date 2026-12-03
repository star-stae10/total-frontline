import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  logLevel: "error",
});
const url = (await server.listen()).resolvedUrls.local[0];
let browser, page;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.FRONTLINE_BROWSER,
    args: ["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
  });
  page = await browser.newPage({ viewport: { width: 960, height: 700 } });
  const errors = [];
  page.setDefaultTimeout(25000);
  page.on("pageerror", (error) => errors.push(error.stack || error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("favicon"))
      errors.push(message.text());
  });
  await page.addInitScript(() => {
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
  });

  const screen = (name) =>
    page.waitForFunction((name) => window.frontline?.screen === name, name);
  const action = (name) => page.locator(`[data-act="${name}"]`).first();
  const field = (name) => page.locator(`#setup [name="${name}"]`);
  const deploy = async () => {
    await screen("opening");
    assert.equal(await page.evaluate(() => window.frontline.sim.tick), 0);
    await action("skip-opening").click();
    await screen("battle");
    await page.waitForFunction(
      () => document.pointerLockElement?.id === "world",
    );
  };

  await page.goto(url);
  await screen("home");
  await page.waitForFunction(
    () => window.frontline?.view?.renderer.info.render.calls > 0,
  );
  await action("setup").click();
  assert.equal(await page.locator("#capture-options").isVisible(), true);
  assert.equal(await field("siege.lanes").isDisabled(), true);
  await field("mode").selectOption("siege");
  assert.equal(await page.locator("#siege-options").isVisible(), true);
  assert.equal(await field("blue").isDisabled(), true);
  await field("mode").selectOption("conquest");
  assert.equal(await page.locator("#capture-options").isVisible(), true);
  await field("mode").selectOption("siege");
  await field("map").selectOption("city");
  await field("team").selectOption("red");
  const numbers = {
    lanes: 2,
    towers: 1,
    towerHealth: 0.25,
    towerDamage: 0.25,
    crystalHealth: 0.5,
    waveInterval: 3,
    waveSize: 1,
    maxAlive: 8,
    eliteEvery: 0,
    timeLimit: 0,
  };
  const toggles = {
    superSoldiers: true,
    vehicles: false,
    suit: false,
    growth: true,
    shield: true,
  };
  for (const [name, value] of Object.entries(numbers))
    await field(`siege.${name}`).fill(String(value));
  for (const [name, value] of Object.entries(toggles))
    await field(`siege.${name}`).setChecked(value);
  await field("respawn").fill("1");
  await page.locator("#setup button.primary").click();
  await screen("opening");
  const intro = page.locator(".siege-intro");
  const caption = (phase) =>
    intro.locator(`.opening-line[data-line="${phase}"]:visible`);
  await caption(0).getByText("每 3 秒", { exact: false }).waitFor();
  assert.equal(
    await intro.locator(".siege-intro-route").count(),
    numbers.lanes,
  );
  assert.equal(await intro.getAttribute("data-team"), "red");
  await caption(1).getByText("集中推塔", { exact: true }).waitFor();
  await caption(2).getByText("保护屏障就会解除", { exact: false }).waitFor();
  await intro.locator(".siege-intro-shield").waitFor({ state: "attached" });
  await screen("opening-ready");
  assert.equal(await page.evaluate(() => window.frontline.sim.tick), 0);
  await action("enter-opening").click();
  await screen("battle");
  await page.waitForFunction(() => document.pointerLockElement?.id === "world");
  assert.equal(await intro.count(), 0);
  console.log(
    "PASS three briefing scenes, frozen simulation and City/Red deployment",
  );

  assert.deepEqual(
    await page.evaluate(() => {
      const { sim } = window.frontline;
      return {
        map: sim.layout.id,
        team: sim.player.team,
        config: sim.options.siege,
        points: sim.points.length,
        tanks: sim.tanks.length,
      };
    }),
    {
      map: "city",
      team: "red",
      config: { ...numbers, ...toggles },
      points: 0,
      tanks: 0,
    },
  );
  await page.waitForFunction(() => {
    const { sim, view } = window.frontline;
    const models = view.siege.models;
    const home = models.get(sim.siege.crystals.red.id);
    return (
      models.size === 6 &&
      home?.root.visible &&
      home.gem.visible &&
      home.shield.visible &&
      [...models.values()].filter((model) => model.head?.visible).length > 0
    );
  });
  await page
    .locator(".siege-red")
    .getByText(/屏障保护 · 防御塔 2/)
    .waitFor();
  assert.equal(await page.locator(".siege-lane").count(), 2);
  assert.equal(await page.locator("#mini").isVisible(), true);
  assert.ok(await page.locator("#load").innerText());
  await page.waitForFunction(() => {
    const { siege } = window.frontline.sim;
    return (
      siege.wave >= 2 &&
      siege.lanes.every((lane) =>
        ["red", "blue"].every((team) => siege.countFor(team, lane).length >= 2),
      )
    );
  });
  await page
    .locator(".siege-wave")
    .getByText(/第 [2-9]\d* 波/)
    .waitFor();
  console.log("PASS setup, rendering, HUD and both teams' lane waves");

  await page.keyboard.press("k");
  await screen("commander");
  await page.locator(".command-map").waitFor();
  await page.locator(".command-map").evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement))
      throw new Error("Missing map canvas");
  });
  const commandingTick = await page.evaluate(() => window.frontline.sim.tick);
  await page.waitForFunction(
    (tick) => window.frontline.sim.tick > tick,
    commandingTick,
  );
  await page.keyboard.press("k");
  await screen("battle");
  await page.waitForFunction(() => document.pointerLockElement?.id === "world");
  console.log("PASS commander map and live simulation");

  const blueTower = await page.evaluate(
    () => window.frontline.sim.siege.lanes[0].towers.blue[0].id,
  );
  const verifyMapTowerColor = async (id, color) => {
    await page.keyboard.press("m");
    const fullMap = page.locator("#fullmap");
    await fullMap.waitFor();
    await page.waitForFunction(
      ({ id, color: [r, g, b] }) => {
        const { sim } = window.frontline;
        const target = sim.siege.structures.find(
          (structure) => structure.id === id,
        );
        const canvas = document.getElementById("fullmap");
        const x = Math.round(canvas.width * (0.5 + target.x / sim.layout.size));
        const y = Math.round(
          canvas.height * (0.5 + target.z / sim.layout.size),
        );
        // Sample the marker interior to avoid the antialiased outline and wreck X.
        const pixels = canvas.getContext("2d").getImageData(x - 3, y - 3, 7, 7);
        for (let i = 0; i < pixels.data.length; i += 4) {
          const [red, green, blue, alpha] = pixels.data.subarray(i, i + 4);
          if (red === r && green === g && blue === b && alpha === 255)
            return true;
        }
        return false;
      },
      { id, color },
    );
    await page.keyboard.press("m");
  };
  await verifyMapTowerColor(blueTower, [128, 205, 250]);

  // Use the real rifle trace from a clear position to make the hit deterministic.
  const shot = await page.evaluate(async (id) => {
    const { shootSoldier } = await import("/src/logic/combat.js");
    const { heightAt, lineOfSight, passable } =
      await import("/src/logic/spatial.js");
    const { sim } = window.frontline;
    const player = sim.player;
    const tower = sim.siege.structures.find((structure) => structure.id === id);
    const target = { x: tower.x, y: tower.y + tower.height * 0.5, z: tower.z };
    const before = tower.hp;
    const saved = {
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
      ads: player.ads,
    };
    let fired = false;
    try {
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const range = tower.radius + 4;
        const x = tower.x + Math.cos(angle) * range;
        const z = tower.z + Math.sin(angle) * range;
        const y = heightAt(x, z);
        if (!passable(x, z, 0.42) || !lineOfSight({ x, y: y + 1.6, z }, target))
          continue;
        Object.assign(player, {
          x,
          y,
          z,
          yaw: Math.atan2(x - tower.x, z - tower.z),
          pitch: Math.atan2(target.y - y - 1.6, range),
          ads: true,
        });
        fired = shootSoldier(sim, player);
        break;
      }
    } finally {
      Object.assign(player, saved);
    }
    return { fired, before, after: tower.hp };
  }, blueTower);
  assert.ok(
    shot.fired && shot.after < shot.before && shot.after > 0,
    JSON.stringify(shot),
  );

  const protectedHit = await page.evaluate(() => {
    const { sim } = window.frontline;
    const crystal = sim.siege.crystals.blue;
    return {
      accepted: sim.damage(crystal, 100, sim.player, "rifle"),
      full: crystal.hp === crystal.maxHp,
    };
  });
  assert.deepEqual(protectedHit, { accepted: false, full: true });

  await page.evaluate((id) => {
    const { sim, view } = window.frontline;
    sim.damage(
      sim.siege.structures.find((structure) => structure.id === id),
      10000,
      sim.player,
      "rifle",
    );
    // Put the opposing crystal in the renderer's update distance for the check.
    view.renderDistance = sim.layout.size;
  }, blueTower);
  await page
    .locator(".siege-base.siege-blue")
    .getByText(/可攻击 · 防御塔 1/)
    .waitFor();
  await page
    .locator("#feed")
    .getByText(/蓝军.*塔被摧毁/)
    .waitFor();
  await page.waitForFunction((id) => {
    const { sim, view } = window.frontline;
    const tower = view.siege.models.get(id);
    const crystal = view.siege.models.get(sim.siege.crystals.blue.id);
    return (
      tower.root.visible &&
      tower.wreck.visible &&
      !tower.intact.visible &&
      crystal.root.visible &&
      !crystal.shield.visible
    );
  }, blueTower);
  await page.evaluate(() => (window.frontline.view.renderDistance = 400));
  await verifyMapTowerColor(blueTower, [52, 70, 65]);
  const waveAtBreach = await page.evaluate(
    () => window.frontline.sim.siege.wave,
  );
  await page.waitForFunction(
    ({ id, wave }) => {
      const { sim } = window.frontline;
      const { siege } = sim;
      return (
        siege.wave > wave &&
        siege.structures.find((structure) => structure.id === id).hp === 0 &&
        sim.soldiers.some(
          (unit) =>
            unit.team === "red" &&
            unit.siegeRole === "super" &&
            unit.siegeLane === siege.lanes[0],
        )
      );
    },
    { id: blueTower, wave: waveAtBreach },
  );
  console.log(
    "PASS rifle trace, shield, permanent tower wreck, tactical map and super wave",
  );

  const upgrade = action("growth");
  await page.waitForFunction(
    () => !document.querySelector('[data-act="growth"]').disabled,
  );
  await page.keyboard.press(
    (await upgrade.getAttribute("data-key")).toLowerCase(),
  );
  await screen("siege-upgrade");
  assert.equal(await page.locator(".siege-upgrades article").count(), 3);
  await page.locator('.siege-upgrades [data-act^="upgrade-"]').first().click();
  await screen("battle");
  assert.equal(await page.evaluate(() => window.frontline.sim.growth.level), 1);

  await page.evaluate(() => {
    const { sim } = window.frontline;
    const enemy = sim.soldiers.find((unit) => unit.team !== sim.player.team);
    sim.player.protectedUntil = 0;
    sim.damage(sim.player, 1000, enemy, "rifle");
  });
  await screen("dead");
  await page.locator("#respawnButton:enabled").click();
  await screen("battle");
  assert.equal(await page.evaluate(() => window.frontline.sim.player.hp), 100);

  await page.evaluate(() => {
    const { sim } = window.frontline;
    sim.damage(sim.siege.crystals.blue, 50, sim.player, "rifle");
  });
  await page
    .locator("#feed")
    .getByText(/蓝军水晶受到攻击/)
    .waitFor();
  assert.ok(
    Number(await page.getByLabel("蓝军水晶生命").getAttribute("value")) < 100,
  );
  await page.evaluate(() => {
    const { sim } = window.frontline;
    window.siegeTestFinish = performance.now();
    sim.damage(sim.siege.crystals.blue, 10000, sim.player, "rifle");
  });
  await page.waitForFunction(() => {
    const { sim, view, screen } = window.frontline;
    const model = view.siege.models.get(sim.siege.crystals.blue.id);
    return (
      screen === "siege-ending" &&
      document.querySelector(".siege-ending")?.textContent ===
        "蓝军水晶已粉碎" &&
      model.wreck.visible &&
      !model.gem.visible &&
      model.shock.visible &&
      view.siege.assets.shards.count > 0 &&
      Math.abs(model.root.position.x - view.camera.position.x) < 25
    );
  });
  await screen("result");
  assert.ok(
    await page.evaluate(
      () => performance.now() - window.siegeTestFinish >= 2000,
    ),
  );
  await page.getByText(/红军摧毁了敌方基地水晶/).waitFor();
  assert.equal(await page.evaluate(() => window.frontline.sim.winner), "red");
  await action("deploy").click();
  await screen("opening");
  assert.equal(
    await page.evaluate(() => {
      const { sim } = window.frontline;
      return (
        sim.tick === 0 &&
        sim.siege.wave === 1 &&
        sim.siege.nextWaveAt === sim.options.siege.waveInterval &&
        sim.growth.level === 0 &&
        sim.siege.structures.every(
          (structure) => structure.hp === structure.maxHp,
        ) &&
        Object.values(sim.siege.crystals).every((crystal) => crystal.shielded)
      );
    }),
    true,
  );
  console.log(
    "PASS upgrade, respawn, crystal shatter and hold, result and restart reset",
  );

  await page.reload();
  await screen("home");
  await action("setup-siege").click();
  assert.equal(await field("mode").inputValue(), "siege");
  assert.equal(await field("map").inputValue(), "city");
  assert.equal(await field("team").inputValue(), "red");
  for (const [name, value] of Object.entries(numbers))
    assert.equal(await field(`siege.${name}`).inputValue(), String(value));
  for (const [name, value] of Object.entries(toggles))
    assert.equal(await field(`siege.${name}`).isChecked(), value);

  await field("mode").selectOption("timed");
  await field("map").selectOption("frontier");
  await field("team").selectOption("blue");
  await field("red").fill("2");
  await field("blue").fill("2");
  await page.locator("#setup button.primary").click();
  await screen("opening");
  assert.equal(await intro.count(), 0);
  await deploy();
  await page.waitForFunction(() => {
    const { sim, view } = window.frontline;
    return (
      sim.layout.id === "frontier" &&
      sim.player.team === "blue" &&
      sim.points.length === 5 &&
      !sim.siege &&
      view.siege.models.size === 0 &&
      sim.tick > 0
    );
  });
  assert.equal(await page.locator(".siege-status").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS saved City/Red configuration and normal Frontier/Blue capture regression",
  );
} catch (error) {
  if (page && !page.isClosed()) {
    await mkdir("test-results", { recursive: true });
    await page
      .screenshot({ path: "test-results/siege-failure.png", timeout: 5000 })
      .catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
