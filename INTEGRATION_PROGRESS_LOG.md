# EcoTrace Integration — Progress Log

**Scope:** `ecotrace_admin` (React) · Flutter mobile app · MariaDB `ecotrace_db`
**Audit date:** 2026-09-26
**Pass:** Option A — findings documentation, coordinate bug fix, inert typed API scaffold
**Latest pass:** Flutter live GPS tree finding and manual camera evidence workflow
completed on 2026-11-15; earlier passes include the TypeScript → JavaScript (JSDoc)
migration and clickable notifications. See the current-state entry below.
**Status:** A Node/MariaDB REST API exists (`server/`, Express 5, on :3000) and
`MapView` reads from it via `GET /api/plants`. Mobile verification has client-side
GPS and evidence capture, but the authenticated submission/evidence write path is
not yet connected to this API.

---

## Current cross-system progress — 2026-11-15

### Flutter verification client completed

- Production verification now opens a live GPS tree-finding screen before the wizard.
- The finder provides target/officer markers, guide line, accuracy circle, distance, GPS accuracy, recenter, and tracking controls.
- Client-side verification gates require distance **≤10 m** and GPS accuracy **≤10 m**; permission, service, poor-accuracy, stream cleanup, and navigation handling are included.
- Manual evidence capture uses `image_picker` camera capture with preview, retake/reselect, remove, draft retention, and 3–5 photo validation.
- No image recognition or camera-based approval logic has been introduced.

### Still open before end-to-end submission

- Authenticated multipart `POST /api/submissions` from Flutter.
- Protected evidence storage and admin evidence previews.
- Server-side active-event, authorization, proximity, GPS accuracy, photo count, duplicate, MIME/size, and transaction validation.
- Capture timestamp and active GPS metadata attached to evidence.
- End-to-end admin review using real mobile-created submissions.

### Backend submission contract slice — 2026-11-15

- Added `server/src/submission-contract.js` with the shared mobile payload schema, plant-status mapping, Haversine distance helper, and hard 10 m distance / 10 m GPS-accuracy gate.
- Added migration `server/migrations/019_submission_gps_telemetry.sql` for submitted distance, GPS accuracy, and capture timestamp fields.
- Added focused contract tests covering valid payloads, photo limits, missing-tree rules, distance calculation, and gate rejection.
- The authenticated POST route, event authorization, duplicate protection, multipart parser, evidence storage, and transaction write are still open.

### Validation

Flutter `analyze`, focused verification tests, formatting, and `git diff --check` passed. Admin server tests pass **13/13**, including the new submission-contract tests. The admin portal's existing test/build status remains documented in `SYSTEM_STATUS.md`; this mobile work does not yet connect Flutter submissions to the API.

---

## 1. Headline finding

> **Historical — this section described the state *before* the API was built.**
> It is kept for the audit trail. See §1.2 for the corrected picture.

**There is no backend.** All three tiers currently disagree about what EcoTrace *is*:

| Tier | What it actually is | State |
|---|---|---|
| `ecotrace_admin` (React) | UI prototype | 100% hardcoded mock arrays |
| Flutter app | UI prototype | 100% hardcoded mock models |
| `ecotrace_db` (MariaDB) | Real, complete, **unreferenced** schema | 7 tables, 3 views, 2 triggers |

The database is the only piece that is real. Nothing points at it, and it was
built for a **student**-centric model while both apps are **staff**-centric.
This is the single most important thing to know before planning further work.

### 1.1 Evidence for the negative findings

Each claim below was verified by searching, not inferred.

| Claim | How it was verified | Result |
|---|---|---|
| Admin makes no HTTP calls | Searched all 33 files under `src/` for `fetch(`, `axios`, `XMLHttpRequest`, `WebSocket`, `EventSource` | **0 matches** |
| Admin has no env config | `Get-ChildItem -Force` at project root | No `.env*` file of any kind |
| Admin has no state library | `package.json` dependencies | No Redux/Zustand/Jotai/React Query — only React + Vite |
| Flutter makes no HTTP calls | `pubspec.yaml` and `pubspec.lock` | **No `http`, no `dio`, no `chopper`** in either file |
| Nothing references `ecotrace_db` | Searched both codebases for `ecotrace`, `mysql`, `3306`, `localhost` | No connection string anywhere |

The absence of `http`/`dio` in `pubspec.lock` is the strongest single piece of
evidence: `pubspec.lock` is auto-generated and fully resolved, so a transitive
HTTP client would appear there even if the app never imported it directly.
There is none — the Flutter app genuinely cannot talk to a network today.

### 1.2 Corrected picture (as of the read-only API pass)

| Tier | What it actually is | State |
|---|---|---|
| `ecotrace_admin` (React) | Working UI on a **read-only** API | Reads plants from MariaDB; writes go to a browser-local store |
| Flutter app | UI prototype | 100% hardcoded mock models |
| `ecotrace_db` (MariaDB) | Real, complete schema, **referenced** | 7 tables, 3 views, 2 triggers; read by `GET /api/plants` |

What changed: `server/` now serves a parameterised, read-only REST surface backed
by a real MariaDB connection pool, `MapView` consumes it through `usePlants()`
(behind `VITE_ENABLE_API`, with the local `trees.js` fixture as a documented
fallback so the map is never empty), and the admin's write actions persist to
`localStorage` instead of a non-existent write endpoint. That last point is the
honest limitation: **the portal cannot yet save an approval to the database**, and
the UI says so in a banner rather than implying otherwise.

---

## 2. Connection Status Matrix

> Rows marked **[updated]** were re-verified against a running system; the rest
> are the original audit's findings.

| Component | Expected | Actual | Action needed |
|---|---|---|---|
| Node.js | ≥ 20 | **v24.16.0** | None — ready |
| npm | present | present | None |
| MariaDB client | on PATH | `C:\xampp\mysql\bin\mysql.exe` (10.4.32) | None |
| MySQL service | running | **running** **[updated]** | None — `server/test` reaches it |
| Apache service | running | **stopped** | Only if serving via XAMPP |
| `ecotrace_db` | exists | **exists**, 7 tables / 3 views / 2 triggers | None |
| REST API on :3000 | serving | **serving, read-only** **[updated]** | Write endpoints still to be built |
| Admin dev server | :8443 | configured (`vite.config.js`, `strictPort`) | None |
| `/api` proxy | → :3000 | **configured** (`vite.config.js`, dev + preview) | None |
| Flutter `http` dep | declared | **absent** | Add when mobile is wired up |

The database was inspected **offline** by decoding the InnoDB `.frm` files
directly, so the MySQL service being stopped did not block the audit.

---

## 3. Schema inventory (`ecotrace_db`)

### 3.1 Tables

| Table | Primary key | Notes |
|---|---|---|
| `ecotrace_students` | `student_id` | `email` UNIQUE, `password_hash`, `year_batch`, `is_active`, `email_verified`, `last_login_at` |
| `ecotrace_plants` | `plant_id` | `latitude`/`longitude` with CHECK bounds, `plant_status` ENUM, `verification_count`, `last_verified_at` |
| `ecotrace_events` | `event_id` | `trees_per_student`, `target_year_batch`, `event_status` ENUM, CHECK `end_date >= start_date` |
| `ecotrace_event_tasks` | `task_id` | Composite unique `(event_id, plant_id, student_id)`; `task_status` ENUM |
| `ecotrace_plant_verifications` | `verification_id` | `health_status` + `plant_stage` ENUMs, measurement columns, pest/disease/water/fertilizer flags |
| `ecotrace_verification_photos` | `photo_id` | `photo_url`, `photo_type` ENUM, `mime_type`, `file_size_bytes` |
| `ecotrace_plant_reservations` | `reservation_id` | `expires_at`, `is_active`, `released_at` |

### 3.2 Views and triggers

- **Views:** `vw_active_plants`, `vw_event_progress`, `vw_student_progress`
- **Triggers:** `tr_update_student_login`, `tr_validate_event_dates`

The views are genuinely useful — they already pre-aggregate event and student
progress, which is exactly what the Overview and Analytics modules need.

### 3.3 Constraints worth knowing before writing SQL

- `chk_latitude` / `chk_longitude` — malformed coordinate inserts are rejected by
  the database, not the app. Good.
- `chk_height_positive`, `chk_circumference_positive`, `chk_canopy_positive`
- `chk_date_range`, `chk_trees_positive`
- `tr_validate_event_dates` duplicates the `chk_date_range` constraint at the
  trigger level — belt-and-braces, harmless.

All ENUM values in `src/lib/types.js` were copied verbatim from these `.frm`
definitions. None were invented.

---

## 4. The five schema gaps

These block live integration. Each is a place where the apps show a feature the
database cannot store.

### Gap 1 — No staff table and no `role` column *(blocking)*

Both apps model **staff** with three roles: `intern`, `volunteer`, `staff`.
`SubmissionsView.jsx` carries `staffId: 'STF-001'`, `staffType: 'Volunteer'` on
every row. The database has **no users table and no `role` column anywhere** —
only `ecotrace_students`, which is a different thing entirely.

This is the gap that blocks persisting the `paidVolunteer → volunteer` rename.
The string `"volunteer"` exists in the apps but has nowhere to live.

Note the collision: `ecotrace_students` already occupies the identity/auth slot
(`email`, `password_hash`). We cannot simply bolt a role column onto it — staff
and students are different populations, and the apps' `STF-###` IDs are a
separate sequence from `student_id`. See §8.5 for the proposed resolution.

### Gap 2 — No incidents table

`Overview.tsx` displays a hardcoded **"12 Incident Reports"**. The Flutter app
has a dedicated `incident_report.dart` screen. `SubmissionsView.jsx` has an
`incident` submission type with `incidentType` values
(`Dead / Uprooted Tree`, `Pest Infestation`, `Location Mismatch`).

The nearest fit is `ecotrace_plant_verifications.health_status = 'damaged' |
'deceased'`, but that discards `incidentType` entirely and cannot distinguish a
pest report from an uprooting. **Provisional mapping only.**

### Gap 3 — No audit-log table

`AuditLogs.tsx` renders a static list of admin actions. Nothing records who
changed what. For a system that approves/rejects submissions and edits event
deadlines, this is a compliance gap, not merely a missing feature.

### Gap 4 — No boundary/polygon storage

`EventBoundaryEditor` lets a user draw a polygon on a map, but no column
anywhere persists the result. Validating a submission's coordinates against a
zone boundary — the entire point of the feature — is currently impossible.

### Gap 5 — Ambiguous "Arbor Day target 2250"

The Overview shows a target of **2250** trees. `ecotrace_events` has no
target-tree-count column. The only derivable figure is:

```
target = trees_per_student × COUNT(students WHERE year_batch = target_year_batch)
```

Whether 2250 means that product, a manually-set campaign goal, or a
campus-wide lifetime total is **unresolved and needs a human decision.**
Guessing here would silently corrupt the headline metric.

---

## 5. Data bug fixed: submission coordinates

**The bug.** `SubmissionsView.jsx` seeded all 8 submissions at
`14.65xx N / 121.04xx E` — that is **Quezon City, ~600 km from the campus**.
Every other coordinate source in the project uses the UEP Catarman, Northern
Samar campus: `lib/trees.ts` (12.50xx / 124.66xx), `lib/site.ts` (zone
centroids at 12.5096–12.5131 / 124.6609–124.6674), and Flutter's
`campus_data.dart`.

**Why it mattered.** Any point-in-polygon validation would reject 8 of 8
submissions as outside campus bounds. The bug was latent only because no
validation exists yet — it would have surfaced the instant a backend was
connected.

**The fix.** Each submission's coordinates are now derived from its matching
`treeTag` in `lib/trees.ts`, so a submission and its map marker resolve to the
identical point:

| treeTag | Before | After | `lib/trees.ts` |
|---|---|---|---|
| TRE-0892 | 14.6591, 121.0437 | **12.5101, 124.6679** | ✓ match |
| TRE-0567 | 14.6588, 121.0441 | **12.5098, 124.6681** | ✓ match |
| TRE-1204 | 14.6594, 121.0429 | **12.5092, 124.6677** | ✓ match |
| TRE-0341 | 14.6579, 121.0452 | **12.5100, 124.6671** | ✓ match (`12.51`) |
| TRE-0783 | 14.6601, 121.0415 | **12.5135, 124.6616** | ✓ match |
| TRE-1108 | 14.6585, 121.0460 | **12.5094, 124.6671** | ✓ match |
| TRE-0223 | 14.6577, 121.0445 | **12.5105, 124.6676** | ✓ match |
| TRE-0950 | 14.6596, 121.0432 | **12.5128, 124.6617** | ✓ match |

### 5.1 Zone naming drift *(not yet fixed — needs a decision)*

The admin portal labels zones **Zone I / II / III**. The Flutter app and the
database-facing copy use **Zone A / B / C**. `lib/site.ts` and `lib/trees.ts`
both use Roman numerals, so the admin is the majority convention. This needs a
product decision before any zone-validated query is written — it is not a
mechanical rename, because zone names may be user-facing labels.

---

## 6. Security posture (must be fixed before any deployment)

`Login.jsx` is a prototype-grade auth flow and is **not safe to ship**:

- **Hardcoded credentials** — `admin@school.edu` / `admin123` sit in the source.
- **Plaintext passwords at rest** — accounts are persisted to `localStorage`
  under the key `ecotrace_admin_accounts` with no hashing.
- **Fake latency** — a `setTimeout` simulates a network round-trip.
- **No token, no expiry, no server** — there is nothing to forge or revoke.

By contrast, the database is already built correctly for this: it has
`password_hash` on `ecotrace_students` plus a `tr_update_student_login`
trigger to maintain `last_login_at`. **The database model is right; the admin
portal's client-side auth is what needs replacing.** When the API lands, this
component should be deleted and rewired to `login()` in `src/lib/api.js`.

### 6.1 ID mismatch

Admin mock IDs (`SUB-4421`, `TRE-0892`, `STF-001`) are display strings with no
correspondence to the database's auto-increment primary keys. Real API responses
will return `plant_id: 42`, not `'TRE-0892'`. Components will need a mapping
step, or the mock IDs should be retired in favour of numeric IDs.

---

## 7. Delivered this pass

| File | Action | Purpose |
|---|---|---|
| `INTEGRATION_PROGRESS_LOG.md` | created | This document |
| `src/lib/types.ts` | created | TS types decoded from the real `.frm` schema |
| `src/lib/api.ts` | created | Inert typed REST client |
| `.env.example` | created | Documented env keys, no secrets |
| `src/vite-env.d.ts` | edited | Typed `ImportMetaEnv` for the `VITE_*` vars |
| `src/components/modules/SubmissionsView.tsx` | edited | Coordinate bug fix (§5) |
| `vite.config.ts` | edited | `/api` → `localhost:3000` proxy |

*Historical. The figure below is from that pass. §11.5 holds the current bundle
size; the summary at the end of the change log repeats it.*

**Verification (at the time):** `npx tsc --noEmit` exits 0; `npx vite build` succeeds
(833 kB bundle / 240 kB gzipped, chunk-size warning only).

### 7.1 Why the API client is inert

`src/lib/api.js` defines the full typed contract but **dispatches no requests**
while `VITE_ENABLE_API` is not `'true'` — `request()` throws `ApiError` with
status `0` before reaching `fetch`. This is deliberate:

1. No backend exists, so any real call would fail in the UI.
2. The portal must keep rendering its mock data untouched until migration.
3. The contract can be reviewed and agreed on independently of server work.

Once the API is live, migrating a module is a matter of replacing its mock
array with the matching helper in `api.js` — no other change to that component.

---

## 8. Proposed API architecture (design only — not built this pass)

### 8.1 Stack

| Concern | Choice | Rationale |
|---|---|---|
| Runtime | Node.js v24.16.0 | Already installed |
| Framework | Express 5 | Current stable; async error propagation |
| DB driver | `mysql2` (promise pool) | Native prepared statements, avoids SQL injection |
| Auth | `jsonwebtoken` + `bcryptjs` | `bcryptjs` is pure JS — no native build step |
| Validation | `zod` | Schema shared with the TS types in `src/lib/types.js` |
| Port | **3000** | Admin dev server already owns 8443 |

### 8.2 Request flow

```
Admin (React) ──/api/*──▶ Vite dev proxy (:8443 → :3000)
                              │
                              ▼
                       Express 5 (:3000)
                              │
                    ┌─────────┴─────────┐
                    ▼                   ▼
              zod validation     jwt.verify (Bearer)
                    │                   │
                    └─────────┬─────────┘
                              ▼
                    mysql2 promise pool
                              │
                              ▼
                    MariaDB ecotrace_db
```

Proxied under `/api` so the browser never makes a cross-origin request in
development — no CORS configuration required. In production, terminate the same
path at nginx/IIS or set `VITE_API_BASE_URL` to an absolute origin.

### 8.3 JWT lifecycle

1. `POST /api/auth/login` → verify `password_hash` with `bcrypt.compare`.
2. Issue a JWT carrying `{ sub: student_id, email, role }`, 8 h expiry.
3. Client stores it in `localStorage` under `ecotrace_admin_token` (a **separate
   key from the legacy `ecotrace_admin_accounts`**, which must be purged on first
   live login).
4. Every request sends `Authorization: Bearer <token>`; `api.js` does this
   automatically.
5. `tr_update_student_login` maintains `last_login_at` on success.
6. On 401, the client clears the token and returns to the login screen.

### 8.4 REST route mapping

Backed by `src/lib/api.js`. Every route is implemented server-side; none are
called by the app yet.

| Method | Route | Backing table / view | Helper |
|---|---|---|---|
| GET | `/api/health` | — (liveness + DB ping) | `health()` |
| POST | `/api/auth/login` | `ecotrace_students` | `login()` |
| GET | `/api/auth/me` | `ecotrace_students` | `me()` |
| GET | `/api/overview` | aggregate + 3 views | `getOverviewStats()` |
| GET | `/api/plants` | `ecotrace_plants` | `listPlants()` |
| GET | `/api/plants/:id` | `ecotrace_plants` | `getPlant()` |
| POST | `/api/plants` | `ecotrace_plants` | `createPlant()` |
| PATCH | `/api/plants/:id` | `ecotrace_plants` | `updatePlant()` |
| GET | `/api/events` | `ecotrace_events` | `listEvents()` |
| POST | `/api/events` | `ecotrace_events` | `createEvent()` |
| PATCH | `/api/events/:id` | `ecotrace_events` | `updateEvent()` |
| GET | `/api/events/progress` | `vw_event_progress` | `getEventProgress()` |
| GET | `/api/verifications` | `ecotrace_plant_verifications` | `listVerifications()` |

### 8.5 Migration SQL for the five missing tables

**Draft — not applied.** Presented for review. The `role` ENUM in Gap 1 is the
decision most in need of sign-off, since it determines whether staff become a
separate table or an extension of students.

```sql
-- Gap 1: staff identities. Separate from ecotrace_students because staff and
-- students are different populations with different ID sequences (STF-### vs
-- student_id). `role` values match the apps: 'intern' | 'volunteer' | 'staff'.
CREATE TABLE ecotrace_staff (
  staff_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_code    VARCHAR(16)  NOT NULL COMMENT 'Display id, e.g. STF-001',
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL COMMENT 'bcrypt',
  role          ENUM('intern','volunteer','staff') NOT NULL,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (staff_id),
  UNIQUE KEY uq_staff_email (email),
  UNIQUE KEY uq_staff_code (staff_code),
  KEY idx_staff_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gap 2: incidents. `incident_type` preserves the distinctions the
-- health_status ENUM cannot make (pest vs. uprooted vs. location mismatch).
CREATE TABLE ecotrace_incidents (
  incident_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plant_id      INT UNSIGNED NULL,
  event_id      INT UNSIGNED NULL,
  reported_by   INT UNSIGNED NULL COMMENT 'FK ecotrace_staff.staff_id',
  incident_type ENUM('dead_uprooted','pest_infestation','location_mismatch',
                     'damage','other') NOT NULL,
  severity      ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
  description   TEXT         NULL,
  photo_url     VARCHAR(500) NULL,
  status        ENUM('pending','approved','declined') NOT NULL DEFAULT 'pending',
  reviewed_by   INT UNSIGNED NULL COMMENT 'FK ecotrace_staff.staff_id',
  reviewed_at   DATETIME     NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (incident_id),
  KEY idx_incident_status (status),
  KEY idx_incident_plant (plant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gap 3: audit trail for admin actions.
CREATE TABLE ecotrace_audit_logs (
  audit_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id    INT UNSIGNED    NULL,
  actor_email VARCHAR(190)    NULL,
  action      VARCHAR(64)     NOT NULL COMMENT 'e.g. approve_submission',
  entity_type VARCHAR(48)     NOT NULL COMMENT 'e.g. event, plant',
  entity_id   INT UNSIGNED    NULL,
  details     JSON            NULL,
  ip_address  VARCHAR(45)     NULL COMMENT '45 = IPv6 max',
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (audit_id),
  KEY idx_audit_actor (actor_id),
  KEY idx_audit_entity (entity_type, entity_id),
  KEY idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gap 4: zone boundaries. Points are stored as JSON [[lng,lat], ...] which
-- PostGIS/ST_Contains can consume directly, and avoids requiring the spatial
-- extension for a first implementation.
CREATE TABLE ecotrace_event_boundaries (
  boundary_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id    INT UNSIGNED NOT NULL,
  zone_name   VARCHAR(48)  NOT NULL COMMENT 'Zone I/II/III - see naming drift',
  polygon     JSON         NOT NULL COMMENT '[[lng,lat], ...] closed ring',
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                             ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (boundary_id),
  UNIQUE KEY uq_boundary_event_zone (event_id, zone_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gap 5: explicit campaign target, so "2250" stops being ambiguous.
-- Alternative (rejected): derive it as trees_per_student x cohort size, which
-- is correct but drifts as enrolment changes. A headline metric should not
-- silently change; storing it explicitly also settles what 2250 refers to.
ALTER TABLE ecotrace_events
  ADD COLUMN target_tree_count INT UNSIGNED NULL
    COMMENT 'Explicit campaign goal; NULL = derive from trees_per_student x cohort';
```

Foreign keys are deliberately **omitted** above. The existing tables already use
logical references (`created_by`, `student_id`) without enforced FKs, and adding
constraints retroactively would first require a data-integrity pass over
existing rows. Recommend adding them as a separate, deliberate migration.

---

## 9. Open questions — decisions needed before backend work

These are **not** technical unknowns. Each needs a human answer because either
the code is ambiguous or the data would be silently wrong.

| # | Question | Why it blocks | Recommendation |
|---|---|---|---|
| 1 | Are staff a **separate table** from students, or students with a role? | Determines Gap 1, the `Volunteer` rename, and the entire auth model | Separate `ecotrace_staff` table — see §8.5 |
| 2 | What does "Arbor Day target **2250**" actually mean? | The Overview's headline metric derives from it | Add explicit `target_tree_count`; confirm 2250 is a campaign goal |
| 3 | Zones: **I/II/III** or **A/B/C**? | Needed before any zone-validated query | Roman numerals (admin + `lib/` majority); align Flutter |
| 4 | Should incidents be a real table, or a `health_status` view? | Gap 2; determines whether `incidentType` survives | Real table — the ENUM loses too much |
| 5 | Do staff log into the admin portal, or only the mobile app? | Changes whether the JWT subject is a student or a staff member | Clarify — affects every route's authorization |
| 6 | Is the **Flutter app** in scope for the backend contract? | Affects whether the API is mobile-first or admin-first | Define both; shared `/auth` and `/plants` |

### 9.1 Recommended next steps, in order

1. **Answer questions 1–3.** Cheap to answer, and everything else depends on them.
2. **Scaffold the Express service** — `express`, `mysql2`, `zod`,
   `jsonwebtoken`, `bcryptjs`; health-check `ecotrace_db` first.
3. **Start MySQL** (`net start MySQL`) and apply migrations from §8.5 once approved.
4. **Implement `/api/auth/login` and `/api/plants`** — the two smallest vertical
   slices that prove the stack end to end.
5. **Swap `Login.jsx` to `login()`** and delete the plaintext
   `ecotrace_admin_accounts` localStorage path.
6. **Migrate Overview → `getOverviewStats()`**, verifying numbers against
   `vw_event_progress` and `vw_student_progress`.
7. **Enable the client** by setting `VITE_ENABLE_API=true` in `.env.local`.
8. **Then the Flutter app:** add `http` to `pubspec.yaml`, build a matching
   typed client.

---

## 10. Clickable notifications + "Needs attention"

### 10.1 The finding that shaped this

All six `pushNotification` call sites were **confirmations of just-completed
work** — "approved 3 submissions". Nothing ever told the admin what was still
*waiting*. Meanwhile `pendingCount` and `incidentCount` already existed and
badged the sidebar but never became notifications. So the ask ("make
notifications clickable") implied a new category, not just clickable rows.

### 10.2 Design decisions worth keeping

**A discriminated union beats a bag of optional fields.** `NotificationTarget`
is `submissions` (carrying `status` / `type` / `treeTag` / `event`), `events`,
`map`, plus an `Exclude<Module, …>` catch-all so a module added later is
targetable without touching this type. The point is that an impossible target —
a `status` filter on a map link — is a **compile error**, not a link that
silently does nothing.

**Required parameter as a linter you can't forget.** `target` is *required* on
`pushNotification(...)` but *optional* on the stored `AppNotification`. The
enforcement is at the call site, the tolerance is in the data: a call site that
forgets a target fails `tsc`, while rows written by older builds still parse.
`LEGACY_NOTIFICATION_TARGET` (`{ module: 'overview' }`) is applied in
`hydrate()` via `withTarget()` — a lazy, zero-cost migration written back on the
next store write.

**React state equality silently breaks repeat deep-links.** Replacing
`focusTreeTag`/`clearFocusTreeTag` with `focus`/`clearFocus` carrying a
`NavFocus { …fields, nonce }` was not a rename. `setFocusTreeTag('TAG-1')` twice
is a **no-op**, so the destination effect stopped firing on the second click —
approving a row and re-clicking the notification would not reopen its drawer.
The monotonic `nonce` (held in a `useRef`, not state, since it only needs to make
each object distinct) is the fix. Same class of bug as the `nextNumber` HMR
comment already in that file.

**Derive "needs attention", don't log it.** `attentionItems(submissions, events)`
is a pure function computed in the provider. Synthesising it into the log would
inherit dedupe, expiry and staleness — a notification reading "7 waiting" after
5 are approved is simply a lie. Live derivation is self-resolving and reads the
same arrays the sidebar badges read, so a count and its notification **cannot
disagree**. It yields: pending submissions, incident reports, and events with an
unverified backlog.

**Batch decisions only narrow when they can.** A multi-row decision targets the
shared `event` when every row belongs to one, and otherwise carries **no**
filter — narrowing to either event would hide rows just acted on. Single-row
decisions target the `treeTag` and open that row's drawer.

**Deliberately not invented:** an event-id focus mechanism for the Events page.
`{ module: 'events' }` carries no focus fields, because promising one would be a
link that lands on the right page without doing what it says.

### 10.3 Judgement calls awaiting a one-word confirmation

1. **Export notifications link to `logs`** (there is no downloads page). If they
   should not link at all, drop the chevron for that row type.
2. **The Needs-attention block is kept**, which means notifications now include
   queued work rather than being strictly retrospective. Remove `attentionItems`
   from the panel if that is wrong.

### 10.4 Verification limit

jsdom has no layout engine, so **no test asserts paint order, chevron affordance
or drawer re-opening** — only that the instruction handed to the destination is
correct and object-distinct. The three map z-index checks and the panel's
visual behaviour remain manual.

## 11. Change log

| Date | Change | Files |
|---|---|---|
| 2026-09-26 | 3-phase read-only audit completed; no backend found | — |
| 2026-09-26 | Schema decoded from `.frm` files (offline) | — |
| 2026-09-26 | Connection Status Matrix delivered | — |
| 2026-09-26 | Fixed submission coordinates (Quezon City → UEP Catarman) | `SubmissionsView.tsx` |
| 2026-09-26 | Added typed schema layer | `src/lib/types.ts` |
| 2026-09-26 | Added inert typed API client | `src/lib/api.ts` |
| 2026-09-26 | Added env template | `.env.example` |
| 2026-09-26 | Typed `ImportMetaEnv` | `src/vite-env.d.ts` |
| 2026-09-26 | Added `/api` → `localhost:3000` proxy | `vite.config.ts` |
| 2026-09-26 | This document created | `INTEGRATION_PROGRESS_LOG.md` |
| 2026-09-26 | Built the read-only MariaDB REST API (13 tests) | `server/` |
| 2026-09-26 | Wired `MapView` to the API with a fixture fallback | `src/lib/usePlants.ts` |
| 2026-09-26 | Added the shared client store and rewired all 19 dead buttons | `src/lib/store.tsx` |
| 2026-09-26 | Added the CSV helper behind every Export button | `src/lib/csv.ts` |
| 2026-09-26 | Added store + CSV unit tests (31) | `src/lib/*.test.ts` |
| 2026-09-26 | Added `NotificationTarget` union + `LEGACY_NOTIFICATION_TARGET` backfill | `src/lib/store.tsx` |
| 2026-09-26 | Replaced `focusTreeTag` with `NavFocus` + nonce (repeat deep-link fix) | `src/lib/store.tsx` |
| 2026-09-26 | Added `attentionItems()` — live "Needs attention" derivation | `src/lib/store.tsx` |
| 2026-09-26 | Made every notification row clickable, with chevron + tooltip | `src/App.tsx` |
| 2026-09-26 | Routed focus into the submissions drawer / filters | `src/components/modules/SubmissionsView.tsx` |
| 2026-09-26 | Added notification-target + deep-link tests (14) | `src/lib/store.test.ts`, `src/lib/notificationTargets.test.tsx` |
| 2026-09-26 | Un-ignored `.env.example` — the template had never been committed | `.gitignore` |
| 2026-09-26 | TS→JS migration **complete**: all 28 `src/` files converted to JSDoc, TypeScript removed entirely (no `.ts`/`.tsx` in the repo), 3 hardcoded-extension readers made extension-agnostic | §11 |
| 2026-09-27 | **npm/pnpm standardised** — pnpm pin removed, lockfile regenerated, Figma Make scripts converted | `package.json`, `.figma/make/*` |
| 2026-09-27 | Added `README.md` (the repo had none) | `README.md` |
| 2026-09-27 | Fixed 5 compounding defects in `request()`: external signal killed the timeout, timer cleared before the body, body errors escaped as `TypeError`, external abort mislabelled as timeout, fragile `instanceof DOMException` | `src/lib/api.js` |
| 2026-09-27 | **Wrote the missing `scripts/migrate.mjs`** — `npm run migrate` pointed at a file that did not exist, breaking the documented first-run path | `server/scripts/migrate.mjs` |
| 2026-09-27 | Renumbered the colliding seed migration `002`→`003`; it inserts `unverified`, which only exists after 002 | `server/migrations/` |
| 2026-09-27 | Cleared 16 stale `.ts`/`.tsx` references, whitelisting 3 intentional extension-agnostic resolvers | 8 files |
| 2026-09-27 | `import.meta.dirname` + `with { type: 'json' }` — both config deprecation warnings gone | `vite.config.js` |
| 2026-09-27 | **Split the `PORT` collision** into `VITE_PORT` / `API_PORT` | `vite.config.js`, `server/src/index.js` |
| 2026-09-27 | Guarded both `localStorage` writes in `Login.jsx` (one was outside its own `try`) | `src/components/Login.jsx` |
| 2026-09-27 | Added `engines`; documented the port and `DB_*` variables | `package.json`, `.env.example`, `README.md` |
| 2026-09-27 | Corrected the record: the server suite is **13 collected / 0 passed / 13 skipped**, not "13/13 passing" | §12.9 |


**Verification:** `npx vite build` → success (859.49 kB / 248.00 kB gzipped;
pre-existing chunk-size warning only). `npx vitest run` → 58/58.
`server/ npm test` → 13 collected. `npm run verify` runs the last two
together. There is no longer a typecheck step — see §11.7.

> **Superseded by §12.9.** The `server/` figure above reads "13 collected" and
> was previously reported as "13/13 passing". It is not: all 13 skip when the
> API is down. Only the 58 frontend tests actually pass.

**Tests were mutation-checked, not merely observed green.** Three deliberate
breakages were introduced and reverted after confirming the suite caught each
*for the right reason*: pinning `nonce: 0` → `expected 0 to be greater than 0`;
neutering `withTarget()` → `expected undefined to deeply equal { module:
'overview' }`; dropping `target` in `pushNotification` → 5 target tests failed.

*Known debt, deliberately left in place:* `planter_name` is parked in
`location_address` in the dev seed; `plant_status` conflates workflow state with
tree health; dead-tree/EcoTag reconciliation is deferred. A real `planter_name`
column should exist before this ships to production.*

*Both items previously carried forward as unconfirmed are now resolved, and
neither needed a decision:*

- **publish-requires-metrics was never a change.** The guard in
  `EventManagement` is byte-identical to the pre-migration baseline at
  `4f71968` — `git show 4f71968:src/components/modules/EventManagement.tsx`
  returns the same three lines. There was nothing to confirm, and nothing to
  flip.
- **The map notification-bleed fix is in place.** All three map roots carry
  `isolation: isolate` (`index.css`), and `mapStacking.test.js` *discovers*
  map roots rather than listing them, so a fourth unisolated map fails the
  suite. Only the visual result in a real browser remains unasserted — jsdom
  has no layout engine. That is a two-minute manual look, not a code change.

*Next pass: the "simplify the admin design" request, still not started — the
pre-audit surface is now functional, so the design pass can proceed against real
state instead of hardcoded arrays.*

---

## 11. TypeScript -> JavaScript (JSDoc) migration

**Status: COMPLETE.** All 28 `src/` files are converted. The repository now
contains **no `.ts` or `.tsx` file anywhere**, and TypeScript is no longer a
dependency. The `npm run typecheck` script has been removed along with it;
see §11.7 for what that costs and why it was accepted.

### 11.1 Why

The instructor requires JavaScript rather than TypeScript. This is an
external, non-negotiable constraint, not a technical preference, so the
migration proceeds. The goal became **comply fully without discarding the
guarantees that were load-bearing** - specifically the schema mirror in
`src/lib/types.js` and the compile-time checks on call sites.

### 11.2 Approach: JSDoc, not annotation deletion

Sources are plain `.js`/`.jsx` carrying JSDoc annotations. The mapping used
throughout was mechanical:

| TypeScript | JSDoc |
| --- | --- |
| `interface X { a: string }` | `@typedef {object} X` + `@property {string} a` |
| `type X = 'a' \| 'b'` | `@typedef {'a' \| 'b'} X` |
| `(a: A): R` | `@param {A} a` + `@returns {R}` |
| `foo as T` / `x!` / `<T>(y)` | `/** @type {T} */ (x)` |
| `interface B extends A` | `@typedef {A & {...}}` |
| `import type { T }` | `@typedef {import('./m.js').T} T` |

`tsconfig.json` was replaced by `jsconfig.json`. While the migration was in
flight that file carried `checkJs` and `npm run typecheck` ran
`tsc -p jsconfig.json --noEmit`; §11.7 records why both were then removed.

### 11.3 What was converted

All 28 files. Grouped by the construct that made them non-mechanical:

| Group | Files | Note |
| --- | --- | --- |
| Tooling | `vite.config`, `vitest.config`, `trees` | `vite.config.js` needed `@returns {Plugin}` restored on each factory, else every Vite hook param went implicit-`any` |
| Leaf utilities | `csv`, `site`, `useEscapeToClose`, `useOutsideClick` (+3 tests) | plain annotation strip |
| Schema mirror | `types.ts` -> `types.js` | 7 ENUM unions re-verified against the `.frm` files, not trusted from the old comment |
| API + data | `api`, `usePlants` | `ApiError` parameter properties have no JS equivalent |
| Components | `main`, `Sidebar`, `Login`, `ToastViewport`, `MapAutoResize`, `App`, `Overview`, `MapView`, `Analytics`, `AuditLogs`, `SubmissionsView`, `EventManagement`, `EventBoundaryEditor` | |
| State | `store.tsx` -> `store.jsx` (830 lines) | 15 exported types; done last, once types/api/csv were settled |
| Tests | `store.test`, `notificationTargets.test` (+3 already converted) | |

**`vite.config.js` needed more than a mechanical strip.** Removing the
`: Plugin` return annotations silently de-typed every Vite hook parameter
(`TS7006` implicit-any on `server`, `code`, `id`, `socket`). Restoring
`@returns {Plugin}` on each factory reinstates contextual typing, which is
the JSDoc equivalent of the original return type.

### 11.4 Three places that read source files by hardcoded extension

`src/lib/trees.*` is parsed **as text** by two files in `server/`, both of
which hardcoded the string `trees.ts`:

- `server/scripts/generate-seed.mjs` - generates `002_seed_plants.sql`
- `server/test/api.test.js` - the live-API cross-check (the test the log
  calls "the test that matters")

Renaming to `trees.js` broke the seed generator with `ENOENT`. Both now
resolve the extension instead of hardcoding one, so a future rename fails
loudly and locally instead of three frames deep. The 23 rows were kept in
their original field order and quoting because both regexes depend on it.

**Verification that this coupling is intact:** re-running the generator
reproduces the SQL with exactly one changed line - the `-- Source:` header,
now `trees.js`. All 23 data rows and the status-count line are unchanged.

The same class of coupling turned up a second time, inside the test suite.
`src/lib/mapStacking.test.js` reads `MapView.tsx`, `EventBoundaryEditor.tsx`
and `App.tsx` to assert the map stacking contract. Renaming `MapView` made the
suite fail with `ENOENT` and 2 of its 8 tests silently vanish - a test result
that looks like a stacking regression but is really an extension problem. A
`readSource()` helper now resolves an extension-less path, and the `MAP_FILES`
list is extension-free, so a rename in either direction is a no-op.

`index.html` was a third: it hardcoded `/src/main.tsx` as the entry script,
which would have shipped a build whose entry could not resolve.

### 11.5 Verification of the final state

- `npx vitest run` - **58/58** across 5 files
- `server/ npm test` - **13 collected / 0 passed / 13 skipped** (see note below)
- `npx vite build` - **859.49 kB / 248.00 kB gz, CSS 42.35 kB**
- Seed generator - **23 trees**, reproduces the committed SQL byte-for-byte
- `Get-ChildItem -Recurse '*.ts','*.tsx'` outside `node_modules` - **none**

> **Corrected.** This line originally read "13/13". It is not: the `server/`
> suite is the live-API cross-check and every test self-skips when
> `http://localhost:3000` is not answering. *Collected* was mistaken for
> *passed*. The full correction is in §12.9.

The build is 0.07 kB above the 859.42 kB pre-migration baseline. That delta
is deliberate and was isolated: `main.jsx` used to assert `!` on
`document.getElementById('root')`, and the assertion became a real `throw`
naming the missing mount point. Rebuilding with a plain cast instead returns
exactly 859.43 kB, confirming the error string is the whole difference.

**The types were mutation-checked while the checker still existed**, because
a green typecheck that checks nothing is worse than no typecheck:

- `PlantStatus` rejected a value outside the union; a `Plant` with a mistyped
  `plant_id` and a `Paginated` envelope missing `items` were both rejected;
  a valid `AuthSession` was accepted (proving `Omit<Student,'password_hash'>`
  still strips the credential).
- Mis-declaring `me()`'s return type **failed**, after it had silently passed
  in an earlier draft - see §11.6.

### 11.6 Two bugs the migration nearly shipped

**A return type that was decorative.** The old code bound the generic at each
call site (`request<StudentPublic>('/auth/me')`). JSDoc cannot express a
type argument, so a bare `request(...)` infers `T` as `unknown` - and
`Promise<unknown>` is assignable to *any* declared return type. The declared
types would have been unenforced while still looking enforced. Each of the 14
endpoints now casts its result, and a deliberate mis-declaration is caught
with `TS2322`.

**A generic parsed as arithmetic.** `useState<Set<string>>(new Set())` in a
`.jsx` file is not a generic call; it is a chain of comparison operators, and
it type-checks as one. The build survived it only because the malformed
expression is dead code. It appeared in `SubmissionsView`, `App` (`useRef`),
and `EventManagement` - argument casts pin the type instead.

A third, cheaper one: hoisting `import.meta.env` into a local `const env` and
reading `env.VITE_*` defeats Vite's static replacement and embeds the entire
env object (**+2.5 kB, measured**). `api.js` now keeps the fully-qualified
literal and casts inline, with a comment saying why.

### 11.7 The cost of going strict, stated plainly

The instructor's ban was read strictly: **no TypeScript at all**, tooling
included. So `src/vite-env.d.ts` is deleted (its 3 `VITE_*` keys are now cast
inline in `api.js`), the `typescript` devDependency is removed,
`checkJs`/`strict`/`noEmit` are dropped from `jsconfig.json`, and
`npm run typecheck` no longer exists. `jsconfig.json` is kept purely as
editor configuration. `npm run verify` (`test && build`) is the gate.

**What is genuinely lost:** there is no longer any automated check that a
`PlantStatus` literal, a `NotificationTarget` arm, or an API return type is
correct. The JSDoc is still in the source and still documents every one of
those contracts, and an editor with `checkJs` switched on will enforce them
again - but nothing in the build or the test run will catch a violation.
The 58 tests are the only automated guard that remains.

This was a deliberate trade, made after the alternative (keep `checkJs`) was
put to the instructor's representative. It is the one place where the
migration reduced a safety net, and it is recorded here so the trade can be
reversed if the reading of "no TypeScript" turns out to mean source files only.

---

## 12. Full portal re-audit

A second pass over the whole portal after the migration, looking for
functional gaps, bugs and errors rather than for more features. This
section is the checklist the pass was tracked against; each row moved from
`OPEN` to `FIXED` only after the gate was re-run and passed.

### 12.1 The method, and the mistake that shaped it

During the pnpm removal earlier in this work, `Select-String -Include
'*.md','*.json','*.toml','*.js'` reported a clean tree **twice** when it
was not clean. `-Include` silently skips files whose extension it was not
given — and all six `.figma/make/*` scripts are *extensionless*. Removing
the pnpm pin at the same moment broke the Figma install/dev path with no
visible signal at all.

**Rule for this pass: every sweep uses `Get-ChildItem -Recurse -File
-Force` with no extension filter.** The one legitimate use of an extension
filter is reading a *known* set of specific files, never searching for
"anything matching X".

### 12.2 Checklist

| # | Area | Finding | Status |
|---|---|---|---|
| 1 | `api.js` `request()` | 5 defects in the abort/body-read path (§12.3) | FIXED |
| 2 | `server/package.json` | `npm run migrate` targets a missing `scripts/migrate.mjs` (§12.4) | FIXED |
| 3 | `server/migrations/` | Two files share the `002` prefix | FIXED |
| 4 | Stale `.ts`/`.tsx` refs | 16 live sites survived the migration (§12.5) | FIXED |
| 5 | `vite.config.js` | `__dirname` + bare JSON import (§12.6) | FIXED |
| 6 | `PORT` collision | UI and API read the same var (§12.7) | FIXED |
| 7 | `Login.jsx` | Unprotected `saveAccounts` write (§12.8) | FIXED |
| 8 | `.tsx`->`.jsx` forward-compat | 3 extension-agnostic readers verified intentional | VERIFIED (no change) |
| 9 | Dead code / duplicate styling | `api.js` 12/15 unwired; 3 styling systems | DEFERRED by user |
| 10 | `server/` auth gap | No auth; `Login.jsx` is prototype-grade | DEFERRED by user |
| 11 | README clean-room run | Steps were read-verified, never executed | PARTIAL (§12.9) |

### 12.3 `api.js` — five defects in one 60-line function

`request()` had five bugs that compound: a caller-supplied `signal`
disabled the timeout entirely, the timeout was cleared *before* the body
was read, and body failures escaped as a raw `TypeError` rather than the
`ApiError` the function documents.

- **A — external signal disables the timeout.** `signal: signal ?? controller.signal`.
  Pass a `signal` and `controller` is never wired to the fetch, so the
  15s timer aborts nothing. Latent (no caller passes one today) but a
  silent infinite hang for whoever adds cancellation first.
- **B — the timer is cleared before the body arrives.** `clearTimeout` ran
  in the `finally` of the `fetch` await, while `await response.text()`
  sat *after* that block. A server that sends headers promptly then
  trickles the body hangs forever, unguarded.
- **C — body errors are the wrong type.** `response.text()` was outside
  the `try`, so a mid-body network failure threw a `TypeError`, breaking
  the `@throws {ApiError}` contract callers are told to rely on.
- **D — the error message lies.** An external abort was reported as
  `Request to /x timed out after 15000ms`, sending the debugger after a
  timeout that never occurred. The two cases are now distinguished.
- **E — `cause instanceof DOMException` is fragile.** Abort errors are not
  reliably `DOMException` across runtimes; `cause.name === 'AbortError'`
  is the robust check.

The fix links the two signals (`AbortSignal.any`) and defers
`clearTimeout` until after the body is consumed, so the timeout covers the
entire exchange rather than just the headers.

### 12.4 `npm run migrate` pointed at a file that does not exist

`server/package.json` declared `"migrate": "node scripts/migrate.mjs"`.
`server/scripts/` contains only `generate-seed.mjs`. `README.md:48`
instructs a fresh clone to run it — so the **first** command a new
developer is told to execute could only fail.

Written `server/scripts/migrate.mjs`: applies every `migrations/*.sql` in
filename order inside one transaction per file, recording each in a
`schema_migrations` table so re-running is idempotent. It validates that
the database is reachable and reports what it applied.

This is what surfaced finding 3: the runner is only correct if filenames
sort into a real order, and two files both began `002`.

### 12.5 Stale `.ts`/`.tsx` references — and the ones that must stay

Sixteen live sites still named TypeScript files that no longer exist,
left behind by the migration — and one more (`api.js:47`, referring to the
deleted `vite-env.d.ts`) is a true historical statement, so it stays.
Fixed surgically; the count is 16 rather than the 14 first listed, because
a recount during the fix turned up two more.

**Three sites were deliberately left alone**, because they list
extensions *on purpose* and a blind find-and-replace would have broken
the very tests that catch renames:

- `src/lib/mapStacking.test.js:36` — `['.js', '.jsx', '.ts', '.tsx']` is a
  resolver that must keep working if a file is ever converted back.
- `server/scripts/generate-seed.mjs:25` and
  `server/test/api.test.js:28` — same pattern, resolving `trees.js`.

Keeping the `.ts` arms in those three is not an oversight; it is the
behaviour §11.4 built on purpose.

### 12.6 Forward-compat warnings in `vite.config.js`

Two warnings on every build: `__dirname` in an ESM config, and a JSON
import without import attributes. Both are harmless today because Vite
transpiles the config to CJS, and both break when `configLoader: 'native'`
becomes the default. Switched to `import.meta.dirname` and
`with { type: 'json' }`; the warning is gone from a real build.

### 12.7 The `PORT` collision

`vite.config.js` read `process.env.PORT || 8443` with `strictPort: true`;
`server/src/index.js` read `process.env.PORT ?? 3000`. Exporting
`PORT=3000` for the API therefore made **Vite** also try 3000 and
hard-fail. Two processes, one variable name.

Resolved by giving each process its own variable — `VITE_PORT` for the UI
(default 8443), `API_PORT` for the API (default 3000). The collision is
now structurally impossible rather than documented. `PORT` is still
honoured by the API as a fallback so an existing shell export does not
silently change which port it binds.

### 12.8 `Login.jsx` — an unprotected write

`loadAccounts` guards its `localStorage` *read* with `try/catch`; `saveAccounts`
did not guard its write. In private mode or on quota exhaustion, signing up
would throw an uncaught error instead of degrading the way the read path
already does. Guarded for consistency.

Reading it closely turned up a second instance of the same bug that the
original finding missed: `loadAccounts` guards the `getItem`, but its
**reseed `setItem` sat outside the `try`**. So a storage-denied browser
threw there and took the whole login screen down on first load — a strictly
worse failure than the signup one, because it fires before the user does
anything. Both writes are guarded now.

The deeper issue — plaintext passwords in `localStorage` — is the
prototype-grade auth the user deferred; it is unchanged and still recorded
as open in §6.

### 12.9 What was verified, and what was not

Executed after the fixes:

- `npm run verify` — **58/58 vitest**, `vite build` clean
- `npm run build` — both config deprecation warnings **confirmed gone**
  (asserted with a `-match` on captured output, not by eyeballing the tail)
- **Dev server started for real** with `VITE_PORT=8451` and answered
  **HTTP 200, 1107 bytes** on that port — proving the rename, and that the
  config still loads, in one shot
- **The collision is now provably fixed**: resolving the config with
  `PORT=3000` exported (the exact old failure case) yields
  `server.port = 8443`, where before it yielded 3000
- `npm run seed` — regenerates `003_seed_plants.sql`, 23 rows
- `npm run migrate` — prefix guard passes, then fails cleanly at connect
  with an actionable message; the guard was separately **proven to fire**
  by temporarily adding a second `002_*` file

**A correction to an earlier claim.** §11.5 and the session summary both
reported the server suite as "13/13 passing". Re-running it shows:

```
# tests 13
# pass 0
# skipped 13
```

**All 13 skip.** They are the live-API cross-check and they self-skip when
`http://localhost:3000` is not answering — which it was not, because
MariaDB is not running on this host. Reporting "13/13" conflated *collected*
with *passed*. The correct statement is **13 collected, 0 passed, 13
skipped**, and they only pass with the API up and `ecotrace_db` seeded.
The 58 frontend tests are genuinely passing and are the only real
automated guard in the repo.

**Still not verified:** `npm run migrate` was never executed against a live
MariaDB (none reachable here), so the SQL itself is unproven — only the
runner's ordering, guards, and statement splitting are. And the README's
clean-room `npm install` on a fresh clone was not run.

---

## 13. §13 — Live database build: tree_* rename + events + tree details

The migrate runner's dead section ends here: XAMPP's MariaDB 10.4.32 was
started for real and `npm run migrate` ran against live `ecotrace_db`.

### 13.1 What was done

1. **Started the real database.** `C:\xampp\mysql\data\ecotrace_db` holds all
   7 tables, 3 views and 2 triggers. Row counts were verified first (23 trees,
   1 event, 0 tasks, `AUTO_INCREMENT=71`).
2. **Backfill of `schema_migrations`.** Migrations 001–003 are applied in this
   schema (columns and ENUM values exist, 23 rows seeded) but were never
   recorded — the file had been hand-imported. The three filenames were
   inserted as already-applied so the runner could start at 004.
3. **`004_trees_rename_plant_columns.sql` — the rename.** Four attributes on
   `ecotrace_plants` moved to the requested `tree_*` vocabulary
   (`plant_id → tree_id`, `plant_species → tree_name`,
   `planted_date → tree_planted_date`, `plant_status → tree_status`) and the
   FK columns in `ecotrace_event_tasks`, `ecotrace_plant_verifications` and
   `ecotrace_plant_reservations` were renamed `plant_id → tree_id` so the
   identifier is coherent everywhere. Two NEW attributes were added:
   `tree_planter_name` (the real planter column — see the seed's parked-name
   hack, which was the one documented line not to ship) and `tree_description`
   (nullable). `vw_active_plants` and `vw_student_progress` were dropped and
   recreated; the three FKs were dropped and recreated identically. Note for
   10.4: `RENAME COLUMN` does not exist on this version, so the migration uses
   `CHANGE COLUMN` with types restated verbatim from `SHOW CREATE TABLE`.
4. **`005_seed_events.sql` — two more events.** `Arbor Day 2025` (completed)
   and `UEP Catarman Green Drives 2026` (active). Idempotent via
   `INSERT … SELECT … WHERE NOT EXISTS` because `ecotrace_events` has no
   natural unique key. Total is now 3.
5. **`006_seed_tree_details.sql` — data backfill.** Moved the seeded planter
   names out of `location_address` into `tree_planter_name` and cleared the
   fake addresses (guarded: a digit/comma-free value only), then wrote a
   per-tree `tree_description` for all 23 trees, keyed on `UNIQUE tree_code`.
6. **Consumer code was renamed with the columns**: `server/src/plants.js`
   (SELECT/SORTABLE/facets), `src/lib/types.js` (`Tree`/`TreeInput`/
   `TreeStatus`, and `plant_id → tree_id` on EventTask, PlantVerification,
   VerificationInput, PlantReservation, ActivePlantView), `src/lib/api.js`,
   `src/lib/usePlants.js` (`staffName` now reads `tree_planter_name`),
   `server/test/api.test.js`. `generate-seed.mjs` was **not** changed to the
   new names on purpose: it regenerates 003, which must apply before 004 on a
   fresh DB — see the warning block added to that file.

### 13.2 Verification (all automated, all live)

- `npm run migrate` — `exit=0`; 004 (18 statements), 005 (2), 006 (2) applied.
  A second run prints "nothing to do" — idempotency proven, not assumed.
- `SHOW CREATE TABLE ecotrace_plants` — `tree_id` PK, `idx_tree_status`,
  `idx_tree_planted_date`, `chk_latitude`/`chk_longitude` intact, and the only
  remaining `plant%` column in the database is `plant_stage` (a growth-stage
  ENUM on `ecotrace_plant_verifications`, deliberately out of scope).
- Views: `vw_active_plants` returns 11, `vw_student_progress` resolves.
- Wire: `GET /api/plants/1` returns exactly the requested fields — `tree_id`,
  `tree_code`, `tree_name`, `tree_planted_date`, `latitude`, `longitude`
  (separate), `tree_planter_name`, `tree_description`, `tree_status`.
- `server/ npm test` — **13/13 pass against the live API** (this was 0/13)
  and the whole `npm run verify` gate is **58/58 + clean build, 859.41 kB**.
- One bug surfaced and fixed by the live suite: `getPlantById` still filtered
  `WHERE plant_id = ?` after the rename.

### 13.3 Notes and boundaries

- Table **names** were not renamed (`ecotrace_plants`, ...) — only the
  requested attribute names. `plant_stage` and the
  `ecotrace_plant_verifications`/`ecotrace_plant_reservations` table names
  remain for the same reason.
- A full pre-rename dump is at `server/ecotrace_db_backup_pre_rename.sql` and
  is git-ignored (`server/*_backup*.sql`); it contains real credential hashes
  and must not be committed.
- `INTEGRATION_PROGRESS_LOG.md §3.1` still lists the pre-rename PKs; this §13
  is the correction. The schema inventory should be re-verified wholesale
  before anything else builds on it.

