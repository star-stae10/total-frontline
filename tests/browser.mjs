import { chromium } from "@playwright/test";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
const out = "test-results";
await mkdir(out, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  logLevel: "error",
});
await server.listen();
const url = server.resolvedUrls.local[0];
let browser, currentPage;
try {
  browser = await chromium.launch({
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  currentPage = page;
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.stack || e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("favicon"))
      errors.push(m.text() + " " + m.location().url);
  });
  const click = (a) =>
    page
      .locator('[data-act="' + a + '"]')
      .first()
      .click();
  const waitScreen = (name) =>
    page.waitForFunction((n) => window.frontline?.screen === n, name, {
      timeout: 45000,
    });
  const playing = () =>
    page.waitForFunction(
      () => document.pointerLockElement?.id === "world",
      null,
      { timeout: 10000 },
    );
  const deployFromSetup = async ({ verifyFrozen = false } = {}) => {
    await page.locator("#setup button.primary").click();
    await waitScreen("opening");
    const skip = page.locator('[data-act="skip-opening"]');
    await skip.waitFor();
    if (verifyFrozen) {
      const beforeSkip = await page.evaluate(async () => {
        // Give the active simulation loop several chances to step.
        for (let i = 0; i < 4; i++)
          await new Promise((resolve) => requestAnimationFrame(resolve));
        const { screen, sim } = window.frontline;
        return {
          screen,
          tick: sim?.tick ?? 0,
          elapsed: sim?.elapsed ?? 0,
          locked: Boolean(document.pointerLockElement),
        };
      });
      assert.deepEqual(beforeSkip, {
        screen: "opening",
        tick: 0,
        elapsed: 0,
        locked: false,
      });
    }
    await skip.click();
    await waitScreen("battle");
    await playing();
    await page.waitForFunction(() => window.frontline?.sim?.tick > 0);
  };
  const state = () =>
    page.evaluate(() => {
      const s = window.frontline.sim,
        p = s.player;
      return {
        elapsed: s.elapsed,
        x: p.x,
        z: p.z,
        ammo: p.ammo,
        slot: p.activeSlot,
        grenades: p.grenades,
        tank: p.tankId,
        hp: p.hp,
      };
    });
  await page.goto(url);
  await waitScreen("home");
  await page.waitForFunction(
    () => window.frontline.view?.renderer?.info.render.calls > 0,
    null,
    { timeout: 20000 },
  );
  await page.screenshot({ path: out + "/menu.png" });
  for (const act of ["guide", "armory", "history"]) {
    await click(act);
    await waitScreen(act);
    await click("home");
  }
  await click("settings");
  await page.locator("[name=fps]").check();
  await page.locator("#settings button.primary").click();
  await page.reload();
  await waitScreen("home");
  await click("settings");
  assert(await page.locator("[name=fps]").isChecked());
  await click("home");
  await click("setup");
  for (const [name, v] of Object.entries({
    duration: 22,
    blue: 3,
    red: 3,
    respawn: 1,
  }))
    await page.locator("[name=" + name + "]").fill(String(v));
  await page.locator("[name=team]").selectOption("red");
  await deployFromSetup({ verifyFrozen: true });
  await page.waitForFunction(() => window.frontline.sim.elapsed > 0.3);
  await page.screenshot({ path: out + "/battle.png" });
  await page.keyboard.press("b");
  await waitScreen("supply");
  await click("equip-smg");
  await waitScreen("battle");
  await playing();
  assert.equal(
    await page.evaluate(() => window.frontline.sim.player.weapon),
    "smg",
  );
  const initial = await state();
  await page.keyboard.down("w");
  await page.waitForFunction(
    (s) =>
      Math.hypot(
        window.frontline.sim.player.x - s.x,
        window.frontline.sim.player.z - s.z,
      ) > 2.6,
    initial,
  );
  await page.keyboard.up("w");
  await page.keyboard.down("e");
  await page.waitForFunction(() => !!window.frontline.sim.player.tankId);
  await page.keyboard.up("e");
  const crew = await state();
  await page.keyboard.down("w");
  await page.waitForFunction(
    (s) =>
      Math.hypot(
        window.frontline.sim.player.x - s.x,
        window.frontline.sim.player.z - s.z,
      ) > 4,
    crew,
  );
  await page.keyboard.up("w");
  await page.mouse.down();
  await page.waitForFunction(() =>
    window.frontline.sim.events.some(
      (e) => e.type === "shot" && e.sourceId === window.frontline.sim.player.id,
    ),
  );
  await page.mouse.up();
  await page.keyboard.press("e");
  await page.waitForFunction(() => !window.frontline.sim.player.tankId);
  const before = await state();
  await page.mouse.down();
  await page.waitForFunction(
    (a) => window.frontline.sim.player.ammo < a,
    before.ammo,
  );
  await page.mouse.up();
  await page.keyboard.press("r");
  await page.waitForFunction(
    (a) => window.frontline.sim.player.ammo === a,
    before.ammo,
  );
  await page.keyboard.press("2");
  await page.waitForFunction(
    () => window.frontline.sim.player.activeSlot === 2,
  );
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.frontline.sim.player.grenades === 1);
  await page.keyboard.press("m");
  await page.locator("#fullmap").waitFor();
  await page.keyboard.press("m");
  await page.keyboard.down("Tab");
  await page.locator("#scoretable").waitFor();
  await page.keyboard.up("Tab");
  await page.evaluate(() => document.exitPointerLock());
  await waitScreen("pause");
  const paused = await state();
  await page.waitForTimeout(400);
  assert.deepEqual(await state(), paused);
  await click("resume");
  await playing();
  // Deliver deterministic incoming damage, then exercise the normal death/deployment UI.
  await page.evaluate(() => {
    const s = window.frontline.sim;
    s.damage(
      s.player,
      200,
      s.soldiers.find((b) => b.team !== s.player.team),
      "rifle",
    );
  });
  await waitScreen("dead");
  await page.locator("#respawnButton:enabled").click();
  await waitScreen("battle");
  await playing();
  assert.equal((await state()).hp, 100);
  await waitScreen("result");
  await page.screenshot({ path: out + "/result.png" });
  await click("home");
  await click("history");
  assert.match(await page.locator(".panel").innerText(), /累计完成 1 局/);
  await click("home");
  const report = {
    browser: browser.version(),
    cpu: os.cpus()[0]?.model,
    ramGiB: Math.round(os.totalmem() / 2 ** 30),
    samples: [],
  };
  for (const config of [
    { size: 12, quality: "low", width: 1280, height: 720 },
    { size: 30, quality: "medium", width: 1920, height: 1080 },
    { size: 30, quality: "medium", width: 1920, height: 1080, front: true },
  ]) {
    await page.setViewportSize({ width: config.width, height: config.height });
    await click("settings");
    await page.locator("[name=quality]").selectOption(config.quality);
    await page.locator("#settings button.primary").click();
    await click("setup");
    for (const team of ["blue", "red"])
      await page.locator("[name=" + team + "]").fill(String(config.size));
    await page.locator("[name=duration]").fill("600");
    await deployFromSetup();
    if (config.front) {
      // Warm the ordinary simulation, then put the profiling camera at the central objective.
      await page.evaluate(() => {
        const s = window.frontline.sim;
        for (let i = 0; i < 75; i++) s.step(1, {});
        const c = s.points.find((pt) => pt.id === "C");
        Object.assign(s.player, {
          x: c.x,
          y: 2.9,
          z: c.z,
          hp: 100,
          protectedUntil: s.elapsed + 12,
        });
      });
    }
    await page.waitForTimeout(1000);
    const metrics = await page.evaluate(async () => {
      const v = window.frontline.view,
        r = v.renderer,
        gl = r.getContext(),
        ext = gl.getExtension("WEBGL_debug_renderer_info"),
        frames = [];
      let previous = performance.now();
      const start = previous;
      await new Promise((resolve) => {
        function tick(now) {
          if (now > previous) frames.push(now - previous);
          previous = now;
          if (now - start >= 5500) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const elapsed = (previous - start) / 1000;
      frames.sort((a, b) => a - b);
      return {
        seconds: elapsed,
        frames: frames.length,
        fps: frames.length / elapsed,
        p95ms: frames[Math.floor(frames.length * 0.95)],
        renderer: ext
          ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER),
        drawCalls: r.info.render.calls,
        triangles: r.info.render.triangles,
        simSeconds: window.frontline.sim.elapsed,
        kills:
          window.frontline.sim.teamStats.blue.kills +
          window.frontline.sim.teamStats.red.kills,
        soldiers: window.frontline.sim.soldiers.length,
        viewport: [innerWidth, innerHeight],
        buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      };
    });
    report.samples.push({ ...config, ...metrics });
    await page.evaluate(() => document.exitPointerLock());
    await waitScreen("pause");
    await click("abandon");
    await click("home");
  }
  await writeFile(out + "/browser.json", JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
  console.log("PASS browser flow", JSON.stringify(report, null, 2));
} catch (e) {
  console.error(
    "State at failure:",
    await currentPage
      ?.evaluate(() => ({
        screen: window.frontline?.screen,
        time: window.frontline?.sim?.time,
        remaining: window.frontline?.sim?.remaining,
        paused: window.frontline?.sim?.paused,
        locked: !!document.pointerLockElement,
        body: document.body.innerText.slice(0, 500),
      }))
      .catch(() => null),
  );
  throw e;
} finally {
  await browser?.close();
  await server.close();
}
