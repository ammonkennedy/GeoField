# Large-account audit — December 4, 2026

Scope: shared web/Capacitor app, local persistence, API pagination, sync, samples,
measurements, projects/trips, notes/media, tracks, stereonets, maps, figures,
spreadsheet import/export and account defaults. Source review and isolated tests;
not a production-account load test or a physical iPhone memory/storage test.

## Fixes in this audit

- Figure histogram, correlation, box-plot ranges and map fitting no longer spread
  unbounded arrays into function arguments. Such calls can throw RangeError long
  before the account runs out of storage. Iteration retains every record.
- Track and stereonet sync use revision sets instead of searching the whole local
  collection for each downloaded snapshot. Note download merging uses an ID index.
  Conflict copies, active tracks, pending edits and deletion rules remain intact.
- Preference sync appends downloaded settings individually instead of spreading
  an unbounded list into Array.push.
- Prior uncommitted quota fixes remain included: no-op writes skipped, verified
  primary-first legacy migration, and advisory backfill marker failure handling.

## Remaining risks and safe follow-up work

| Area | Finding / impact | Next step |
| --- | --- | --- |
| Pending samples, measurements, projects, trips, notes, defaults, saved stereonets | Migrated to account-scoped per-record IndexedDB transactions on Dec 5. Reads still clone full in-memory collections; large snapshots can pause the UI. | Profile large accounts and introduce paged reads/incremental UI updates. Original legacy bytes are archived in IndexedDB; they still consume disk. |
| Samples and tracks | IndexedDB stores whole account arrays. Track-point writes can rewrite all saved tracks, including long routes. Sample sync can clone/serialize a full cache. | Per-record storage and incremental track-point persistence; test crash recovery and concurrent tabs before rollout. |
| Lists and map | Dashboard renders all matching cards; map creates a DOM marker for each point. Very large visible selections may stall or terminate a mobile WebView despite the fixed bounds calculation. | Windowed lists and map source/layer clustering, preserving selection, popups and export coverage. |
| Figures and stereonets | Calculation argument overflow fixed, but rendering all points/labels/great circles and large correlation matrices still consumes CPU/memory. | Profile representative phone datasets; introduce explicit display aggregation or rendering controls without silently altering calculations or exports. |
| Photos and videos | New native attachments use Filesystem; older media stays readable from IndexedDB. Disk capacity still applies; loading base64/video bytes can cause memory pressure. | Incremental/native file upload/export and measured memory budgets. Never purge unsynced or original attachments automatically. |
| Excel export | Workbook plus all embedded photo bytes are assembled in memory. Large photo-rich exports may exhaust memory. | Streaming or clearly offered split exports, with record/photo completeness checks. No silent photo omissions. |
| Excel import | Existing 20 MB file, 10,000 row, 1,000 column and 500,000 cell guards limit parsing work. Batch save now uses a transactional per-record IndexedDB queue. | Keep parsing guards; profile larger imports before raising limits. |
| Offline maps | Geology has an intentional 128 MiB cap and retains downloaded areas; PRISM and terrain caches also consume storage. Terrain cache has no explicit size budget. | Visible storage management with user-controlled removal and a separate budget for opportunistic terrain caching. Preserve promised offline regions. |
| Cloud sync | Reviewed GraphQL record lists and S3 track/stereonet/preference lists iterate pagination tokens. They still load broad account snapshots; immutable revision listings grow over time. Individual oversized record payloads or service throttling can still fail. | Incremental sync/indexes and bounded retries; retain pending changes until confirmation. No cloud limits were changed. |
| Recently deleted/history | Tombstones and retained revisions consume capacity but prevent resurrection and support recovery. | A separately designed retention policy and explicit purge flow; do not remove these to hide quota failures. |

The remaining risks are architectural capacity constraints, not evidence that any
particular user's records have been lost. No maximum safe account size can be
claimed from these tests: media size, device RAM/free disk, visible selections,
and pending edits matter more than a single record count.

## Validation

- Synthetic 250,000-value histogram/correlation/range/map-bounds test checks all
  records contribute without argument overflow.
- Synthetic 10,000-track already-synced merge checks exact preservation without
  duplicate recovery copies.
- Full regression suite, TypeScript and production build are run for this change;
  see HANDOFF.md for actual results and deployment status.

## December 5 — Record storage migration

Pending samples, measurements, recently deleted records, notes/folders, projects,
trips, stereonets and account preferences now use `geofield_records_v1` IndexedDB.
Each account/collection/record has a separate key. Changed records commit in one
transaction; callers await completion before acknowledging saves or sync. No-op
saves avoid writes. Cross-tab conflicting edits are rejected; unrelated additions
and deletions merge. Tabs receive committed-record notifications.

Startup migrates and verifies legacy arrays, preserving original primary/backup
bytes in a recovery archive before reclaiming localStorage. Legacy custom layers
and settings are also archived after preference import commits. Interrupted
cleanup retries safely; malformed data stops loading rather than replacing data
with empty collections. Account deletion includes the new store and its archives.

This does not increase cloud service limits or remove device disk/RAM limits.
Sample caches and tracks retain their existing IndexedDB implementation. Auth and
small device markers still use localStorage. Do not roll back to an old app build
after migration: older builds cannot read the new record store. Keep the upgraded
build and export data or use an explicitly designed recovery path instead.
