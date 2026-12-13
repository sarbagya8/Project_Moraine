import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { generateVAPIDKeys } from "web-push";
import { simulation } from "./local-backend.mjs";
import { fixture } from "./fixtures.mjs";
import { base, qaEnv } from "./qa-env.mjs";
import { runReview } from "../src/lib/sentinel.ts";

assert.ok(existsSync(".next-review/BUILD_ID"), "Run npm run build:qa first");
const out = "docs/review/after";
mkdirSync(out, { recursive: true });
const { db, events, locations, subscriptions } = simulation();
db.listen(3158, "127.0.0.1");
await once(db, "listening");
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3167"],
  { env: qaEnv, windowsHide: true, stdio: ["ignore", "ignore", "inherit"] },
);
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error("Test server did not start");
    if (
      await fetch(base + "/api/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(200);
  }
  const auth = { authorization: "Bearer " + qaEnv.MONITOR_TOKEN };
  async function probe() {
    const r = await fetch(base + "/api/sentinel", { headers: auth });
    assert.equal(r.status, 200, "Expected the isolated test server");
    return (await r.json()).data;
  }
  assert.equal((await probe()).database, "healthy");
  const report = await runReview({
    url: base,
    email: qaEnv.MONITOR_EMAIL,
    password: qaEnv.MONITOR_PASSWORD,
    kind: "scheduled",
    runId: "scheduled-123",
    probe,
  });
  console.log(report);
  assert.equal(report.checks.authentication, "healthy");
  assert.equal(report.checks.website, "healthy");
  assert.equal(report.checks.image, "healthy");
  for (const expected of [true, false]) {
    const r = await fetch(base + "/api/sentinel", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
    assert.equal((await r.json()).data.stored, expected);
  }
  browser = await chromium.launch({ executablePath: process.env.PW_BIN });
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 945 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(11500);
  const errors = [],
    overflow = [],
    perf = [],
    measurements = [];
  let checks = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  const sample = fixture();
  const id = sample.authority.emergencies[0].id;
  let mode = "normal";
  let cases = false;
  let tiles = process.env.CHECK_TILES === "true";
  let emergencyRequests = 0;
  const intercept = async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) {
      if (tiles && /\.tile\.opentopomap\.org$|^tile\.openstreetmap\.org$/.test(u.hostname))
        return route.continue();
      return route.abort();
    }
    if (!tiles && u.pathname.startsWith("/terrain/")) return route.abort();
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (u.pathname === "/api/authority/overview") return ok(sample.authority);
    if (u.pathname === "/api/trekker/me") {
      const t = structuredClone(sample.trekker);
      if (mode === "missing") {
        t.device = null;
        t.latestReading = null;
        t.readingHistory = [];
        t.latestLocation = null;
      }
      if (mode === "stale") {
        t.latestReading = sample.authority.trekkers[1].latestReading;
        t.latestLocation = sample.authority.trekkers[1].latestLocation;
      }
      if (mode === "offline") return route.abort();
      if (events.length)
        t.emergencies = [
          {
            id,
            status: "new",
            createdAt: events[0].created_at,
            notificationStatus: "not_configured",
          },
        ];
      return ok(t);
    }
    if (u.pathname === "/api/sos") emergencyRequests++;
    if (cases && u.pathname === "/api/rescue/" + id)
      return ok({
        caseWorkflowReady: true,
        sos: {
          ...sample.authority.emergencies[0],
          activatedAt: sample.authority.emergencies[0].createdAt,
          latestSensorReading: sample.trekker.latestReading,
        },
        timeline: [],
        locationStaleSeconds: 120,
        routeCoordinates: [
          {
            ...sample.authority.trekkers[0].latestLocation,
            capturedAt: new Date(Date.now() - 30000).toISOString(),
          },
          {
            latitude: 27.80578,
            longitude: 86.71019,
            accuracyMeters: 18,
            capturedAt: new Date().toISOString(),
          },
        ],
        sensorHistory: sample.trekker.readingHistory,
        notificationAttempts: [],
      });
    return route.continue();
  };
  await page.route("**/*", intercept);
  const show = async (path, selector) => {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.locator(selector).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    perf.push({ path, readyMs: Math.round(await page.evaluate(() => performance.now())) });
    console.log("Rendered", path);
  };
  async function capture(name, all = true) {
    for (const width of all
      ? [1440, 1920, 1366, 1024, 768, 430, 390, 375, 320]
      : [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width > 760 ? 945 : 844 });
      await page.waitForTimeout(110);
      checks++;
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (extra > 1) overflow.push({ name, width, extra });
      if ([1440, 390].includes(width)) {
        if (tiles && (await page.locator(".geo").count())) {
          await page.waitForTimeout(280);
          await page
            .waitForFunction(
              () => {
                const images = [...document.querySelectorAll(".geo img.leaflet-tile")];
                return (
                  images.length > 0 &&
                  images.every((img) => img.complete) &&
                  !document.querySelector(".leaflet-zoom-anim")
                );
              },
              null,
              { timeout: 12000 },
            )
            .catch(() => console.warn("Slow map load", name, width));
          await page.waitForTimeout(300);
        }
        await page.screenshot({
          path: out + "/" + name + width + ".jpg",
          quality: 86,
          fullPage: true,
          animations: "disabled",
        });
      }
    }
    await page.setViewportSize({ width: 1440, height: 945 });
  }
  const button = (name) => page.getByRole("button", { name, exact: true }).first();
  const api = async (path, body) => {
    const cookie = (await ctx.cookies()).map((c) => c.name + "=" + c.value).join("; ");
    return ctx.request.fetch(base + path, {
      headers: { cookie },
      method: body ? "POST" : "GET",
      data: body,
    });
  };
  assert.equal((await api("/api/rescue/" + id)).status(), 401);
  assert.equal((await api("/api/authority/overview")).status(), 401);
  assert.equal((await api("/api/authority/push")).status(), 401);
  await show("/responder/dashboard", "#username");
  await show("/", "h1");
  await capture("home");
  const phone = await browser.newContext({
    baseURL: base,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  const mobile = await phone.newPage();
  await mobile.route("**/*", intercept);
  await mobile.goto("/");
  await mobile.waitForTimeout(1200);
  measurements.push(
    await mobile.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource");
      return {
        viewport: innerWidth,
        dpr: devicePixelRatio,
        domMs: Math.round(nav.domContentLoadedEventEnd),
        loadMs: Math.round(nav.loadEventEnd),
        bytes: resources.reduce((sum, r) => sum + r.transferSize, nav.transferSize),
        images: resources
          .filter((r) => r.name.includes("/_next/image"))
          .map((r) => ({ size: r.encodedBodySize, url: r.name.split("?")[1] })),
      };
    }),
  );
  await mobile.getByRole("button", { name: "Navigation" }).tap();
  await mobile.getByRole("link", { name: "The device", exact: true }).tap();
  await mobile.getByRole("button", { name: "Design concept" }).tap();
  await phone.close();
  await page.locator(".sign button").focus();
  await page.keyboard.press("ArrowDown");
  await page.locator("#portals a").first().waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".launch").first().click();
  for (const stage of ["Bluetooth", "Phone GPS", "Server", "Responder"])
    await button(stage).click();
  await button("Design concept").click();
  await button("Prototype").click();
  assert.equal(emergencyRequests, 0);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await button("Navigation").click();
  await page.locator("nav a").first().click();
  await show("/map", ".atlas-shell .place-info");
  await page.getByRole("button", { name: "Everest", exact: true }).first().waitFor();
  await page.getByRole("heading", { name: "Mount Everest" }).waitFor();
  if (tiles) await page.getByText("NASA SRTM estimate").waitFor({ timeout: 18000 });
  assert.equal(await page.locator(".geo .pin").count(), 0);
  await capture("nepal");
  for (const software of [false, true]) {
    if (software) {
      await page.evaluate(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return kind === "webgl2" ? null : original.call(this, kind, ...args);
        };
      });
    }
    await button("Explore 3D terrain").click();
    await page.locator(".relief-details").waitFor({ timeout: 25000 });
    await page.locator(".relief-pin.primary").waitFor();
    assert.match(
      await page.locator(".relief-details").innerText(),
      tiles ? /NASA SRTM/ : /coarse grid/,
    );
    const canvas = page.locator(".relief canvas");
    assert.equal(await canvas.count(), 1);
    if (software) {
      const coverage = await canvas.evaluate((c) => {
        const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let opaque = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) opaque++;
        return opaque / (c.width * c.height);
      });
      assert.ok(coverage > 0.1, "Expected visible terrain without WebGL");
    }
    const orientation = () => page.locator(".north-pointer").evaluate((n) => n.style.transform);
    const start = await orientation();
    await button("Rotate right").click();
    assert.notEqual(await orientation(), start);
    const space = await page.locator(".relief canvas").boundingBox();
    const top = await page.evaluate(() => scrollY);
    await page.mouse.move(space.x + space.width * 0.66, space.y + space.height * 0.62);
    await page.mouse.wheel(0, -180);
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => scrollY), top);
    await page.mouse.click(space.x + space.width * 0.6, space.y + space.height * 0.58);
    await page.locator(".terrain-sample").waitFor();
    await button("Reset camera").click();
    await page.locator(".terrain-sample").waitFor({ state: "hidden" });
    if (!software) {
      await capture("relief");
      if (await canvas.getAttribute("data-engine")) {
        await canvas.evaluate((c) =>
          c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(),
        );
        await page.locator(".relief canvas:not([data-engine])").waitFor();
        await button("Rotate left").click();
        assert.notEqual(await orientation(), start);
      }
    }
    await button("Return to 2D").click();
    await canvas.waitFor({ state: "detached" });
  }
  console.log(
    "3D terrain, software rendering, repeated switching, sampling and camera controls passed",
  );
  await button("Annapurna").click();
  await page.getByRole("heading", { name: "Annapurna I", exact: true }).waitFor();
  if (!tiles) {
    const noBackup = (route) => route.abort();
    await page.route("**/relief/**", noBackup);
    await button("Manaslu").click();
    await button("Explore 3D terrain").click();
    await page.getByText(/load elevation data/).waitFor();
    await page.unroute("**/relief/**", noBackup);
    await button("Try again").click();
    await page.locator(".relief-details").waitFor();
    await button("Return to 2D").click();
  }
  const lookup = page.getByRole("searchbox", { name: "Search Nepal" });
  await lookup.fill("नाम्चे");
  await lookup.press("Enter");
  await page.getByRole("heading", { name: "Namche Bazaar" }).waitFor();
  await button("Hiking trails").click();
  assert.equal(await button("Hiking trails").getAttribute("aria-pressed"), "false");
  await page.locator(".leaflet-container").click({ position: { x: 122, y: 200 } });
  await page.getByRole("heading", { name: "Selected point" }).waitFor();
  await show("/user/login", "#email");
  await capture("login");
  await button("Create account").click();
  const fill = (id, v) => page.locator("#" + id).fill(v);
  await fill("email", qaEnv.MONITOR_EMAIL);
  await fill("name", "Mira Test");
  await fill("password", qaEnv.MONITOR_PASSWORD);
  await fill("confirmPassword", "wrong-password");
  await button("Create account").click();
  await page.locator(".form-error").waitFor();
  await fill("confirmPassword", qaEnv.MONITOR_PASSWORD);
  await button("Create account").click();
  await page.locator(".form-message").waitFor();
  await button("Forgot password?").click();
  await fill("email", qaEnv.MONITOR_EMAIL);
  await button("Send reset link").click();
  await page.locator(".form-message").waitFor();
  await button("Back to sign in").click();
  await fill("email", qaEnv.MONITOR_EMAIL);
  await fill("password", qaEnv.MONITOR_PASSWORD);
  await button("Sign in").click();
  await page.waitForURL("**/user/dashboard");
  await page.reload();
  await page.locator(".sos-panel").waitFor();
  assert.equal((await api("/api/authority/overview")).status(), 403);
  assert.equal((await api("/api/authority/push")).status(), 401);
  assert.equal(
    (
      await api("/api/trekker/device/verify", { deviceId: "other", identitySource: "firmware" })
    ).status(),
    403,
  );
  assert.equal(
    (
      await api("/api/trekker/device/verify", {
        deviceId: sample.trekker.device.id,
        identitySource: "firmware",
      })
    ).status(),
    200,
  );
  await page.locator(".leaflet-container").first().waitFor();
  if (tiles) await page.waitForTimeout(3700);
  await capture("trekker");
  await page.locator(".instruments").first().waitFor();

  await page.getByText("Reading history", { exact: true }).scrollIntoViewIfNeeded();
  await page.locator(".sensor-chart").first().waitFor();
  await page.locator(".recharts-wrapper").first().hover();
  await page.screenshot({ path: out + "/history-charts.jpg", quality: 85 });
  await page.setViewportSize({ width: 375, height: 812 });
  await button("Share location").click();
  await page.getByText(/Location permission was denied/).waitFor();
  const gps = { latitude: 27.80521, longitude: 86.71017, accuracy: 17 };
  await ctx.grantPermissions(["geolocation"], { origin: base });
  await ctx.setGeolocation(gps);
  await button("Start tracking").click();
  await page.getByText(/Tracking on/).waitFor();
  assert.equal(locations.length, 1);
  assert.equal(locations[0].trekker_id, sample.trekker.id);
  assert.equal(locations[0].accuracy_meters, gps.accuracy);
  await button("Stop tracking").click();
  await page.getByText(/Tracking stopped/).waitFor();
  const forbidden = await api("/api/location", {
    ...gps,
    accuracy: undefined,
    accuracyMeters: gps.accuracy,
    trekkerId: "TRK-OTHER",
    source: "browser",
    capturedAt: new Date().toISOString(),
  });
  assert.equal(forbidden.status(), 403);
  assert.equal(locations.length, 1);
  mode = "offline";
  await page.locator(".sync").click();
  await page.locator(".inline-warning").first().waitFor();
  mode = "stale";
  await page.locator(".sync").click();
  await page.getByText("Historical", { exact: true }).first().waitFor();
  await capture("historical");
  mode = "missing";
  await page.locator(".sync").click();
  await page.locator(".map-unavailable").first().waitFor();
  await capture("missing");
  await page.setViewportSize({ width: 320, height: 640 });
  await button("Trigger SOS").click();
  await page.locator("dialog").screenshot({ path: out + "/confirm.jpg" });
  assert.equal(
    await page.locator("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    true,
  );
  await page.keyboard.press("Escape");
  assert.equal(emergencyRequests, 0);
  await button("Trigger SOS").click();
  await button("Confirm and activate SOS").click();
  await page.getByText("SOS received by server").waitFor();
  assert.equal(emergencyRequests, 1);
  assert.equal(events[0].latitude, gps.latitude);
  assert.equal(events[0].longitude, gps.longitude);
  assert.equal(events[0].location_accuracy, gps.accuracy);
  assert.equal(events[0].location_captured_at, locations[0].captured_at);
  console.log("Opt-in phone sharing, stop, ownership and SOS GPS snapshot passed");
  const create = () => api("/api/sos", { trekkerId: sample.trekker.id, source: "web_button" });
  for (const r of await Promise.all([create(), create()]))
    assert.equal((await r.json()).data.duplicate, true);
  assert.equal(events.length, 1);
  const share = await api("/api/passport", { action: "grant", id });
  const token = (await share.json()).data.token;
  const read = async () =>
    fetch(base + "/api/passport", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "read", token }),
    });
  assert.deepEqual(Object.keys((await (await read()).json()).data).sort(), [
    "createdAt",
    "expiresAt",
    "status",
  ]);
  await api("/api/passport", { action: "revoke", id });
  assert.equal((await read()).status, 404);
  mode = "offline";
  await show("/user/dashboard", ".error-state");
  await button("Trigger SOS").click();
  await page.keyboard.press("Escape");
  mode = "normal";
  await button("Try again").click();
  await page.getByText("SOS received by server").waitFor();
  await show("/user/profile", "input[name=name]");
  await capture("profile");
  await show("/user/dashboard", ".sos-panel");
  await button("Sign out").click();
  await page.waitForURL("**/user/login");
  assert.equal((await api("/api/auth/session")).status(), 401);
  await show("/responder/login", "#username");
  await fill("username", "drill");
  await fill("password", "trail-1234");
  await button("Sign in").click();
  await page.waitForURL("**/responder/dashboard");
  await page.locator(".pin").first().waitFor();
  assert.ok(await page.locator(".pin").first().getAttribute("aria-label"));
  await page.getByRole("searchbox", { name: "Search cases" }).fill("zzzzz");
  await page.getByText("No matches", { exact: true }).waitFor();
  await page.getByRole("searchbox", { name: "Search cases" }).clear();
  await page.locator(".pin").first().waitFor();
  if (tiles) await page.waitForTimeout(3600);
  await capture("responder");
  const map = page.locator(".leaflet-container").first();
  const wheel = async (delta) => {
    const area = await map.boundingBox();
    await page.mouse.move(area.x + area.width * 0.54, area.y + area.height * 0.51);
    const scroll = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, delta);
    await wait(470);
    assert.equal(await page.evaluate(() => scrollY), scroll, "Wheel changed page underneath map");
  };
  await map.scrollIntoViewIfNeeded();
  const scale = () => page.locator(".leaflet-control-scale-line").first().innerText();
  const initialScale = await scale();
  const originalTiles = tiles;
  tiles = false;
  await wheel(-120);
  assert.notEqual(await scale(), initialScale);
  await wheel(-1600);
  await wheel(-1600);
  assert.equal(
    await page.locator(".leaflet-control-zoom-in").getAttribute("aria-disabled"),
    "true",
  );
  await wheel(-120);
  await wheel(120);
  await button("Fit all positions").click();
  tiles = originalTiles;
  console.log("Wheel zoom and containment passed, including maximum zoom");
  await page.locator(".queue-list button").nth(1).click();
  await page.locator(".selection").getByText("Rowan Sample").waitFor();
  await button("New").click();
  assert.equal(await page.locator(".queue-list button").count(), 2);
  await button("Everyone").click();
  await page.locator(".pin").first().click();
  await button("Fit all positions").click();
  await button("Fullscreen map").click();
  await page.keyboard.press("Escape");
  await button("Terrain").click();
  if (tiles) await page.waitForTimeout(6000);
  await page.screenshot({ path: out + "/terrain.jpg", quality: 87 });
  tiles = false;
  await button("Street").click();
  await page.getByText(/Map tiles unavailable/).waitFor();
  await button("Toggle sidebar").click();
  await button("Toggle sidebar").click();
  const touch = await browser.newContext({
    baseURL: base,
    storageState: await ctx.storageState(),
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const tab = await touch.newPage();
  await tab.route("**/*", intercept);
  const originalName = sample.authority.emergencies[0].trekkerName;
  sample.authority.emergencies[0].trekkerName = "Long expedition surname " + "A".repeat(84);
  await tab.goto("/responder/dashboard");
  const touchMap = tab.locator(".leaflet-container").first();
  await tab.locator(".queue-list button").first().tap();
  await tab.locator(".field-view:focus").waitFor();
  await tab.waitForTimeout(800);
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  sample.authority.emergencies[0].trekkerName = originalName;
  await touchMap.scrollIntoViewIfNeeded();
  await wait(450);
  const dragAllowed = () => touchMap.evaluate((el) => el.classList.contains("leaflet-touch-drag"));
  assert.equal(await dragAllowed(), false);
  const area = await touchMap.boundingBox();
  const client = await touch.newCDPSession(tab);
  const start = await tab.evaluate(() => scrollY);
  for (let i = 0; i <= 8; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: i === 0 ? "touchStart" : i === 8 ? "touchEnd" : "touchMove",
      touchPoints: i === 8 ? [] : [{ x: 180, y: area.y + area.height * 0.7 - i * 18 }],
    });
    await wait(40);
  }
  await wait(300);
  assert.ok(
    (await tab.evaluate(() => scrollY)) > start,
    "Single-finger swipe should scroll past the map",
  );
  await tab.getByRole("button", { name: "Fullscreen map" }).tap();
  await wait(300);
  assert.equal(await dragAllowed(), true);
  await tab.getByRole("button", { name: "Exit fullscreen" }).tap();
  await tab.getByRole("button", { name: "Menu", exact: true }).tap();
  await tab.getByRole("link", { name: "Active cases", exact: true }).tap();
  await tab.waitForURL("**/responder/cases");
  await tab.locator(".cases-table").first().waitFor();
  await tab.setViewportSize({ width: 683, height: 440 });
  await tab.waitForTimeout(300);
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await touch.close();
  console.log("Touch scrolling, full screen and mobile case navigation passed");
  await show("/responder/health", ".page-heading");
  await button("Run check now").click();
  await page.getByText(/Review recorded/).waitFor();
  await page.getByText(/Demo mode simulates notifications/).waitFor();
  assert.equal(
    await page.getByRole("link", { name: "Manage and test alerts" }).getAttribute("href"),
    "/responder/notifications",
  );
  await capture("health");
  cases = true;
  for (const [name, path, selector] of [
    ["map", "/responder/map", ".geo .pin"],
    ["cases", "/responder/cases", ".table-wrap"],
    ["case", "/responder/cases/" + id, ".page-heading"],
    ["directory", "/responder/users", ".filter-bar"],
    ["person", "/responder/users/" + sample.trekker.id, ".page-heading"],
    ["devices", "/responder/devices", ".page-heading"],
    ["delivery", "/responder/notifications", ".page-heading"],
    ["history", "/responder/case-history", ".page-heading"],
    ["settings", "/responder/settings", ".page-heading"],
    ["passport", "/rescue/" + id, ".rescue-shell h1"],
    ["reset", "/user/reset-password", "h1"],
    ["setup", "/setup", "h1"],
    ["status", "/status", "h1"],
  ]) {
    if (name === "delivery")
      await page.addInitScript(() => {
        Object.defineProperty(Notification, "permission", { get: () => "granted" });
        Notification.requestPermission = async () => "granted";
        Object.defineProperty(navigator.serviceWorker, "ready", {
          get: () => new Promise(() => {}),
        });
      });
    tiles = name === "map" && originalTiles;
    await show(path, selector);
    if (name === "case") {
      await button("At SOS").click();
      await page.getByRole("heading", { name: "Position at SOS" }).waitFor();
      await button("Latest GPS").click();
      await page.getByText("27.80578, 86.71019", { exact: true }).first().waitFor();
      console.log("Case snapshot and subsequent GPS switch passed");
    }
    await capture(name);
    if (name === "settings") {
      const subscribe = button("Turn on alerts");
      await subscribe.waitFor();
      assert.equal((await api("/api/authority/push", { action: "test" })).status(), 403);
      await page.evaluate((publicKey) => {
        let subscription;
        let attempts = 0;
        PushManager.prototype.getSubscription = async () => subscription;
        PushManager.prototype.subscribe = async (options) => {
          if (++attempts === 1)
            throw new DOMException("Registration failed - permission denied", "AbortError");
          if (attempts === 2) {
            subscription = {
              options: { applicationServerKey: new ArrayBuffer(65) },
              unsubscribe: async () => {
                subscription = null;
                return true;
              },
            };
            throw new DOMException("Application server key changed", "InvalidStateError");
          }
          if (subscription) throw new Error("Previous key still registered");
          const sub = {
            endpoint: "https://fcm.googleapis.com/fcm/send/qa",
            keys: { p256dh: publicKey, auth: "AAAAAAAAAAAAAAAAAAAAAA" },
          };
          subscription = {
            ...sub,
            options,
            toJSON: () => sub,
            unsubscribe: async () => {
              subscription = null;
              return true;
            },
          };
          return subscription;
        };
      }, generateVAPIDKeys().publicKey);
      await subscribe.click();
      await page.getByText(/push registration failed|Brave allowed notifications/).waitFor();
      assert.equal(subscriptions.size, 0);
      await subscribe.click();
      await button("Send test to this device").click();
      await page.getByText(/Demo mode simulated this test/).waitFor();
      assert.equal(subscriptions.size, 1);
      await button("Turn off alerts").click();
      await subscribe.waitFor();
      assert.equal(subscriptions.size, 0);
      console.log("Responder-only push enrollment, simulated test and revocation passed");
    }
    if (name === "map") {
      await button("Explore 3D terrain").click();
      await page.locator(".relief-details").waitFor({ timeout: 25000 });
      assert.match(await page.locator(".relief-details").innerText(), /±/);
      await page.locator(".queue-list button").nth(1).click();
      await page.locator(".relief-details").waitFor({ timeout: 25000 });
      assert.match(await page.locator(".relief-details").innerText(), /Historical GPS/);
      await page.locator(".relief-pin.primary").getByText("Rowan Sample").waitFor();
      await page.screenshot({ path: out + "/responder-3d.jpg", quality: 89, fullPage: true });
      await button("Annapurna").click();
      await page
        .locator(".relief-pin.primary")
        .getByText("Annapurna I")
        .waitFor({ timeout: 20000 });
      await page.locator(".queue-list button").first().click();
      await page.locator(".relief-pin.primary").getByText("Mira Test").waitFor({ timeout: 20000 });
      assert.equal(locations.length, 1);
      await button("Return to 2D").click();
    }
  }
  if (process.env.RECORD) {
    tiles = originalTiles;
    const demo = await browser.newContext({
      baseURL: base,
      storageState: await ctx.storageState(),
      viewport: { width: 1440, height: 945 },
      recordVideo: { dir: out, size: { width: 1280, height: 840 } },
    });
    const screen = await demo.newPage();
    const video = screen.video();
    await screen.route("**/*", intercept);
    await screen.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const label = document.createElement("div");
        label.textContent = "MORAINE   /   DEMO   ·   SYNTHETIC CASES";
        label.style.cssText =
          "position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:9000;font:bold 13px monospace;letter-spacing:1px;background:#d0fa74;color:#0a251e;padding:10px 16px;border-radius:5px;pointer-events:none";
        document.body.append(label);
      });
    });
    const click = (name) => screen.getByRole("button", { name, exact: true }).first().click();
    await screen.goto("/");
    await wait(2450);
    await screen.locator(".launch").first().click();
    await wait(1650);
    for (const stage of ["Bluetooth", "Phone GPS", "Server", "Responder"]) {
      await click(stage);
      await wait(1290);
    }
    await screen
      .locator("#device")
      .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
    await wait(2150);
    await click("Design concept");
    await wait(2000);
    await screen.goto("/responder/dashboard");
    await screen.locator(".pin").first().waitFor();
    await wait(2900);
    await screen.locator(".queue-list button").nth(1).click();
    await wait(2500);
    await click("Fit all positions");
    await click("Terrain");
    await wait(4600);
    await screen.goto("/map");
    await screen.locator(".atlas-shell .place-info").waitFor();
    await wait(3900);
    if (tiles) {
      await click("Explore 3D terrain");
      await screen.locator(".relief-details").waitFor({ timeout: 25000 });
      await wait(1000);
      await click("Rotate right");
      await wait(900);
      await click("Zoom in");
      await wait(1500);
    }
    await click("Annapurna");
    await wait(3400);
    await demo.close();
    await video.saveAs("docs/review/MORAINE-demo.webm");
    await video.delete();
  }
  console.log({ errors, overflow, perf, checks, measurements });
  writeFileSync(
    out + "/results.json",
    JSON.stringify({ errors, overflow, perf, checks, measurements }, null, 2),
  );
  await ctx.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(overflow, []);
} finally {
  await browser?.close();
  server.kill();
  db.closeAllConnections();
  db.close();
}
