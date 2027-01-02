import { devices, expect, test, type Page } from "@playwright/test";
import { login } from "./support/app";

// The model's address is answered here, and the graphics card and the speech model's worker are fakes.
const MODEL = "http://127.0.0.1:4521";
const FILES = { "config.json": "{}", "onnx/weights.bin": "x".repeat(2_000) };

/** Serves a tiny model. `fail` and `hold` apply to the larger file. */
async function serveModel(page: Page) {
  const model = { fail: false, hold: false, requested: [] as string[] };
  await page.route(`${MODEL}/**`, async (route) => {
    const path = route.request().url().split("/turbo-q4f16-v1/")[1];
    model.requested.push(path);
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (path === "manifest.json") {
      const files = Object.entries(FILES).map(([file, body]) => ({ path: file, size: body.length }));
      return route.fulfill({ headers, json: { version: "turbo-q4f16-v1", files } });
    }
    if (path === "onnx/weights.bin") {
      // Left unanswered: the page gives up on it when the download is cancelled.
      if (model.hold) return;
      if (model.fail) return route.fulfill({ headers, status: 500 });
    }
    await route.fulfill({ headers, body: FILES[path as keyof typeof FILES] });
  });
  return model;
}

/** A graphics card that can run the model, and a speed check that takes `speedMs`. */
async function fakeDevice(page: Page, { speedMs = 2_000, graphics = true } = {}) {
  await page.addInitScript(
    ([ms, capable]) => {
      const adapter = { features: new Set(capable ? ["shader-f16"] : []) };
      Object.defineProperty(navigator, "gpu", { configurable: true, get: () => ({ requestAdapter: async () => adapter }) });
      const RealWorker = window.Worker;
      class FakeModel extends EventTarget {
        postMessage({ id, type }: { id: number; type: string }) {
          const reply = type === "load" ? { id, type: "loaded" } : { id, type: "measured", ms };
          setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: reply })), 50);
        }
        terminate() {}
      }
      window.Worker = function (url: string | URL, options?: WorkerOptions) {
        return options?.name === "speech-model" ? new FakeModel() : new RealWorker(url, options);
      } as unknown as typeof Worker;
    },
    [speedMs, graphics] as const,
  );
}

const browserDefault = (page: Page) => page.getByRole("radio", { name: "Browser default" });
const moreAccurate = (page: Page) => page.getByRole("radio", { name: "More accurate" });
const section = (page: Page) => page.getByRole("region", { name: "Recording" });
const button = (page: Page, name: string) => section(page).getByRole("button", { name, exact: true });
const says = (page: Page, text: string | RegExp) => expect(section(page).getByRole("paragraph").filter({ hasText: text }).first()).toBeVisible();
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("crab-transcription"));

async function openSettings(page: Page) {
  await login(page, "alice");
  await page.goto("/settings");
  await expect(browserDefault(page)).toBeVisible();
}

test("the model is downloaded, checked, switched off and on, and removed", async ({ page }) => {
  await serveModel(page);
  await fakeDevice(page);
  await openSettings(page);
  await says(page, "A 570 MB download");
  await expect(browserDefault(page)).toBeChecked();
  await expect(moreAccurate(page)).toBeDisabled();

  await button(page, "Download").click();
  await says(page, "Ready on this laptop.");
  await expect(moreAccurate(page)).toBeChecked();
  expect(await stored(page)).toBe("accurate");

  await page.reload();
  await expect(moreAccurate(page)).toBeChecked();
  await browserDefault(page).check();
  await says(page, "Downloaded.");
  expect(await stored(page)).toBeNull();
  await page.reload();
  await says(page, "Downloaded.");
  // Anywhere on the option chooses it.
  await page.getByText("Downloaded.").click({ force: true });
  await says(page, "Ready on this laptop.");

  // Deleted by the browser: the choice goes with the files.
  await page.evaluate(() => caches.delete("crab-speech-model"));
  await page.reload();
  await says(page, "A 570 MB download");
  await expect(browserDefault(page)).toBeChecked();
  expect(await stored(page)).toBeNull();

  await button(page, "Download").click();
  await says(page, "Ready on this laptop.");
  await button(page, "Remove download").click();
  await says(page, "A 570 MB download");
  await expect(button(page, "Download")).toBeFocused();
  expect(await stored(page)).toBeNull();
  expect(await page.evaluate(() => caches.has("crab-speech-model"))).toBe(false);
});

test("a cancelled download carries on with the files that are missing", async ({ page }) => {
  const model = await serveModel(page);
  model.hold = true;
  await fakeDevice(page);
  await openSettings(page);
  await button(page, "Download").click();
  await expect.poll(() => model.requested).toContain("onnx/weights.bin");
  await expect(section(page).getByRole("progressbar")).toHaveAttribute("aria-valuenow", /^\d+$/);

  await button(page, "Cancel").click();
  await says(page, "A 570 MB download");
  expect(await stored(page)).toBeNull();

  model.hold = false;
  model.requested.length = 0;
  await button(page, "Download").click();
  await says(page, "Ready on this laptop.");
  expect(model.requested).toEqual(["manifest.json", "onnx/weights.bin"]);
});

test("a failed download says why and can be tried again", async ({ page }) => {
  const model = await serveModel(page);
  model.fail = true;
  await fakeDevice(page);
  await openSettings(page);
  await button(page, "Download").click();
  await says(page, "Check your connection");
  expect(await stored(page)).toBeNull();

  model.fail = false;
  await button(page, "Try again").click();
  await says(page, "Ready on this laptop.");
});

test("a laptop that is too slow keeps the browser default", async ({ page }) => {
  await serveModel(page);
  await fakeDevice(page, { speedMs: 6_500 });
  await openSettings(page);
  await button(page, "Download").click();
  await says(page, "too slow to keep up");
  await expect(moreAccurate(page)).toBeDisabled();
  await expect(button(page, "Check again")).toBeVisible();
  await expect(button(page, "Remove download")).toBeVisible();
  expect(await stored(page)).toBeNull();
});

test("graphics that can't run the model disable the choice", async ({ page }) => {
  await fakeDevice(page, { graphics: false });
  await openSettings(page);
  await says(page, "graphics can't run");
  await expect(moreAccurate(page)).toBeDisabled();
});

test("the model is downloaded by keyboard on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveModel(page);
  await fakeDevice(page);
  await openSettings(page);
  await browserDefault(page).focus();
  await page.keyboard.press("Tab");
  await expect(button(page, "Download")).toBeFocused();
  await page.keyboard.press("Enter");
  await says(page, "Ready on this laptop.");
  await page.keyboard.press("ArrowDown");
  await expect(moreAccurate(page)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(browserDefault(page)).toBeChecked();
  expect(await stored(page)).toBeNull();
  await expect(button(page, "Remove download")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test.describe("in the iOS app", () => {
  test.use({ userAgent: `${devices["Desktop Chrome"].userAgent} NextShell/1` });

  test("the row is missing", async ({ page }) => {
    await page.addInitScript(() => Object.assign(window, { ReactNativeWebView: { postMessage: () => {} } }));
    await fakeDevice(page);
    await login(page, "alice");
    await page.goto("/settings");
    await expect(page.locator("html")).toHaveAttribute("data-native", "");
    await expect(page.getByRole("combobox", { name: "Default language" })).toBeVisible();
    await expect(page.getByText("Transcription", { exact: true })).toHaveCount(0);
  });
});
