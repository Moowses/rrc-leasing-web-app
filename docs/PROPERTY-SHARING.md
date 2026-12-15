# Property links on Facebook

Share the normal property URL, for example https://rosefoodrealtycorp.com/properties/C-001. Facebook Pages, Groups and Messenger can read the server-rendered Open Graph tags without signing in or running JavaScript. No special Facebook link, application key or SDK is required.

Each published, available property supplies its CMS title, location, floor area and monthly rent, an HTTPS canonical URL, Open Graph metadata and a matching large Twitter/X card. The generated 1200 × 630 PNG shows a large cover on the left, up to two distinct saved gallery photos on the right, and an RRC-branded details strip below. One photo expands to fill the photo area; two show one photo per side. Failed photos are omitted, and a branded text card is used if no usable photos remain. Sample photographs are never substituted.

## Interfaces and caching

- The public property DTO adds `shareVersion`, an opaque hash of public listing data and existing property/unit modification timestamps. Cover replacement updates the parent property timestamp even when the image ID stays the same. No database migration is required.
- `GET /api/public/property-share-images/[reference]?v=2-[shareVersion]` returns `image/png` with a five-minute public cache. The prefix versions the card template. Increment it after a design change.
- Nonpublic properties and invalid references return 404. API/rendering failures return 503 and are not cached. Previously cached images may remain visible until the platform refreshes them.
- Server-side image fetching uses `RRC_PLATFORM_API_ORIGIN`, normally the loopback API at port 4180. Only public property-image paths are accepted. The renderer never fetches private staff images or arbitrary URLs.
- The renderer silently drops WebP input, so Sharp normalizes JPG/PNG/WebP photos locally, preserving aspect ratio and applying EXIF rotation. Decoded images are limited to 40 million pixels and resized inside 1200 × 900 before composition. Sharp is already used by Next.js; its installed version is now an explicit frontend dependency so deployment reliably includes it.
- Metadata and the property page share request-scoped parsed listing data. Next.js already recognizes `facebookexternalhit` and puts its metadata in the initial HTML head. No crawler override or page design change is necessary.

## Verification

From `Backend`, run `npm run build` and `npm test`. From `Front end`, run `npm run build -- --webpack`, followed by `npm run test:sharing`.

The sharing test launches the production Next.js build against a loopback fixture API. It checks crawler and browser metadata, one API fetch per property render, real PNG dimensions, one/two/three-photo compositions without duplicate cover tiles, portrait PNG/WebP photos, updated cover versions and prices, missing/corrupt photos, long text, private-image isolation, legacy API compatibility, nonpublic properties and API failures. It does not change production data, submit applications or send emails.

## Deploy and refresh Facebook

Use the existing backup and scheduled-task procedure in [WINDOWS-LIVE-SETUP.md](WINDOWS-LIVE-SETUP.md). This update includes both API and frontend code; preserve the existing environment files and PostgreSQL database. With the website task stopped, run `npm ci --include=dev` in `Front end` to install the locked dependencies, then build both projects before restarting the tasks. No Next.js upgrade, database migration, Apache change or pfSense change is included.

Check the public property URL and the exact `og:image` URL over HTTPS after deployment. In [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/), inspect the property URL and use **Scrape Again** to request a fresh preview. Existing Facebook posts may retain cached images. A simulated crawler test does not establish that Meta has refreshed its own cache.

## Static preview fonts

The regular website continues using its original variable fonts. The image renderer needs static faces because its font parser cannot read those variable fonts. Both preview faces are stored locally, so rendering does not contact an external font service.

- `Manrope-Bold.woff`: Manrope Latin 700 from `@fontsource/manrope` 5.3.2, https://cdn.jsdelivr.net/npm/@fontsource/manrope@5.3.2/files/manrope-latin-700-normal.woff; SHA-256 `ebf46f8ad3e7697bc5249c1ab2904c2b5eeb5c422e5f65c4454eaf7b4b4f8d86`.
- `SourceSans3-Regular.ttf`: Adobe Source Sans 3 static regular, https://github.com/adobe-fonts/source-sans/blob/release/TTF/SourceSans3-Regular.ttf; SHA-256 `4644c81b86ec9caaa76b634889968ed3c4f4f52f054855933acc7c2b21e53b0f`.

Their SIL Open Font License notices accompany them as `Manrope-share-OFL.txt` and `SourceSans3-share-OFL.txt`. The original RRC logo is used unchanged.

## Local verification — 15 December 2026

Both production builds passed. All nine backend tests and fourteen frontend sharing tests passed. The real C-001 public cover and two saved gallery photographs were rendered and visually checked, together with the long-title and missing-photo designs. The C-001 preview used the current CMS rent of ₱20,000. No production records were edited.

Deployed on 15 December 2026 as application commit `11c80f5`. SSH became reachable and the server passed the same nine backend and fourteen frontend sharing tests before cutover. Certificate-validated public HTTPS checks confirmed the crawler metadata, browser metadata, 1200 × 630 PNG, three saved C-001 photos, eight preserved public listings and HTTP 401 for unauthenticated staff API access. Both scheduled tasks are running. Facebook's own cache was not forcibly refreshed; use its debugger if an existing post retains an old thumbnail.

Recovery details are recorded in [WINDOWS-LIVE-SETUP.md](WINDOWS-LIVE-SETUP.md). The current Next.js 16.4.0 build reports an existing security vulnerability; its security upgrade remains a separate maintenance task.
