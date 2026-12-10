# Current handoff — 2026-10-18

This is a snapshot, not a new task list. Verify Git status before proceeding.
User wants lower usage through short project context and fresh focused chats.

## Repository status at handoff

Branch `master`, origin `https://github.com/ammonkennedy/GeoField.git`.
HEAD `3dc2d87` (Track updates); local origin/master matches it, but no fresh
remote fetch was done for this handoff. Earlier `fb4b523` added native Android,
Track/saved-trail support and accumulated fixes.

Uncommitted application work: track dataset assignment, plus its docs/tests.
Files: `src/pages/track.tsx`, `src/pages/dashboard.tsx`,
`src/components/TrackDatasetSelect.tsx`, `src/components/DatasetTracks.tsx`,
`src/lib/tracks.ts`, `src/lib/track-sync.ts`, `src/lib/sync-tracks.ts`,
`tests/track-sync.test.ts`, `docs/TRACK.md` (all under artifacts/geofield).
This guide and handoff are also new local files. Do not assume these are pushed.

## Recent feature state

- Track records walks with Activate/Stop, durable GPS points, distance and filtered
  elevation estimates; native background plugin support; website foreground only.
- Hiking trail popups have Download. USGS saves full selected segments; OSM route
  members come from Overpass. Downloads save geometry, not base-map tiles.
- Custom tracks and Downloaded tracks are always listed below the large Activate
  button. Stop opens naming popup; cancel keeps default. Confirmed Delete hides
  route/list entries and queues a deletion tombstone; active tracks cannot delete.
- Map `?track=<id>` frames the selected route and skips automatic GPS following.
- Tracks sync through immutable private S3 snapshots in existing identity storage.
  Concurrent revisions are preserved; deletion suppresses stale revisions.
- Latest work adds Dataset dropdowns to both track types, No dataset option, and
  clickable dataset track cards below samples/measurements. Dataset assignment is
  included in snapshots. Offline local dataset IDs resolve to cloud IDs before
  upload; unresolved assignments stay pending.

## Validation already performed on latest application changes

Shared app typecheck and Vite build passed; 308 regression tests passed.
Isolated browser checks passed for dataset assignment, persistence after reload,
placement below measurements, and unassignment. Earlier browser checks covered
track naming, deletion, route rendering and avoiding automatic GPS follow.
Latest web assets copied to Android and iOS projects; this is not a new native
build/store release. No live website deployment verified for these changes.

Evidence logs may remain in `/tmp/geofield-track-dataset-{types,tests,build}.log`.
Temporary browser tests in `/tmp/geofield-track-testing/` are optional evidence,
not durable repo tooling. Use repo tests as the maintained baseline.

## Limits to retain in future reports

- Live two-device AWS track sync and sustained physical-phone locked-screen
  recording have not been validated. Prior native compilation passed, not field GPS.
- Downloaded trails currently show elevation gain/loss as Unavailable. Recorded
  walks use available GPS altitude. Trail downloads do not include offline tiles.
- Download UI/geometry was tested with mocked network fixtures; latest live
  Overpass requests did not return usable JSON, so live service success is unverified.
- Android emulator launch behaved inconsistently after a prior install; do not
  infer a physical-device pass. Preserve installed user data when investigating.

Next work should follow the user's new request. No need to repeat completed
checks or scan the entire repository merely to start a new conversation.

## Nov 1 — Regional Geology offline caching (local, not deployed)
- Regional Geology previously used direct remote Macrostrat vector tiles, with no durable offline cache. Added shared MapLibre protocol in Map View/trip planner; viewed tiles persist in separate IndexedDB `geofield_geology_tiles_v1`. Cache-first; 32 MiB cap, preserves existing tiles and reports full/unavailable storage. No account data or offline edit queues changed.
- UI explains that areas/zoom levels must be viewed online first; basemaps and extra source details are not included. This is viewed-tile caching, not an area-download feature.
- Focused geology/cache tests (12), app typecheck and Vite build passed. No physical-phone airplane-mode test, native asset copy/build, or deployment performed.

## Nov 1 — Offline geology area downloads (local, not deployed)
- Added Download geology area, progress/cancel, and saved-area picker to Map View and trip planner. Saves visible extent at zooms 0–14, caps each job at 600 tiles / three concurrent requests; interrupted tiles survive retry. Completion metadata only saved after all tile writes succeed. Cache budget now 128 MiB, separate from field/account storage, no automatic eviction. Geology source maxzoom 14 allows magnification of saved detail at higher zoom.
- PRISM/fault rendering no longer waits for remote tile completion; trip planner initializes on style.load. Offline geology taps show stored polygon attributes immediately. Neutral map background, offline status, and online-event source retries added.
- 32 focused tests passed (geology caching/downloads/queries, PRISM, track map); typecheck and production web build checked. No physical-device offline validation, native asset copy/build, push, or deployment. Satellite/street/topo/terrain, public trail/soil services and additional geology references still require network.

## Nov 1 — Forgot password (local, not deployed)
- Login adds Forgot password → email code → code/new password/confirmation → sign-in, plus resend cooldown and expired/incorrect-code handling. Handles Cognito RESET_PASSWORD step and PasswordResetRequiredException. Keeps offline account/data untouched.
- API wraps Amplify resetPassword/confirmResetPassword through password-recovery.ts. Never compares with old password or trims password characters; successful code verification is required.
- Backend explicitly sets PasswordHistorySize=0 and verified_email recovery. This configuration must be deployed for live reuse behavior; no live account reset/email or backend deployment performed.
- Two isolated recovery tests pass, including same-password reuse and failed-code rejection; library/app typechecks and production build pass. No phone UI test.

## Nov 1 — Signup without initial email code (local, not deployed)
- Added Amplify preSignUp trigger for self-service email/password signup: autoConfirmUser=true, autoVerifyEmail=true, phone unchanged/false. Email recovery eligibility must be enabled for the requested Forgot password flow; the flag is not independent proof of email ownership. Password recovery still requires the emailed code. Admin/external-provider events are unchanged.
- Login respects isSignUpComplete and returns new users to sign-in without confirmation. Keeps fallback for older unconfirmed accounts/backends during rollout; removes prominent Verify your email action.
- Five signup/recovery tests, app typecheck, production build passed. Backend configuration typecheck also run. Backend/frontend deployment and live signup/recovery testing remain outstanding; no real accounts modified.

## Nov 11 — Quiet airplane-mode sync
- Android WebView can report online during transport failures. Sync now treats pure connection failures as offline UI state, clears the red error banner, and retains bounded retries and all pending records. Mixed data/auth/server failures still surface normally. Successful sync or online event restores connection status.
- Five sync-retry tests, app typecheck, and Android debug build passed. Updated connected Samsung via adb install -r; no uninstall/storage reset. No full airplane-mode/reconnection data-sync test performed.

## Nov 11 — Ecuador sample safety audit
- Fixed reopening queued edits by cloud ID, saving sheets after queue sync, stale local edit/deletion protection, draft account binding, async media sheet/account guards and submit locking. Cloud sync updates now use a server-side updatedAt condition; malformed cloud sample fields fail instead of silently becoming empty.
- All 414 regression tests, library/app typechecks, web build and Android debug build passed. New isolated tests include 120 offline water samples with lost upload responses. No installation/deployment/live AWS or physical airplane-mode test performed for these new fixes.
- See `artifacts/geofield/docs/SAMPLE-FIELD-READINESS.md` for scope, evidence and the remaining phone/reconnect release gate. Unsaved forms are not persistent drafts; exports exclude photo/video binaries.

## Nov 17 — Multi-day offline reopening
- Remembered-account startup now falls back to local access after 1.5 seconds if a network/account request stalls while Android reports online. Late results cannot replace the remembered account; explicit logout behavior remains intact.
- Added 30-day/120-launch simulated account tests and 30-day/120-storage-reopen sample/cache tests, retaining water values and attachment references. All 417 regression tests passed; library/app typechecks passed. These are isolated simulations, not physical-phone or attachment-playback verification. No native installation/deployment performed.

## Nov 21 — Sample parameter ordering
- Added earlier/later buttons for basic fields, built-in parameters and custom parameters within their sections. Applies to water, rock, soil/sediment, other and legacy air sheets. Stable React keys retain field identity while moving.
- Set as default is always available and stores basic/built-in order plus ordered custom labels separately per sample type in the existing local template storage. Legacy label-array templates still load. Storage errors report failure without changing sample data; defaults are device-local.
- Two ordering regression tests, app typecheck and web build passed. No native build/install or deployment. Existing iOS project settings changes left untouched.

## Nov 21 — Combined sample parameters
- Custom fields now append directly to the built-in parameter grid, with the same earlier/later controls and a shared order. Removed the separate Custom Parameters section. Other Sample Type participates in its parameter grid too.
- Default templates retain custom field IDs with their labels so mixed built-in/custom order survives reopening; old label-only defaults remain supported. Moving/removing fields does not change their values.
- Three ordering tests and app typecheck passed. No native installation or deployment.

## Nov 22 — 24-hour time
- Shared app date/time displays now explicitly use h23 (00:00–23:59), including existing sample cards, map popups, notes and track times. Existing timestamps are not migrated or shifted.
- Sample/measurement date-time editors use a date input plus validated HH:mm text entry, independent of native AM/PM picker settings. ISO timestamps are converted to local values for editing; unchanged records retain their original timestamp.
- Two time-format tests and app typecheck passed. Spreadsheet creation times already use HH:mm. No native installation/deployment; free-text notes/custom values are not rewritten.

## Nov 22 — Project deletion choices
- Dashboard offers Project only (detach records) or Delete data (archive then tombstone), plus Cancel. Applies to samples/attachments, measurements, tracks, saved stereonets and linked trips/sites; unrelated notes have no project association and are untouched.
- Project deletion mode persists on the local dataset for sync. Before final cloud deletion, downloads cloud samples/measurements and syncs tracks/stereonets/trips, applies the same mode, then uses existing record sync queues. Stops on enumeration failures/account changes/active recording; preserves pending edits. Local project hidden immediately on dashboard.
- Recently Deleted supports archived tracks/trips/stereonets and deduplicates local/cloud sample/project rows. Restored snapshot records use new IDs to avoid deletion-wins sync; project-deleted sample drafts restore as new queued samples to retain unsynced edits. Restored content is detached from the deleted project. Track geometry/media references are retained.
- 425 full regression tests passed, then four focused deletion tests passed (including added unrelated-project case). App typecheck/web build passed before final track concurrency guard; focused tests passed afterward. No physical-device/cloud deletion test, native install, or deployment. Prior time-format changes retained, including a fixed Node-compatible import in track-map.ts.

## Nov 22 — Return sample edits to originating project
- Project sample links carry their originating project ID. Save/Update, Cancel and the sample back arrow return there; All Samples entry still returns home. New project samples use the same path.
- Uses Wouter useSearch so query parameters are read correctly. Resolves offline project IDs after sync and falls back home if the originating project was locally deleted.
- App typecheck and web build passed. No native install/deployment.

## Nov 22 — Editable sample UTM
- Sample sheet now exposes WGS84 zone, hemisphere, easting and northing. Valid manual UTM edits commit to GPS on blur/Enter; GPS edits regenerate the UTM display. Invalid/incomplete UTM blocks form submission and retains the previous GPS value.
- No conversion back to GPS occurs during mounting, GPS updates or untouched focus/blur; automatically captured GPS precision is retained. Beginning a UTM edit cancels an outstanding GPS result so it cannot overwrite manual work. Refresh GPS remains available and updates both displays.
- Added inverse WGS84 transverse Mercator and fixed longitude +180 zone selection. Three tests cover hemispheres, Ecuador/other-zone round trips, antimeridian rounding and invalid inputs. Typecheck passed; web build verified. No physical-phone test/native install/deployment.

## Nov 22 — False recovered samples during photo additions
- Found two same-device sync races: an open queued sheet saved after photo upload saw local/cloud attachment paths as different content and lost its baseline; edits made during upload remained creates instead of updates.
- Added narrowly matched upload equivalence (same attachment ID/local key, only transport metadata changes). Reopened edits reuse the confirmed revision; changed pending edits are rebased to the acknowledged sample ID/revision. Editor can refresh an unchanged cached baseline. Real field/caption/photo conflicts still preserve recovery copies.
- All 432 regression tests passed, including camera-roll addition after upload, edit during upload, real attachment changes and existing conflict tests. App typecheck/web build checked. No existing recovered records removed or merged; no device/live-account reproduction, installation or deployment.

## Nov 24 — Manual elevation verification
- Manual elevation in metres is available across sample sheets and planar/lineation measurement editors. Zero, negative and cleared elevations are supported; manual edits clear GPS altitude accuracy. Pending GPS responses preserve edited elevation.
- GPS refresh now updates the legacy sample altitude field too, preventing a cleared/unavailable elevation from falling back to an old altitude. GPS notices distinguish unavailable GPS altitude from preserved manual elevation.
- Five measurement edit tests, app typecheck and web build passed. No physical-device verification, native installation or deployment.

## Nov 24 — Place sample point on map
- Added Place point beside Location / GPS for all sample sheets. Modal follows trip planning map layout and shares its extracted map style; satellite/street/topographic controls, current-position control, tap/drag pin, GPS/UTM/elevation preview, Cancel and Save. Save applies to the open sheet; normal sample Save/Update persists through existing queues and map location parsing.
- Manual point saving cancels pending GPS, updates location and elevation/legacy altitude together, and clears old GPS/elevation accuracy. Account changes block applying the picker result; Cancel leaves sheet fields untouched.
- Terrain elevation comes from zoom-12 Terrarium tiles with an eight-second network timeout, caching public tiles for offline reuse. Missing/failed coverage remains null rather than zero or the previous point's elevation. Basemap offline availability still depends on cached coverage.
- Six focused terrain/UTM tests, app typecheck, web build and diff whitespace check passed. No physical-device/browser interaction verification, native installation or deployment.

## Nov 24 — Project reference points in Place point
- Place point map now includes the shared project multiselect (Select all/Uncategorized), sample/future-site and measurement reference markers, label popups, and Show points to frame the selection. Reference marker clicks do not move the new pin.
- Combines cloud listings, account-scoped cached samples, pending edits and locally saved measurements; queue deletions suppress old cloud markers and project aliases use the shared identity resolver. Local data events refresh the display; no records are changed by toggling projects.
- App typecheck, ten focused project-selection/cache/queue tests, web build and whitespace check passed. No physical-device interaction test, native installation or deployment.

## Nov 24 — Deletion blocked by local project sync
- Sync's unresolved-local-project guard also skipped deleted sample queue entries, leaving deletions stuck with the pictured error. Ordinary sample deletions now bypass that relationship guard; active uploads still wait for the project.
- When the deleted sample never reached cloud, its stable-ID deletion record is created without an unresolved local project relationship, then cloud deletion must be confirmed before clearing the queue. Original archived fields/project/media stay unchanged; no attachment upload is required for deletion.
- Sixteen queue sync tests (including local-project deletion regression), app typecheck/web build and whitespace check passed. No actual user sample deleted or device state inspected; fix not installed/deployed.

## Nov 24 — Apply parameter defaults when reopening samples
- Existing cloud and queued sheets regenerated custom parameter IDs, so saved mixed built-in/custom order could not match them. Hydration now matches custom labels to the current per-type template IDs, handling duplicate labels separately and preserving all values and unmatched parameters.
- Basic/parameter order reloads when the sample ID changes as well as its type. Default confirmation now states existing and future sheets; defaults remain device-local as before.
- Five ordering regression tests, app typecheck/web build and whitespace check passed. No native install/deployment or physical-device verification.

## Nov 24 — Return to previous page
- Added tracked in-app browser history metadata, preserving other history state and resetting app-back depth at sign-in boundaries. Shared Back buttons in mobile header/desktop layout now return through actual route history for projects, clinometer, stereonets, map, tracks and other shared pages. Explicit All Samples navigation remains available.
- Sample Save/Update, Cancel and back arrow use that history; direct-open sheets retain project-aware fallback. Support uses the same Back action. Direct links without known app history use a replace-navigation fallback instead of leaving the app.
- Three navigation tests (including mocked history traversal/state preservation), app typecheck/web build and whitespace check passed. No physical-device/native back-gesture verification, native install or deployment. Route return does not retain every page's transient filter/editor state.

## Nov 24 — Website deployment failure diagnosed
- Read live geofielddata.com index/bundle: index-B1Et8PX8.js still has NTU and lacks Place point/project reference points/new back navigation. GitHub master matches local HEAD 9b39d6c, but further local changes remain uncommitted.
- AWS Amplify d2vn10cqbsssgw/master auto-build enabled. Jobs 212–215 all failed; latest job 215 (9b39d6c) failed Nov 24 21:12 UTC in backend assembly: cannot import amplify/auth/pre-sign-up/resource. Deploy/verify canceled.
- Trigger file is tracked/present. Fixed extensionless auth import to ./pre-sign-up/resource.ts, consistent with backend.ts. Reproduced Node module-not-found before fix; successful module import plus all three signup tests afterward. No AWS resources changed, Git push or deployment performed.
- Xcode build script only runs local web build and cap copy ios; it does not push Git or publish Amplify. A successful native build cannot verify backend compilation/deployment.

## Nov 24 — Current website successfully published
- User authorized publishing all current changes. Pushed 7494278 (signup import fix) after existing feature commit 29f1e0d. Amplify job 217 completed BUILD/DEPLOY/VERIFY SUCCEED; deployment finished Nov 25 02:18:49 UTC (Nov 24 local).
- Live geofielddata.com/www.geofielddata.com now serves index-NQgSY3ei.js. Verified bundle includes Place point, project points, FNU, Back navigation and existing/future parameter-default ordering. Isolated mobile Chromium guest checks passed sample sheet, FNU, picker/project selector, Back and direct /strike-dip, /support, /login routes without uncaught errors. External API writes blocked; no real account/data changes in tests.
- All 442 regression tests, app typecheck and production build passed before push. AWS backend updated successfully in job 217; live account cross-device behavior not tested.
- Added AGENTS guidance to monitor future website deployments and report failures. Automatic email notifications are currently disabled; asked user for destination email, awaiting reply. Do not claim ongoing alerts are enabled until configured and recipient confirms subscription. Local documentation changes after deployment are not pushed.

## Nov 25 — Project denial displayed during sample deletion
- Traced screenshot's UUID-labelled DatasetAccessDenied to deleteFolder/restoreFolder; updateFolder uses project name and deleteSample never calls this helper. Background project sync catches failures and continues processing sample queue, so banner alone does not establish sample deletion failed.
- Added delete/restore operation context to authorization errors and clarified project sync versus sample deletion. Existing one-time credential refresh, ownership enforcement and durable pending data remain intact. No cloud ownership mutation or real user deletion performed.
- 21 authorization/sample-queue regression tests, library typecheck and whitespace check passed. Underlying rejection for 64465a5f-bbb8-41d6-9dbc-8f6d42eb46a0 is not resolved: requires account/cloud record verification. Changes local only, not deployed or installed.

## Nov 25 — Storage quota during iPhone photo use
- User reported quota blocking new input on iPhone after adding photos; no exact error/device storage inspection available. Found small localStorage sample cache with duplicate backups, and native photos/videos using browser IndexedDB/base64 storage. No global record-count cap found in audited sample/API storage paths.
- New native attachments use verified, account-scoped private Filesystem Data files; old IndexedDB media remains readable. Web attachments use binary Blobs instead of base64 storage. Existing photo/video metadata/upload interfaces retained; native keys include MIME/account and remain recoverable from cloud on other devices. Account deletion removes only its new native media. Failed sample-sheet saves reuse verified attachment metadata on retry to avoid duplicate media files.
- Cloud sample cache moved to account-scoped IndexedDB transactions with startup loading gate, verified migration before removing legacy cache copies, timestamp/tombstone merging, and awaited cache persistence before queue acknowledgment. Sign-out retains offline cache. Account deletion cleans its cache. Pending queues/other collections still use durable localStorage; this is increased capacity, not unlimited storage or a removal of OS quotas.
- Durable array saves no longer require room for a duplicate backup before committing; under quota pressure remove only the current collection backup when a valid primary remains. Failed primary replacement preserves previous data. No original attachments/user records purged for capacity.
- Added fake-indexeddb 6.2.4 test dependency; restored unrelated dependency changes from pnpm resolution. 456 full regression tests, app typecheck, production web build and whitespace check passed. Tests cover 8MB legacy cache, failed migration/writes, account isolation, concurrent cache writes, 30-day offline reopening, native filesystem mock roundtrips/failures, and old/new web media formats. No physical iPhone testing, native asset copy/install, Git push or website deployment.

## Nov 25 — Confirmed missing cloud project caused stuck deletion
- New screenshot identifies pending delete of 64465a5f-bbb8-41d6-9dbc-8f6d42eb46a0. Read-only AWS lookup against configured GeoField API nmogeetkqrefpdqt5m6wvpl6ui / us-east-2 used strongly consistent DynamoDB GetItem: record absent. No cloud mutations performed.
- Inspected deployed getDataset resolver: absent records return null without errors; existing records excluded by owner authorization return Unauthorized. Added deletion-only fallback after the existing refreshed mutation retry: authenticated account-bound Dataset.get must return explicit null with no errors before treating deletion as already complete. Existing/inaccessible records, network failures, undefined/partial responses and account switches remain pending. Normal project content preservation and Recently Deleted remain unchanged.
- 30 targeted authorization/project-deletion/sample-queue tests, library and app typechecks, production web build and whitespace check passed. Local fix only; no push, deploy or native install. Once the updated client is installed, Sync now should finish this specific obsolete project operation.

## Nov 26 — Account-wide saved defaults and preferences
- Confirmed sample-sheet defaults, clinometer presets, north-reference choice, custom map layers and export preferences were device-only; export defaults were account-isolated locally but not cloud-synced. Added account-scoped durable preference revisions and owner-protected S3 sync under existing media permissions, independently per sample type/setting/layer. No backend schema changes.
- Uploads require readback confirmation before acknowledgment. Offline edits and edits made during upload remain pending. Immutable cloud revisions retain previous versions; concurrent same-setting edits converge by timestamp/revision (client-clock based). Layer deletions use tombstones. Unresolved clinometer project references wait without blocking unrelated settings.
- Legacy defaults migrate once for their local owner, retaining originals; existing cloud values win over legacy imports. If different old devices had different defaults, explicitly Set as default on the desired device after upgrading to select the intended account version. No revision-history UI added.
- Shared sync now includes settings/pending status, save-triggered sync and 30-second visible-page preference refresh. Incoming sheet/export defaults avoid replacing active user configuration edits; compass reference changes apply outside active capture. Calibration, downloads and transient UI state remain device-specific.
- 471 full regression tests passed; two additional invalid-data/migration regressions and the preference suite passed afterward. Library/app typechecks and production build passed; final input validation changes typechecked. No real-account cross-device or physical-phone testing. Changes are local only: no Git push, website deployment, Capacitor asset copy or native installation performed. Both clients must be updated for the new preference sync.

## Nov 26 — Excel sample-type filtering, field notes and embedded photos
- Export previously discovered every stored field, including registered fields left behind after switching sample types; media was explicitly omitted. Added field ownership for water/rock/soil/air/other, preserving shared location/date fields, explicit custom parameters and populated unknown legacy fields. Workbook generation also rejects stale saved columns from other types; source records remain unchanged.
- Nonempty sample Field Notes (including legacy fields.notes/fieldNotes) now get a Sample Notes sheet even when a saved column preference hides notes. This is sample notes, not standalone Notes-feature documents. Existing type sheets/custom ordering/orientations remain.
- Both Excel sample export paths now embed selected samples' photos in a labeled Sample Photos sheet (sample ID, project, caption). Resolve local native/IndexedDB images first, then fresh cloud URLs; embed PNG/JPEG bytes, convert other browser-readable images to PNG. Missing/unreadable photos stop export with a named-sample error, preventing silent partial workbooks. Videos are not embedded. Account changes abort photo collection. Explicitly empty media lists do not resurrect old images.
- Uses SheetJS ESM CFB ZIP support to add Open XML drawings without new dependencies; declarations isolate its explicit ESM entry. 23 export regression tests, app typecheck, production build and whitespace check passed. Independent Python ZIP/XML/relationship validation passed for /tmp/geofield-photo-export-check.xlsx. No Excel UI/physical-phone validation, Git push, web deployment or native copy/install. Earlier account-sync changes remain uncommitted alongside this work.

## Nov 26 — Limit Excel parameters to actual sample-sheet fields
- Tightened exports to an explicit per-type form-field allowlist plus visible shared fields and named custom parameters. Removed unknown legacy/internal metadata, Record Created, redundant raw latitude/longitude, accuracy metadata, legacy rock strike/dip and duplicate Other title columns. Project/Field Notes labels now match the sheet. Older altitude-only values export once as the visible Elevation field. Stored sample data, notes/photo sheets and measurement exports remain intact.
- App typecheck and all 24 export tests passed, including an exact-column regression for internal planning/sync fields and duplicate coordinates. Whitespace check passed. Local changes only; no deployment/native installation.

## Nov 27 — Duplicate custom export labels and sparse values
- Inspected both supplied HEIC screenshots after authorized conversion to /tmp PNGs (prior day's conversion escalation was blocked by usage limit; retry succeeded). They show case/spacing/punctuation variants for altitude, specific conductance, dissolved oxygen percent and pressure, with readings split across columns.
- Export-only normalization now aligns case/whitespace plus conservative explicit aliases: specific conductance/SPC, dissolved oxygen percent, pressure mm/hg/mm Hg/barometric pressure mmHg. User confirmed unqualified Pressure in these water samples also means barometric mmHg; that alias applies only to water, leaving other sample types' unqualified pressure distinct. Different units remain separate.
- Empty duplicate custom template entries collapse before occurrence numbering, so real values land in the primary column. Multiple nonempty readings remain separate (including equal readings), with numbered headings. No source records or saved values changed; missing measurements stay blank. Saved export defaults normalize old custom keys without recreating alias columns.
- App typecheck/build and 29 export tests passed, plus two additional normal/transposed XLSX roundtrip cases. Original screenshots inspected, but no underlying user's workbook/account dataset queried; cannot establish that every blank represents a saved reading. Local only, no deployment/native installation.

## Nov 27 — Online-only worldwide Thunderforest topography integration
- User authorized incorporating Thunderforest without offline downloads or payment. Verified official Map Tiles API and terms: registration/API key required, free tier limited, no bulk downloads without paid plan. No provider account created, payment details entered, subscription purchased or billing settings changed.
- Added shared topographic config using VITE_THUNDERFOREST_API_KEY. Configured clients use Outdoors raster tiles with required linked Thunderforest/OSM attribution, World Topo label and compatible zoom. Main map, trip planner and Place point share configuration; existing USGS stays active when key absent (no unauthorized requests or mislabeled world coverage). Connectivity UI identifies online-only map and reports provider failures/free-limit errors. Offline geology protocol rejects provider URLs; no new download/cache functionality.
- .env.example documents FREE Hobby Project key setup for local/Capacitor builds and Amplify frontend build environment. Client key is public by design. No key found/configured; async question to user pending. Cannot verify provider plan, live coverage or activate world map until user supplies/configures free-plan key. No paid fallback or automatic upgrade path.
- Four focused map tests, app typecheck, production build and whitespace check passed. Live Thunderforest tiles not requested; no web deployment/native installation. Prior export fixes remain uncommitted and preserved.

## Nov 27 — Custom parameters in figures
- Shared DatasetFigures now discovers numeric custom parameters for bar/box plots and either scatter axis, in both project and Generate Figures views. Reuses export label normalization and extracted custom-parameter reader, supporting array/legacy serialized/object formats, preserving duplicate nonempty readings and distinct units. Built-ins cannot be overwritten by a matching custom name; no source data changes.
- Blank, text, boolean and nonfinite values are excluded rather than coerced to zero. Selection clears if a changed project selection no longer has that parameter. Existing offline/cloud sample selection remains intact.
- 16 targeted figure/export tests, app typecheck, production web build and whitespace check passed. No physical-device UI test, deployment or native installation performed. Map research paused per user; previous unrelated edits preserved.

## Nov 27 — Line charts, histograms and correlation heatmaps
- Added three figure styles to shared project/Generate Figures dialog, supporting numeric built-in/custom parameters and existing PNG export/axis sizing. Line charts use sample order (explicitly not time) or numeric X sorted ascending, with gaps for missing Y. Histogram bin slider supports 1–50 bins, inclusive maximum and constant datasets.
- Heatmaps select 2–12 parameters; pairwise Pearson r requires three matching finite readings and nonconstant values, otherwise gray/unavailable. Strike/azimuth excluded as circular directions. Cell titles report paired counts; numbered columns map to parameter names. Scatter counts/statistics now reflect plotted pairs rather than all Y readings.
- Eight focused statistics/custom-parameter/measurement tests, app typecheck, production build and whitespace check passed; final UI copy typechecked. No physical-device UI verification, deployment or native installation performed.

## Nov 27 — Sample parameter reorder control placement
- Moved shared OrderedFields arrows from above fields to the right of the value area, aligned at the bottom with a fixed-height control row. Applies to basic, built-in and custom parameters across sample types; ordering/default persistence unchanged.
- App typecheck and whitespace check passed. Local only; no deployment/native installation or physical-device layout verification.

## Nov 27 — Remove three standard water fields
- Removed Odor, Preservation Method and Flow Rate from the standard water sheet and its Excel field allowlist (exports follow visible sheet parameters). Existing stored readings are not deleted; custom parameters and air-sheet Odor remain unchanged. Historical flow readings remain usable in figures.
- App typecheck, seven export-config tests and whitespace check passed. Local only; no deployment or native installation.

## Nov 30 — Refresh native bundles for right-side reorder arrows
- Repeated request checked: source already contains right-side arrows; native bundles were older (iOS Bn0V_ut9, Android Bm4ojByV). Rebuilt current shared app and ran cap copy ios/android. All three index files now reference index-DYsZHVy4.js, including pending water-field removal.
- Production build and whitespace check passed. Native assets prepared only: no signed archive, device installation, store submission or website deployment performed. Installed phone layout remains unverified.

## Nov 30 — Water source choices
- Kept Groundwater; replaced Surface water as an offered choice with Snow, Ice, Stream, Spring, River, Lake, Pond, Reservoir, Wetland, Ocean / Seawater and Other. Hidden legacy Surface water option preserves existing selections when editing; no stored values migrated.
- App typecheck/build passed; refreshed iOS/Android web assets. No device installation, store submission or website deployment.

## Nov 30 — Additional figure statistics
- Added median, sample standard deviation (n−1), range and IQR to existing figure summaries and PNG headers. Quartiles use linear interpolation matching box plots; missing/nonfinite readings excluded, singleton SD unavailable. Existing circular-angle/heatmap exclusions preserved; scatter/line summaries use plotted Y readings.
- Four statistics tests, app typecheck and production build passed. Refreshed both native web bundles; no device install or website deployment.

## Nov 30 — Image-only map export
- Export capture now excludes all MapLibre controls, including the attribution/footer previously forced open in the exported PNG. Map canvas and DOM markers remain; interactive map attribution is unchanged. No stored map/sample data modified.
- App typecheck/build passed; refreshed iOS/Android web assets. No device installation or website deployment; physical-device image capture unverified.

## Nov 30 — Import spreadsheet samples into a project
- Added Import Data in project header. Reads XLSX/XLS/CSV locally, selects worksheet/header row and optional transpose, previews per-column built-in/custom/ignore mapping and first ten samples. Mixed sample types supported via type column or default; unmatched/type-inapplicable fields become custom parameters, notes retained. Decimal latitude/longitude combine into location with bounds checks; numeric precision retained independently of cell formatting. Native Excel date cells converted to local date/time text.
- Imports create new samples in the selected project via one existing account-scoped durable queue write, retaining existing edits/tombstones. Account switches block saves, storage failures preserve prior queue; no cloud-required request or overwrite. Duplicate import explicitly creates more samples. Sheet/file size guards protect preview. Embedded images/attachments are not imported; dialog states limitation. No generic attachment or multi-worksheet bulk importer added.
- Twelve focused spreadsheet/batch/export tests, app typecheck/build and whitespace check passed. Both native bundles refreshed. No real-account import, physical-device UI test, website deployment or device installation performed.

## Nov 30 — Website verified current
- User requested live update. Working tree was clean and GitHub master already matched local c92ddad9ffbdeecc206c9698d83ad7e88eac13d8 (import data). Existing automatic Amplify deployment 225 was running; monitored it rather than starting duplicate build. BUILD/DEPLOY/VERIFY all SUCCEED.
- Verified HTTP 200 on geofielddata.com and www.geofielddata.com; both changed from index-CXlFnQzS.js to index-BgVJxVwr.js. Live bundle contains Import Data, mapping controls, Sample SD, Ocean / Seawater and Correlation Heatmap. This verifies delivery of current code, not real-account end-to-end imports. No device installation performed. This handoff note is local only.

## Nov 30 — Separate spreadsheet date and time
- Sample exports across all five types now have Collection Date and Collection Time (24-hour HH:mm), and measurement exports have Date and Time. Old combined-column preferences expand in place, retaining enabled/order settings. Both normal/transposed layouts supported; stored timestamps, automatic capture and on-screen editors unchanged.
- Sample importer recognizes separate date/time headers and recombines validated values into existing collectionDate. Supports native Excel date cells/time fractions, midnight, and legacy combined columns; rejects conflicting mappings and partial/invalid timestamps with row errors. Separate inputs use YYYY-MM-DD and HH:mm; no guessed dates/times.
- All 31 focused import/export/default/date tests, app typecheck and build passed. Native bundles refreshed; no phone install. Website publishing follows this entry.

## Dec 1 — Date/time website update verified
- Amplify deployment 226 for ff75e36 completed BUILD/DEPLOY/VERIFY SUCCEED. Both public domains return HTTP 200 and serve index-qCv3St6a.js containing separate Collection Time/importTime mappings, validation and legacy combined-column support. No real-account import/export or physical-phone test performed. Native bundles were refreshed before publishing; phone installation still required.

## Dec 1 — Imported UTM coordinates
- Found UTM import fields never generated fields.location, while SampleUTMEditor/map rely on GPS location. Added WGS84 UTM→GPS conversion with explicit hemisphere, completeness/range checks and GPS/UTM disagreement rejection (>20m). Added common Easting/Northing headers including exported (mE)/(mN) and thousands-separated values.
- Existing samples without location can recover complete unambiguous UTM fields (including recognized custom labels) when opened in the editor; Update persists derived location. Existing GPS and source UTM/custom values are untouched. Missing hemisphere is not inferred from ambiguous latitude-band letters.
- Ten import/date regression tests plus the added recovery test passed; app typecheck/build passed. Native bundles refreshed; no physical-device installation/testing. Website publishing follows.
- Deployment 227 for 83a54d3 completed BUILD/DEPLOY/VERIFY SUCCEED. Both live domains verified HTTP 200 with index-BkAeeTsL.js containing UTM conversion validation and header aliases. Frontend build took several minutes but succeeded. No real-account data was changed during verification.

## Dec 1 — Accept UTM latitude bands such as 17M
- User screenshot exposed overly restrictive numeric/N/S zone validation. Import/recovery now accepts valid C–X latitude bands (excluding I/O), derives hemisphere for unambiguous bands, checks explicit hemisphere conflicts and band latitude bounds. 17M + S works; ambiguous N/S suffixes still require explicit hemisphere, with band S + N correctly treated as Northern latitude band S.
- Five UTM tests, typecheck/build passed; native bundles refreshed. Publishing website next. Band meaning verified against NGA coordinate guidance and DMAP latitude-band map.
- Deployment 229 for 5ac038b succeeded in BUILD/DEPLOY/VERIFY. Both live domains return HTTP 200 and index-C5EgcJFI.js with latitude-band acceptance and validation. Native bundles copied successfully after build completion; no phone installation.

## Dec 1 — Blank spreadsheet date/time
- Import now accepts missing date or time independently; date-only stays YYYY-MM-DD, time-only uses T14:40 in the existing collectionDate field. Shared editor/display/export preserve partials without adding midnight/current dates. Fully blank rows skipped, ID-only samples retained, numeric zero preserved. Nonempty invalid values and incomplete coordinates still validated.
- DO % now maps to custom rather than mg/L; DO mg/L maps to dissolved oxygen. Five date/blank tests plus ten import/queue/UTM tests, typecheck/build passed. Native assets refreshed; no phone installation. Website publishing follows.
- Deployment 230 for 8f4e379 completed BUILD/DEPLOY/VERIFY SUCCEED. Both domains HTTP200 serving index-BZRaptLI.js with blank date/time import fix. Nonfatal Amplify cache-size warning (5GB) did not prevent deployment. No live-account import or physical-device test.

## Dec 1 — Automatic satellite detail fallback
- Kept one Satellite option and existing Esri World Imagery mosaic; no paid provider/accounts or unverified regional services added. Shared source now requests through service level23 instead of19. Custom MapLibre protocol falls back on confirmed missing tiles to properly cropped ancestor imagery; prevents blank service-placeholder tiles at deep zoom. Both main map and shared trip/point-picker styles use it. Camera zoom range unchanged (22 satellite).
- Bounded session-only imagery/missing caches; no persistent storage/download changes. Errors/rate limits/cancellation are not treated as missing coverage. Ancestor magnification does not create additional detail.
- Three focused tests, typecheck/build passed. Live loader checks at rounded public Quito/Guayaquil locations requested level21 and obtained level19 fallback. Real canvas/device rendering not tested. An exact user field coordinate test was rejected by approval review; used public city coordinates instead. Native assets copied, no phone install. Website publishing follows.
- Amplify deployment231 for c5683d1 completed BUILD/DEPLOY/VERIFY SUCCEED. Both live domains verified serving geofield-satellite and blankTile=false fallback code. No physical-device test/install.

## Dec 1 — Remove built-in sample parameters
- Built-in Parameters fields now have remove controls for water/rock/soil/air/other. Restore removed parameters restores them; Set as default stores hiddenParameters per sample type through existing account preferences/sync. Basic identity/location/date inputs remain available. Existing stored values are preserved by the form rather than deleted; no cloud sample rewrite.
- Account preference round-trip test includes removed fields. Nine account sync tests, typecheck/build and whitespace checks passed; native assets copied. No physical-device or live-account sync test. Website publishing follows.
- Deployment233 for 25fade1 succeeded BUILD/DEPLOY/VERIFY; both public domains HTTP200 and serve Restore removed parameters/hiddenParameters. Native build installation remains separate.

## Dec 2 — Stereonet structure multiselect
- Replaced single Feature select with Structure types checkbox dropdown, Select all, persistent-open toggling and empty selection. Custom types included. Model filter accepts arrays (empty means none), null/all and legacy single strings; preserves group visibility and normalization. Filter remains temporary view state, as before; saved measurements untouched.
- Five stereonet dataset/filter tests, typecheck/build passed. Native assets copied; no phone install or physical-device UI test. Website publishing follows.
- Deployment234 for 9994461 completed BUILD/DEPLOY/VERIFY SUCCEED. Both public domains HTTP200 serving index-CahOGjYQ.js with new structure selector. No phone installation performed.

## Dec 2 — Clean stereonet image export labels
- PNG/PDF clone removes technical footer/title/project legend and replaces with Measurements total and Structure types/counts. Labels use actual plotted items after type/group/reference filtering; records counted once for poles+planes. Custom names wrap; export height adapts. Interactive footer and CSV unchanged. No measurement data edits.
- Eight stereonet filter/label tests, typecheck/build and whitespace passed. Native assets copied; no physical-device export test. Website publishing follows.
- Deployment235 for a921c30 completed BUILD/DEPLOY/VERIFY SUCCEED; both domains HTTP200 serving index-CBnnjNzZ.js with new export labels/footer removal. Phone installation remains separate.

## Dec 2 — Opaque stereonet dropdown
- StructureTypeSelect now uses defined bg-card/text-card-foreground colors and z210, matching project multiselect. Default bg-popover token is not defined in app theme, causing transparent menu. Build passed; native assets copied. Publishing website next.
- Deployment236 for 179c00e succeeded BUILD/DEPLOY/VERIFY. Both domains verified serving opaque StructureTypeSelect class. No physical-device installation.

## Dec 3 — Structural workbook module-load failure
- Screenshot recognizes163 measurements but reports Importing a module script failed. Found unconditional dynamic export-photos import, even with zero samples. Export writer now bundled statically with app; measurements-only workbook serialization bypasses photo processing. Avoids requesting removed/uncached export chunk after website deploy/offline. Exact device/network cause not observed; native file saving behavior unchanged.
- Regression exports163 measurements with fetch blocked and reads workbook back. All21 workbook/photo/lineation tests, typecheck/build passed; build no longer emits export-photos chunk. Native assets copied; no real-account export/device test. Publishing website next.
- Deployment237 for 490caf3 succeeded BUILD/DEPLOY/VERIFY. Both domains HTTP200 serving index-D55smjH2.js with datasetWorkbookBytes and no dynamic export-photos import. Existing website sessions need reload; phone build installation separate.

## Dec 3 — Sample layout Edit toggle
- Added top-of-sheet Edit/Done toggle. Basic/type/custom reorder and remove controls hidden initially; shown only in edit mode. Restore removed parameters also gated. Input values and Add Parameter/Set as default remain available; no saved data/default semantics changed. Mode resets for another sample/type.
- Typecheck and production build passed; native assets refreshed, no phone installation. Website publishing follows.
- Deployment239 for 8a116bc completed BUILD/DEPLOY/VERIFY SUCCEED. Both domains HTTP200 serving index-PyQwM-yE.js with Edit/Done layout toggle. No phone installation performed.

## Dec 3 — Scope sample layout editing to Parameters
- Moved Edit/Done beside Add Parameter. Basic Information no longer receives reorder callback; date/time/location inputs still work normally and saved ordering is preserved. Only Parameters show layout controls.
- Production build and diff whitespace check passed; copied native assets, no device installation. Website publishing follows.

## Dec 3 — Compact iOS map export actions
- Native iOS map Export and Open in Google Earth now share half-width row, with wrapping labels and minimum44px button height. Other platforms retain layout; action handlers unchanged.
- Production build and whitespace check passed; iOS assets copied. No simulator/device visual check or installed build.

## Dec 3 — Correct iOS map action widths
- Clarified requested layout: Export and Open in Google Earth fill one full row in two equal-width columns. Replaces previous half-row group. Build passed; iOS assets copied, no device installation.

## Dec 3 — Pair map Projects and Overlays
- Moved overlay selector beside project selector into equal-width columns filling the row. Both triggers match height; selection handlers/options unchanged. Shared web/native layout.
- Production build passed; native assets refreshed. No device visual test or website deployment in this change.

## Dec 3 — Quota reported immediately after iPhone update
- User clarified no input action, error on opening updated iPhone app. Found startup rewrote unchanged committed sample cache and imported settings before large legacy caches migrated. Cache initialization now skips unchanged put; startup migrates samples/tracks before preferences.
- Startup and quota retry reclaim only byte-identical valid array backups for active account. Original records, differing recovery revisions, corrupt-primary backups and other accounts preserved. No device storage inspected; exact phone error source unconfirmed. OS storage limits still apply.
- 24 targeted storage/preferences tests passed; added reopen-under-quota assertion and reran sample-cache tests. Typecheck/build passed; native assets copied. No phone installation or website deployment. Unrelated Xcode project change preserved.

## Dec 4 — Additional quota audit
- Durable array saves now skip byte-identical writes; sample cache skips structurally identical snapshots returned by sync. Avoids needless storage allocation when nothing changed.
- Legacy account migration commits verified current primary first, retaining legacy originals; no backup-first duplication that can exhaust space or strand a stale revision. Corrupt input still blocks migration.
- Cloud backfill completion marker is advisory: marker failure no longer reports a committed sync as failed; absent marker permits safe retry.
- Added quota regressions for no-op saves, migration with backup writes unavailable, unchanged cache sync and advisory marker. Full528-test suite, typecheck, production build and diff check passed. Native assets copied; no device installation or website deployment.
- Remaining capacity limits: pending samples/measurements/projects/preferences/stereonets still use localStorage; native new media uses Filesystem while older media and tracks/sample cache use IndexedDB. PRISM/downloaded geology and terrain caches consume device storage; geology has intentional128MiB cap preserving existing areas. No original field data or offline areas deleted during audit. Exact phone error remains unobserved.

## Dec 4 — App-wide large-account audit
- Reviewed storage, cloud pagination, sync, records/media, map/figure rendering and spreadsheet paths. Findings and prioritized architectural limits in docs/LARGE_DATA_AUDIT.md.
- Fixed unbounded argument spreading in histogram/correlation/box-plot extents/map fitting and preference sync. Revision sets speed track/stereonet matching; ID index speeds note download merging. Preserved conflict/tombstone behavior.
- 530 regression tests passed, including250,000-value calculations and10,000-track exact merge. Typecheck/build/diff checks passed. Native assets copied, no physical-device test, installation, commit or website deployment. Prior quota changes remain uncommitted alongside audit fixes.

## Dec 5 — Move large localStorage collections to transactional record storage
- Added account-scoped per-record IndexedDB store for pending samples, measurements, trash, notes/folders, projects, trips, stereonets, preferences/export defaults. Startup gates consumers until migration/normalization finishes. Original primary/backup strings are archived and verified before matching localStorage keys are removed; interrupted migration retries without reimporting deleted records.
- Legacy custom layers/defaults are archived after preference import commits, reclaiming their localStorage space. Commits update memory only on transaction completion; changed records only, no-op saves avoid puts. Conflicting concurrent edits fail visibly; independent changes merge, including deletion vs addition. Cross-tab notifications refresh caches. Account deletion removes new records and archives.
- Save/sync callers await durable commits. Note typing and measurement edits serialize; trip typing retains immediate draft state, serializes updates and exposes save failure. Clinometer retains held capture on failed save. Preference sync awaits account checks/merge/acknowledgment.
- 543 regression tests passed; TypeScript, production build and whitespace check passed. Built index-ByDFBoLS.js verified in both copied Capacitor asset folders. No physical-device test/install, native archive, commit/push, website deployment or live-account verification. Changes remain uncommitted with preceding quota/audit changes.
- Device disk/memory and cloud service limits remain. Full collection clones and sample/track account snapshots still have scaling costs. Recovery archives retain original bytes on disk. Older app builds cannot read migrated collections; do not roll back without an explicit data recovery/export plan. See docs/LARGE_DATA_AUDIT.md.

## Dec 5 — Interactive 3D stereonet
- Added 3D toggle beside Display data. SVG orthographic lower hemisphere uses the same filtered, north-normalized measurements as 2D: plane great circles, pole/lineation rays and endpoints, Schmidt disk above, cardinal directions and optional grids. Drag or arrow keys rotate/tilt; Reset view restores camera. Temporary camera/view state does not alter saved measurements or trigger autosave.
- PNG/PDF export clones the active SVG, preserving 3D camera, visible data, measurement count/structure labels. 3D image filenames add _3D. CSV retains existing complete metadata semantics. No new dependency or network requirement.
- 53 stereonet tests passed (including four new geometry/orientation tests); typecheck/build/diff checks passed. Synthetic 24-line SVG rendered and visually inspected with Quick Look. No physical-device gesture/file-sharing test. Native assets copied; no installed build, commit/push or website deployment.

## Dec 5 — Rename visible Stereonet terminology to Stereograph
- Updated navigation, page/project headings, controls, accessibility labels, default new names, export fallback names, sync/errors, deletion/recovery descriptions and support text. Navigation now uses /stereographs; /stereonets remains a compatible route for existing links. Stored keys, cloud paths, interchange fields and user-created names are preserved.
- Production build and whitespace checks passed; iOS/Android assets copied. No phone installation or website deployment.

## Dec 6 — Track stops shortly after activation
- Found native iOS didFailWithError forwards non-denial errors without a code while retaining the watcher; JS incorrectly classified these callbacks as fatal code4 and stopped recording. iOS uncoded callbacks now take the recoverable interruption path. Explicit denial remains fatal; Android uncoded service-start failures retain fatal handling, and rejected watcher initialization still stops safely.
- Reviewed other stop paths: failed durable point save, denial/startup failure, user Stop/sign-out; reload/process exit loses active in-memory watcher state but committed points remain interrupted. Native iOS background mode and automatic-pause disabling are present. No device logs/repro supplied; this is a confirmed code defect, not confirmation of the user's particular cause.
- Fixed a prior stereograph-label type narrowing error in the cloud-only trash fallback. 27 track tests, typecheck/build and whitespace check passed; native assets copied. No physical-device recording test, phone installation or website deployment.

## Dec 6 — Unrestricted 3D stereograph rotation
- Removed pitch clamp; yaw/pitch/roll wrap through full turns. One pointer rotates, two-finger twist or Shift-drag rolls; arrow keys rotate and Shift-left/right rolls. Reset preserved. Pointer cancellation/release resets gesture baseline.
- Replaced hemisphere outline that assumed an above-horizontal camera with projected convex hemisphere outline; disk renders behind vectors from underneath. Recentered/rescaled geometry so all cardinal labels remain in frame, including upside-down views. Active SVG export preserves resulting orientation.
- Six geometry tests pass, including pole crossing, full-turn equivalence and frame bounds across pitch/roll. Typecheck/build/diff checks passed. Synthetic rolled underside SVG visually inspected. Native assets copied; no physical-device gesture test, installation or website deployment.
