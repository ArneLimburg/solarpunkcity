import { test, expect } from "./fixtures";

type Manifest = {
  id: string;
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  orientation?: string;
  theme_color: string;
  background_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

test("the manifest and its icons load", async ({ page, request }) => {
  await page.goto("./");
  const href = await page
    .locator('link[rel="manifest"]')
    .evaluate((link) => (link as HTMLLinkElement).href);
  const response = await request.get(href);
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as Manifest;
  expect(manifest).toMatchObject({
    id: "/solarpunkcity/",
    name: "Solar Punk City",
    short_name: "Solar Punk City",
    start_url: "/solarpunkcity/",
    scope: "/solarpunkcity/",
    display: "standalone",
    theme_color: "#f9cf29",
    background_color: "#f9cf29",
  });
  expect(manifest.orientation).toBeUndefined();
  expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
  expect(await page.title()).toBe("Solar Punk City");

  for (const icon of manifest.icons) {
    const url = new URL(icon.src, href).href;
    const size = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return `${img.naturalWidth}x${img.naturalHeight}`;
    }, url);
    expect(size).toBe(icon.sizes);
  }
});

test("Chrome finds no installability errors", async ({ page }) => {
  await page.goto("./");
  const client = await page.context().newCDPSession(page);
  await expect
    .poll(async () => {
      const result = (await client.send(
        "Page.getInstallabilityErrors" as never,
      )) as { installabilityErrors: unknown[] };
      return result.installabilityErrors;
    })
    .toEqual([]);
});
