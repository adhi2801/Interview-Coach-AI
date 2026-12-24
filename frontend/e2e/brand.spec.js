// The icon files and share image named in index.html and the manifest exist.
// The host answers any unknown path with the app's page and a 200, so a
// missing icon never shows up as a 404: check the content type instead.

import { expect, test } from "./fixtures";

test("every icon and the share image is a real file of the right size", async ({ page, request }) => {
  await page.goto("/");
  const head = await page.evaluate(() => ({
    icons: [...document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')].map((l) => l.getAttribute("href")),
    manifest: document.querySelector('link[rel="manifest"]').getAttribute("href"),
    share: new URL(document.querySelector('meta[property="og:image"]').content).pathname,
  }));
  expect(head.icons).toHaveLength(3);

  const manifest = await (await request.get(head.manifest)).json();
  expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);

  for (const path of [...head.icons, ...manifest.icons.map((i) => i.src), head.share]) {
    const res = await request.get(path);
    expect(res.headers()["content-type"], path).toMatch(/^image\//);
  }

  // PNG width and height sit at bytes 16 and 20.
  const size = async (path) => {
    const b = await (await request.get(path)).body();
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  };
  for (const icon of manifest.icons) expect(await size(icon.src), icon.src).toBe(icon.sizes);
  expect(await size("/apple-touch-icon.png")).toBe("180x180");
  expect(await size(head.share)).toBe("1200x630");
});
