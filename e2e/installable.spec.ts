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
    theme_color: "#336b2e",
    background_color: "#336b2e",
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
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#336b2e",
  );
});

test("the edge of the maskable and the Apple icon is grass green", async ({
  page,
}) => {
  await page.goto("./");
  for (const src of ["icon-maskable-512.png", "apple-touch-icon.png"]) {
    const pixel = await page.evaluate(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(img, 0, 0);
      const [r, g, b] = context.getImageData(5, 5, 1, 1).data;
      return (
        "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")
      );
    }, src);
    expect(pixel).toBe("#336b2e");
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
