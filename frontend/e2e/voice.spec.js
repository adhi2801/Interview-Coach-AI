// Answering by voice, with the browser's pretend microphone and a server that
// says what the test tells it to.
import { expect, test } from "./fixtures.js";

test.use({ permissions: ["microphone"], launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

async function record(page) {
  await page.goto("/setup");
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: /Skip/ }).click();
  await page.getByRole("button", { name: "Answer by voice" }).click();
  await page.waitForTimeout(1200); // long enough to be a recording
}
const answerSent = (backend) => backend.calls.find((c) => c.path === "/answer" || c.body?.answer)?.body?.answer;

test("submitting while still recording sends the spoken words", async ({ page, backend, signedIn: _ }) => {
  backend.socket.voice = { reply: { type: "transcription", text: "I would add a unique index.", filler_count: 0, confidence_score: 8, fillers_found: [] }, after: 700 };
  await record(page);
  await page.getByRole("button", { name: /Submit answer/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Turning your recording into text, then sending your answer" })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/voice-sending.png` });
  await expect.poll(() => answerSent(backend)).toBe("I would add a unique index.");
});

for (const [name, reply, says] of [
  ["can't be turned into text", { type: "error", message: "We can't turn speech into text right now. Please type your answer instead." }, "Please type your answer instead"],
  ["has no words in it", { type: "transcription", text: "" }, "We didn't hear any words"],
]) {
  test(`a recording that ${name} says so, and nothing is submitted`, async ({ page, backend, signedIn: _ }) => {
    backend.socket.voice = { reply };
    await record(page);
    await page.getByRole("button", { name: /Submit answer/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: says })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/voice-failed.png` });
    expect(answerSent(backend)).toBeUndefined();
    await page.getByRole("textbox", { name: "Your answer" }).fill("Typed instead.");
    await page.getByRole("button", { name: /Submit answer/ }).click();
    await expect.poll(() => answerSent(backend)).toBe("Typed instead.");
  });
}
