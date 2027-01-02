import { expect, test, type Page } from "@playwright/test";
import { login, openFolder, say } from "./support/app";
import { startRecording, stopAndSave, stored } from "./support/recording";
import { fakeDevice, fakeMicrophone, serveModel, setPieces } from "./support/speechModel";

// A recording with the speech model. Its worker, its files and the microphone are fakes.

const mute = (page: Page) => page.getByRole("button", { name: "Mute microphone" });
const message = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

/** The draft's recognizer, or the browser's after a switch, is no longer running. */
const listening = (page: Page) => page.evaluate(() => (window as unknown as { __speech: { active: unknown } }).__speech.active !== null);

/** Muting ends the piece being heard, so each call makes one. */
async function hearPiece(page: Page) {
  await expect(mute(page)).toHaveAttribute("aria-pressed", "false");
  // Long enough for the fake microphone to give some sound.
  await page.waitForTimeout(1_000);
  await mute(page).click();
}

test.beforeEach(async ({ page }) => {
  await serveModel(page);
  await fakeDevice(page);
  await fakeMicrophone(page);
  await login(page, "remy");
  await page.goto("/settings");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await expect(page.getByRole("radio", { name: "More accurate" })).toBeChecked();
  await page.goto("/");
});

const folderOf = async (page: Page) => {
  await openFolder(page);
  return new URL(page.url()).pathname.split("/").at(-1)!;
};

test("pieces are transcribed, through muting, and saved to be read", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "Accurate");
  await hearPiece(page);
  await expect(page.getByText("Piece 1.")).toBeVisible();
  await mute(page).click();
  await page.waitForTimeout(1_000);
  await stopAndSave(page, folderId);
  expect(await stored(title)).toEqual({ status: "ready", chunks: ["0:Piece 1.", "1:Piece 2."] });
  expect(await listening(page)).toBe(false);
  await page.getByRole("main").getByRole("link", { name: title, exact: true }).click();
  await expect(page.getByText("Piece 1. Piece 2.")).toBeVisible();
});

test("the browser's words show as a draft until the model's replace them", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "Drafted");
  const transcript = page.getByRole("region", { name: "Transcript" });
  await say(page, "a rough draft", false);
  await expect(transcript).toContainText("a rough draft");
  await hearPiece(page);
  await expect(transcript).toHaveText("Piece 1.");
  await stopAndSave(page, folderId);
  expect((await stored(title)).chunks).toEqual(["0:Piece 1."]);
});

test("a failed piece keeps its draft", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "Kept");
  await setPieces(page, { fail: true });
  await say(page, "only the draft heard this", false);
  await hearPiece(page);
  await expect(message(page, "The speech model stopped working")).toBeVisible();
  await expect(page.getByText("only the draft heard this")).toBeVisible();
  await mute(page).click();
  await stopAndSave(page, folderId);
  expect((await stored(title)).chunks).toEqual(["0:only the draft heard this"]);
});

test("a model that fails midway leaves the browser to go on", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "Failing");
  await hearPiece(page);
  await expect(page.getByText("Piece 1.")).toBeVisible();
  await mute(page).click();
  await setPieces(page, { fail: true });
  await hearPiece(page);
  await expect(message(page, "The speech model stopped working")).toBeVisible();
  await mute(page).click();
  await say(page, "from the browser");
  await stopAndSave(page, folderId);
  expect((await stored(title)).chunks).toEqual(["0:Piece 1.", "1:from the browser"]);
});

test("Stop & Save waits for slow pieces, unless told to save without them", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "Slow");
  await hearPiece(page);
  await expect(page.getByText("Piece 1.")).toBeVisible();
  await setPieces(page, { hold: true });
  await mute(page).click();
  await page.waitForTimeout(1_000);
  await page.getByRole("button", { name: "Stop & Save" }).click();
  await page.getByRole("dialog", { name: "Stop recording?" }).getByRole("button", { name: "Stop & Save" }).click();
  await expect(message(page, "Finishing your transcript: about 5 seconds of audio left")).toBeVisible();
  await expect(page).toHaveURL("/recording");
  await page.getByRole("button", { name: "Save without the rest" }).click();
  await expect(page).toHaveURL(`/f/${folderId}`);
  expect(await stored(title)).toEqual({ status: "ready", chunks: ["0:Piece 1."] });
});

test("a language the model doesn't offer goes to the browser", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "French");
  await page.waitForTimeout(1_000);
  await page.getByRole("combobox", { name: "Spoken language" }).click();
  await page.getByRole("option", { name: "French" }).click();
  await expect(page.getByText("Piece 1.")).toBeVisible();
  await say(page, "bonjour");
  await stopAndSave(page, folderId);
  expect((await stored(title)).chunks).toEqual(["0:Piece 1.", "1:bonjour"]);
});

test("a recording reloaded halfway is recovered and goes on with the model", async ({ page }) => {
  const folderId = await folderOf(page);
  const title = await startRecording(page, "Reloaded");
  await hearPiece(page);
  await expect.poll(async () => (await stored(title)).chunks, { timeout: 20_000 }).toEqual(["0:Piece 1."]);

  page.on("dialog", (dialog) => void dialog.accept()); // the leave warning
  await page.reload();
  await expect(page).toHaveURL("/");
  await page.getByRole("list", { name: "Unfinished recordings" }).getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Resume", exact: true }).click();
  await expect(page).toHaveURL("/recording");
  await expect(page.getByText("Piece 1.")).toBeVisible();
  await page.waitForTimeout(1_000);
  await stopAndSave(page, folderId);
  // The reloaded page's worker counts from one again.
  expect(await stored(title)).toEqual({ status: "ready", chunks: ["0:Piece 1.", "10001:Piece 1."] });
  expect(await listening(page)).toBe(false);
});
