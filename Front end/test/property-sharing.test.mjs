import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";

const root = fileURLToPath(new URL("..", import.meta.url));
const bot = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const canonical = "https://rosefoodrealtycorp.com/properties/C-001";
const original = {
  id: "C-001", name: "Tagum Commercial Space", title: "Near Big 8 Hotel", type: "COMMERCIAL",
  kind: "Retail", area: "Tagum-10", city: "Tagum City", rent: 20000, size: 40.6, floor: "Ground floor",
  availability: "AVAILABLE", publish: true, status: "PUBLISHED", shareVersion: "first-cover-version",
  imageUrl: "/api/public/images/same-cover-id", imageAlt: "Commercial space exterior", images: [],
};

const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });

function metadata(html, property) {
  const tag = [...html.matchAll(/<meta\s[^>]*>/g)].map(match => match[0])
    .find(value => value.includes(`property="${property}"`) || value.includes(`name="${property}"`));
  return tag?.match(/content="([^"]*)"/)?.[1].replaceAll("&amp;", "&");
}

test("production property sharing", { timeout: 120000 }, async t => {
  let listing = { ...original };
  let imageMode = "valid";
  let upstreamStatus = 200;
  let listingRequests = 0;
  let privateImageRequests = 0;
  // Local illustrative photo is only a test fixture; no live record is modified.
  const cover = await readFile(path.join(root, "public/assets/sample-commercial.jpg"));
  const alternativeCovers = {
    png: await sharp(cover).resize(500, 800).png().toBuffer(),
    webp: await sharp(cover).resize(500, 800).webp().toBuffer(),
  };
  const galleryPhotos = {
    "/api/public/images/gallery-one": await readFile(path.join(root, "public/assets/sample-residential.jpg")),
    "/api/public/images/gallery-two": await readFile(path.join(root, "public/assets/sample-interior.jpg")),
  };
  const api = createServer((request, response) => {
    if (request.url === "/api/public/properties/C-001") {
      listingRequests++;
      response.writeHead(upstreamStatus, { "Content-Type": "application/json" });
      response.end(JSON.stringify(upstreamStatus === 200 ? listing : { error: "Unavailable" }));
    } else if (request.url === "/api/public/images/same-cover-id") {
      const contentType = imageMode === "png" ? "image/png" : imageMode === "webp" ? "image/webp" : "image/jpeg";
      response.writeHead(imageMode === "missing" ? 404 : 200, { "Content-Type": contentType });
      response.end(alternativeCovers[imageMode] || (imageMode === "valid" ? cover : "broken image"));
    } else if (galleryPhotos[request.url]) {
      response.writeHead(200, { "Content-Type": "image/jpeg" });
      response.end(galleryPhotos[request.url]);
    } else {
      if (request.url?.includes("admin/property-images")) privateImageRequests++;
      response.writeHead(401);
      response.end();
    }
  });
  const apiPort = await listen(api);
  const probe = createServer();
  const webPort = await listen(probe);
  await close(probe);
  const origin = `http://127.0.0.1:${webPort}`;
  let logs = "";
  const web = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(webPort)], {
    cwd: root, env: { ...process.env, NODE_ENV: "production", RRC_PLATFORM_API_ORIGIN: `http://127.0.0.1:${apiPort}` },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  web.stdout.on("data", data => { logs += data; });
  web.stderr.on("data", data => { logs += data; });
  t.after(async () => {
    const exited = new Promise(resolve => web.once("exit", resolve));
    if (web.exitCode === null) { web.kill(); await exited; }
    await close(api);
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (web.exitCode !== null) throw new Error(`Next.js failed to start: ${logs}`);
    if (/Ready in/.test(logs)) break;
    if (attempt === 99) throw new Error(`Next.js start timed out: ${logs}`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const page = (reference = "C-001", userAgent = bot) => fetch(`${origin}/properties/${reference}`, { headers: { "User-Agent": userAgent } });
  const image = (reference = "C-001") => fetch(`${origin}/api/public/property-share-images/${reference}?v=test`, { headers: { "User-Agent": bot } });
  async function assertPng(response) {
    if (response.status !== 200) assert.fail(`${response.status}: ${await response.text()}\n${logs}`);
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.match(response.headers.get("cache-control"), /public, max-age=300/);
    const data = Buffer.from(await response.arrayBuffer());
    assert.deepEqual([...data.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(data.readUInt32BE(16), 1200);
    assert.equal(data.readUInt32BE(20), 630);
    return data;
  }

  let firstImage;
  await t.test("the public search controls are server-rendered and geolocation is self-only", async () => {
    const response = await fetch(origin);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('permissions-policy'), /geolocation=\(self\)/);
    const html = await response.text();
    assert.match(html, /Where would you like to lease\?/);
    assert.match(html, /Search properties/);
    assert.match(html, /Near me/);
  });
  await t.test("Facebook receives canonical and property metadata in the initial head", async () => {
    listingRequests = 0;
    const response = await page();
    assert.equal(response.status, 200);
    const html = await response.text();
    const head = html.slice(0, html.indexOf("</head>"));
    assert.equal(metadata(head, "og:title"), "Near Big 8 Hotel | C-001 | Rosefood Realty Corporation");
    assert.match(metadata(head, "og:description"), /40\.6 m².*₱20,000\/month/);
    assert.equal(metadata(head, "og:url"), canonical);
    assert.match(head, /rel="canonical" href="https:\/\/rosefoodrealtycorp\.com\/properties\/C-001"/);
    assert.equal(metadata(head, "og:image:width"), "1200");
    assert.equal(metadata(head, "og:image:height"), "630");
    assert.equal(metadata(head, "og:image:type"), "image/png");
    assert.equal(metadata(head, "og:locale"), "en_PH");
    firstImage = metadata(head, "og:image");
    assert.match(firstImage, /^https:\/\/rosefoodrealtycorp\.com\/api\/public\/property-share-images\/C-001\?v=2-first-cover-version$/);
    assert.equal(metadata(head, "twitter:card"), "summary_large_image");
    assert.equal(metadata(head, "twitter:image"), firstImage);
    assert.equal(listingRequests, 1, "Metadata and page must share one parsed API request");
  });
  await t.test("ordinary browsers also receive property sharing tags", async () => {
    const html = await (await page("C-001", "Mozilla/5.0")).text();
    assert.equal(metadata(html, "og:url"), canonical);
    assert.equal(metadata(html, "og:image"), firstImage);
  });
  let photoCard;
  await t.test("public PNG renders without authentication", async () => { photoCard = await assertPng(await image()); });
  await t.test("saved gallery photos appear beside the cover without duplicates", async () => {
    const images = [
      { id: "same-cover-id", url: original.imageUrl, alt: "Cover", isCover: true },
      { id: "gallery-one", url: "/api/public/images/gallery-one", alt: "Gallery one", isCover: false },
      { id: "gallery-two", url: "/api/public/images/gallery-two", alt: "Gallery two", isCover: false },
    ];
    listing = { ...original, images };
    const threePhotos = await assertPng(await image());
    assert.notDeepEqual(threePhotos, photoCard);
    for (const top of [0, 230]) {
      const stats = await sharp(threePhotos).extract({ left: 810, top, width: 380, height: 200 }).stats();
      assert.ok(stats.channels.some(channel => channel.stdev > 15), "Each right-side tile must contain a saved photo");
    }
    listing = { ...original, images: images.slice(0, 2) };
    assert.notDeepEqual(await assertPng(await image()), threePhotos);
    listing = { ...original };
  });
  await t.test("portrait PNG and WebP covers render actual photos", async () => {
    for (const mode of ["png", "webp"]) {
      imageMode = mode;
      const data = await assertPng(await image());
      const stats = await sharp(data).extract({ left: 0, top: 160, width: 600, height: 400 }).stats();
      assert.ok(stats.channels.some(channel => channel.stdev > 20), `${mode} must render a photograph, not a blank panel`);
    }
    imageMode = "valid";
  });
  await t.test("same-ID cover replacement changes the image URL", async () => {
    listing = { ...original, shareVersion: "replaced-cover-version" };
    const html = await (await page()).text();
    assert.notEqual(metadata(html, "og:image"), firstImage);
    assert.match(metadata(html, "og:image"), /replaced-cover-version$/);
  });
  await t.test("price and title updates are immediately reflected", async () => {
    listing = { ...original, title: "Updated property title", rent: 25000.5, shareVersion: "updated-price-version" };
    const html = await (await page()).text();
    assert.match(metadata(html, "og:title"), /^Updated property title/);
    assert.match(metadata(html, "og:description"), /₱25,000\.5\/month/);
    assert.match(metadata(html, "og:image"), /updated-price-version$/);
    await assertPng(await image());
  });
  await t.test("missing and corrupt photos return a branded fallback", async () => {
    listing = { ...original };
    for (const mode of ["missing", "corrupt"]) {
      imageMode = mode;
      assert.notDeepEqual(await assertPng(await image()), photoCard);
    }
    imageMode = "valid";
  });
  await t.test("long text fits the generated card", async () => {
    listing = { ...original, title: "Spacious commercial property with flexible options for your growing business near the city centre", area: "A very long neighbourhood and commercial district", city: "A long city name", floor: "Ground floor near the main entrance" };
    await assertPng(await image());
  });
  await t.test("private image URLs cannot be fetched by the renderer", async () => {
    listing = { ...original, imageUrl: "/api/admin/property-images/private-cover" };
    await assertPng(await image());
    assert.equal(privateImageRequests, 0);
  });
  await t.test("legacy API responses work during a rolling upgrade", async () => {
    listing = { ...original };
    delete listing.shareVersion;
    const first = metadata(await (await page()).text(), "og:image");
    assert.match(first, /\?v=2-[a-f0-9]{24}$/);
    listing.rent = 30000;
    assert.notEqual(metadata(await (await page()).text(), "og:image"), first);
  });
  await t.test("nonpublic and unknown properties expose no preview", async () => {
    for (const state of [{ status: "UNPUBLISHED" }, { status: "ARCHIVED" }, { publish: false }, { availability: "OCCUPIED" }]) {
      listing = { ...original, ...state };
      const response = await page();
      assert.equal(response.status, 404);
      assert.equal(metadata(await response.text(), "og:image"), undefined);
      const preview = await image();
      assert.equal(preview.status, 404);
      assert.equal(preview.headers.get("cache-control"), "no-store");
    }
    listing = { ...original };
    upstreamStatus = 404;
    assert.equal((await page()).status, 404);
    assert.equal((await image()).status, 404);
    upstreamStatus = 200;
    assert.equal((await image("invalid-reference")).status, 404);
    assert.equal((await page("invalid-reference")).status, 404);
  });
  await t.test("API failures are retryable and never cached as property images", async () => {
    upstreamStatus = 503;
    const response = await image();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.doesNotMatch(await response.text(), /Near Big 8/);
  });
});
