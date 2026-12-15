# Installed Windows Server setup

Deployment verified on 12 October 2026. Application code: `4b71f95` on `main`.

## Active installation

- Server: `192.168.1.8`.
- Repository: `C:\RRC Web Server\rrc-leasing-web-app`.
- Next.js: `Front end`, bound to `127.0.0.1:4181`, running the production build (not development/watch mode).
- API: `Backend`, bound to `127.0.0.1:4180`.
- Database: the existing `rrc_platform` PostgreSQL database. It was not reset or replaced.
- Private settings: `Backend\.env.production` and `Front end\.env.production`, readable by Administrators and SYSTEM; not in Git.
- Scheduled tasks: `RRC Leasing Platform` and `RRC Leasing Website`, running as SYSTEM with startup triggers and restart-on-failure settings.
- Public site: `https://rosefoodrealtycorp.com/`.
- Staff dashboard: `https://rosefoodrealtycorp.com/admin`.

Only the canonical RRC HTTPS virtual host was changed to forward to Next.js. Its certificates, HTTP redirect, www redirect, and the other hosted sites were preserved.

## Preserved data and recovery material

The upgrade preserved six properties, six units, six leasing/viewing requests, two documents, and one staff account. Document/image byte totals, staff/password hashes, and unit price/availability hashes matched the pre-upgrade baseline. The existing Super Admin account was not reset.

Recovery folder: `C:\RRC Web Server\RRC-Backups\20261012-121906`.

It contains a verified PostgreSQL custom-format backup, the previous private environment file, exported scheduled tasks, Apache configuration backups, tracked legacy source, and the recoverably archived `legacy-platform` and `legacy-website` folders. Nothing was permanently deleted. The active repository remained at its original location; do not move that whole folder using the separate-release cleanup example in `WINDOWS-DEPLOYMENT.md`.

## Checks completed

- Homepage, admin HTML, catalogue, and an existing listing image returned HTTP 200 over certificate-validated HTTPS using the server's loopback address with the correct hostname/SNI.
- The public catalogue contained all six listings.
- Unauthenticated staff API access returned HTTP 401.
- Old resubmission paths redirected to the new fragment-token URL.
- HTML had one nonce-based CSP; its script nonces matched and no development HMR client was present.
- Zoho SMTP connection and authentication passed with the existing credentials. The old `RRC_SMTP_USERNAME` and `RRC_SMTP_FROM_ADDRESS` settings were mapped to the new `RRC_SMTP_USER` and `RRC_SMTP_FROM` names. No test email or real application was submitted during deployment, so inbox delivery is not proven by this authentication check.

The dependency audit reported three high-severity entries in the Prisma tooling dependency chain. No automatic dependency or major-version upgrade was performed during the production cutover; this requires a separately tested maintenance update.

## Office access

At deployment time the development laptop's Ethernet adapter used public DNS, resolving the hostname to `136.239.185.10`. Inside the office, that route reached the router and produced a certificate warning. Querying pfSense at `192.168.1.1` instead returned the configured internal website address, `192.168.1.8`.

The user chose to leave laptop DNS unchanged. No hosts-file override, certificate bypass, or router change was applied. Normal domain access from that laptop therefore remains a network-routing limitation, separate from the verified server deployment. Browser UI sign-in on the live hostname was not tested through that blocked route.

## Deploy the property page and photo upload update

This update changes both the website and API. It does not change the database schema, application dependencies, Apache, or pfSense. Run this in PowerShell as Administrator on the Windows server. It assumes the existing scheduled-task installation and its installed dependencies.

```powershell
$ErrorActionPreference = 'Stop'
$rrcRoot = 'C:\RRC Web Server\rrc-leasing-web-app'
$rrcGit = 'C:\Program Files\Git\cmd\git.exe'
$rrcNpm = 'C:\Program Files\nodejs\npm.cmd'
Set-Location -LiteralPath $rrcRoot
if ((& $rrcGit branch --show-current) -ne 'main') { throw 'The server checkout must be on main.' }
if (& $rrcGit status --porcelain) { throw 'Check the local changes before deploying.' }
& $rrcGit pull --ff-only origin main
if ($LASTEXITCODE -ne 0) { throw 'Could not pull the update.' }

Stop-ScheduledTask -TaskName 'RRC Leasing Website'
Stop-ScheduledTask -TaskName 'RRC Leasing Platform'
Set-Location -LiteralPath (Join-Path $rrcRoot 'Backend')
& $rrcNpm run build
if ($LASTEXITCODE -ne 0) { throw 'API build failed.' }
Set-Location -LiteralPath (Join-Path $rrcRoot 'Front end')
& $rrcNpm run build -- --webpack
if ($LASTEXITCODE -ne 0) { throw 'Website build failed.' }
Start-ScheduledTask -TaskName 'RRC Leasing Platform'
Start-ScheduledTask -TaskName 'RRC Leasing Website'
```

After both tasks are running, open [C-001](https://rosefoodrealtycorp.com/properties/C-001) and check its cover photo. In the staff dashboard, open **Content & listings → C-001 → Edit**. To add real photos, select them under **Gallery photos**, click **Save listing**, then reopen the editor and the public property page. The deployment does not add any test photos to the live listing.

## Restart and health checks

Run PowerShell as Administrator on the server. There is no `Restart-ScheduledTask` cmdlet; stop and start the tasks explicitly:

```powershell
Stop-ScheduledTask -TaskName 'RRC Leasing Platform'
Stop-ScheduledTask -TaskName 'RRC Leasing Website'
Start-ScheduledTask -TaskName 'RRC Leasing Platform'
Start-ScheduledTask -TaskName 'RRC Leasing Website'

Invoke-WebRequest 'http://127.0.0.1:4180/healthz' -UseBasicParsing | Select-Object StatusCode,Content
Invoke-WebRequest 'http://127.0.0.1:4181/' -UseBasicParsing | Select-Object StatusCode
Get-ScheduledTask -TaskName 'RRC Leasing Platform','RRC Leasing Website' | Select-Object TaskName,State
```

For later code updates, stop both tasks before dependency installation/building, take a new database backup before migrations, install build dependencies with `npm ci --include=dev`, explicitly generate Prisma, build both projects, and use only `prisma migrate deploy`. Check every command's exit code before continuing. Keep the two server environment files and existing database. Do not run `migrate reset`, `db push`, sample seeding, or a staff password reset as part of an update.

Apache logs for this site are `C:\WebServer\apache\logs\rosefoodrealtycorp.com-ssl-error.log` and `rosefoodrealtycorp.com-ssl-access.log`. Application email delivery records are available in the admin dashboard; SMTP authentication alone does not establish recipient delivery.

## Facebook property sharing rollout — 15 December 2026

Application commit: `11c80f5` on `main`. Property URLs now provide server-rendered Open Graph metadata and generated 1200 × 630 sharing images: large cover on the left, up to two saved gallery photos on the right, and RRC branding, property details and rent below. The existing property-page layout and application/viewing forms were retained.

The release was built in a protected staging folder while the previous application remained online. All nine API tests and fourteen frontend sharing tests passed on the server before a brief scheduled-task cutover. Sharp 0.35.5 is now an explicit locked frontend dependency for reliable JPG/PNG/WebP normalization. No database migration, sample seeding, staff-account change, mail test, Apache change, pfSense change or laptop DNS change was performed.

Recovery directory: `C:\RRC Web Server\RRC-Backups\facebook-sharing-20261215-130321` (Administrators and SYSTEM only). It contains:

- Verified PostgreSQL custom-format backup `database.dump` (43,275,843 bytes; its archive index was successfully read).
- Previous tracked source in `source-before.zip` and copies of both private production environment files.
- Exported scheduled tasks and previous working API/website build and dependency folders under `previous-runtime`.
- The staged release source, deployment helper, build log, live C-001 preview and `deployment-result.json`.

The previous application commit was `f735ea2`. During cutover the old runtime folders were moved into the protected recovery directory rather than deleted. Rollback must restore the matching previous source, `Backend/dist`, both dependency folders and `Front end/.next`, then restart the existing tasks. The database was not changed by this release and must not be reset as part of application rollback.

Post-deployment checks passed through certificate-validated HTTPS, including ordinary DNS resolution from the development PC: C-001 returned HTTP 200, Facebook crawler tags were in the initial HTML head, the generated PNG returned HTTP 200 at 1200 × 630, all three saved C-001 photos were used, all eight public listings matched the pre-cutover data, and unauthenticated staff API access returned HTTP 401. Both production environment files matched their pre-deployment hashes and both scheduled tasks were running.

Normal property links can now be shared directly. To refresh an old Facebook preview, inspect the URL in [Sharing Debugger](https://developers.facebook.com/tools/debug/) and request **Scrape Again**. Meta's own cached preview was not forcibly refreshed during deployment. The existing Next.js security upgrade remains a separate maintenance task.

## Location search rollout — 15 December 2026

Application commit `1329a22` adds location suggestions from RRC's saved areas/cities, nearby property filtering, a user-initiated Near me option and Google Maps link/pin fields in the listing editor. It uses no Google Places key or paid geocoding service. See [PROPERTY-LOCATION-SEARCH.md](PROPERTY-LOCATION-SEARCH.md) for staff instructions and the distance/privacy rules.

Both projects were built in staging and all 34 tests passed on the server before cutover. Migration `20261215060000_add_property_locations` added nullable map URL/coordinate columns and their pair/range constraint. The previous application stayed online during staging and migration. The database was not reset or reseeded.

Protected recovery directory: `C:\RRC Web Server\RRC-Backups\location-search-20261215-135345`. The verified PostgreSQL backup is 43,275,949 bytes with 182 archive-index entries. Source, working builds/dependencies, scheduled tasks and private settings are also preserved. On application rollback retain the additive nullable columns and migration record; do not drop columns or restore over incoming applications merely to change the application version.

Post-cutover HTTPS checks passed: homepage/location controls HTTP 200, `geolocation=(self)`, all eight public listings retained, nullable location fields present, unauthenticated resolver HTTP 401, and the existing C-001 page/Facebook PNG HTTP 200 at 1200 × 630. Private environment hashes matched their backups. Staff must add verified map pins to the existing listings before distance-based searches can include them; all eight had empty location fields at rollout.
