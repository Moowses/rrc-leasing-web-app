# Property locations and nearby search

This feature uses RRC's saved listing areas, cities and exact property coordinates. It does not use Google Places autocomplete or require a Google API key. Google Maps is used only for map links and reading shared map pins; no embedded map or paid geocoding API is installed.

## Add a property location

In **Admin → Content & listings → Edit listing**, find **Map location**:

1. Open the exact property in Google Maps and copy its Share link.
2. Paste the link into **Google Maps link**, then click **Read map pin**.
3. Click **Check on Google Maps** and confirm the pin is the correct property, not a nearby business or the map's viewport centre.
4. Click **Save listing**. The link and coordinates are saved with the listing, not on every keystroke.

If the share link cannot be resolved, right-click the exact property in Google Maps and copy its latitude and longitude into the two fields. Enter both values or leave both blank. Existing records receive empty location fields; no property coordinates are guessed or seeded.

A link can be saved without coordinates, but that property is excluded from distance-based searches until its pin is added. Changing the link clears an old unsaved pin to prevent mismatched locations. The editor waits for an active lookup before allowing Save and ignores stale lookup responses.

## Public search

- The search field suggests saved RRC areas and cities. It also accepts property names and references. Click **Search properties** to apply the search without navigation or refresh.
- Selecting an area includes its own listings, including those without pins, plus mapped properties within the chosen radius of mapped RRC properties in that area. This is proximity to known property pins, not an invented geographic centre or a neighbourhood boundary.
- **Near me** requests the visitor's location only after the button is clicked. Results contain mapped properties within 5, 10, 25 or 50 km, nearest first. Distances are approximate straight-line distances, not driving distances or travel times.
- Device coordinates stay in browser memory. They are not submitted to the RRC API, persisted in storage, added to a URL or included in application forms. Clearing the search removes that location from the search state. Typing another query cancels a pending result so it cannot overwrite the new input.
- Denied permission, timeouts, unavailable location and missing property pins have fallback messages; area search stays available. No browser-location permission is requested when the page loads or when there are no mapped properties.
- Category filtering, application/viewing forms and photo galleries retain their existing behaviour. Property detail pages show **Open in Google Maps** when a saved map link or pin is available.

## Data, API and access

Migration `20261215060000_add_property_locations` adds nullable `Property.mapUrl`, `latitude` and `longitude` columns. Existing rows are retained. A database check requires both coordinates together and enforces latitude ±90 and longitude ±180. No PostGIS installation or destructive migration is needed.

Public and admin listing DTOs add those three nullable fields. Create/update payloads accept them optionally; older clients that omit all three leave saved locations intact. Existing listing audit events record the previous and next locations along with the staff actor.

`POST /api/admin/property-location/resolve` accepts `{ "mapUrl": "https://maps.app.goo.gl/..." }` and returns an exact `{ "latitude": 0, "longitude": 0, "mapUrl": "..." }` pin when available. The existing content-management roles and session protection apply. Only validated HTTPS Google Maps hosts/paths are fetched, with manual redirect validation, a maximum of five redirects and an eight-second timeout. Viewport `@latitude,longitude` values are never mistaken for a property pin. Unreadable links fall back to manual coordinates; arbitrary URLs and private-network targets are rejected.

The frontend Permissions-Policy allows `geolocation=(self)` while keeping camera, microphone and payment blocked. No third-party scripts, frames or additional CSP origins are enabled.

## Checks and deployment

Run `npm run build` and `npm test` in `Backend`. Run `npm run build -- --webpack`, `npm run test:locations` and `npm run test:sharing` in `Front end`. The location test uses the installed TypeScript compiler to load the actual pure search helper; it does not depend on API tooling.

Coverage includes secure Maps URLs, exact-pin parsing, unsafe/looping redirects, finite coordinate pairs, omitted legacy fields, unauthenticated resolver rejection, area suggestions, nearby inclusion, missing pins, radius/category filtering, distance ordering, safe map links, server-rendered controls, self-only geolocation policy and the existing Facebook previews. A read-only local fixture browser check verified Bajada plus nearby results, empty-result recovery and the correct Google Maps pin link. Real visitor coordinates were not requested or used during testing.

Before production migration, take and verify a PostgreSQL backup and preserve the current source, build, dependencies, tasks and environment files. Build and test the release in staging. Apply the additive migration with `prisma migrate deploy`, then switch the existing API and website tasks to the built release. On application rollback retain the new nullable columns and migration record; do not reset or restore over live application data merely to roll back the frontend.

References: [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started), [browser geolocation requirements](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition).

## Deployment — 15 December 2026

Application commit `1329a22` was deployed to the existing Windows scheduled-task installation after both production builds and all 34 tests passed on the server (14 API, 5 location-search and 15 frontend/sharing checks). The additive location migration was applied successfully. All eight public listings and both private environment files matched the pre-cutover data checks. Public HTTPS checks confirmed the location controls, self-only geolocation policy, new nullable location DTO fields and HTTP 401 for an unauthenticated map resolver. The existing C-001 photo page and three-photo Facebook preview continued to return HTTP 200.

Recovery directory: `C:\RRC Web Server\RRC-Backups\location-search-20261215-135345`, restricted to Administrators and SYSTEM. The PostgreSQL dump was verified (43,275,949 bytes, 182 archive entries); previous source/runtime/dependencies, environment files, scheduled tasks and deployment results are preserved there.

At rollout all eight public properties had no saved map pins. Area/city searches work immediately. Accurate Nearby/Near me results require staff to add each property's verified link and coordinates in the listing editor. No production coordinates were fabricated and no real device location was requested during verification. The unrelated existing Next.js security upgrade remains pending.
