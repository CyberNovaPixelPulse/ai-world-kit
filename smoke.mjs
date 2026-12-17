import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = process.argv[2],
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio", "--enable-unsafe-swiftshader"],
  });
try {
  const p = await browser.newPage({
    viewport: { width: 1024, height: 600 },
    offline: true,
    serviceWorkers: "block",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(pathToFileURL(dir + "/index.html").href);
  await p.waitForFunction(() => window.kit?.stats().calls > 0, null, {
    timeout: 12000,
  });
  await p.screenshot({ path: dir + "/walk.png" });
  const start = await p.evaluate(() => kit.pose());
  await p.keyboard.down("w");
  await p.waitForFunction(
    (s) => Math.hypot(kit.pose()[0] - s[0], kit.pose()[2] - s[2]) > 0.2,
    start,
    { timeout: 5000 },
  );
  await p.keyboard.up("w");
  const replay = await p.evaluate(() => kit.replay());
  await p.keyboard.press("m");
  await p.waitForFunction(() => kit.stats().overview);
  await p.screenshot({ path: dir + "/overview.png" });
  const result = { replay, errors, stats: await p.evaluate(() => kit.stats()) };
  fs.writeFileSync(dir + "/walk.json", JSON.stringify(result));
  console.log(
    JSON.stringify({
      errors,
      checkpoints: replay.length,
      worst: Math.max(...replay.map((x) => x.error)),
    }),
  );
  assert(!errors.length && replay.every((p) => p.error <= 0.5));
} finally {
  await browser.close();
}
