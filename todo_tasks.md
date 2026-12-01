# EcoTrace Integration TODO and Progress Tracker

**Repository:** `ecotrace_admin`  
**Related mobile repository:** `C:\flutter_workspace\ecotrace`  
**Document status:** Active implementation plan  
**Last updated:** 2026-11-15  
**Overall status:** Integration work in progress

> Update this document whenever a task is completed or its scope changes.
>
> **Scope decision:** Automated camera verification, image recognition, automated species identification, and AI-based approval are not planned. Flutter will use GPS to guide the user to a target tree, then provide a button for manually opening the camera and capturing evidence.

## Status legend

- `[ ]` Not started
- `[-]` In progress
- `[x]` Complete
- `[!]` Blocked or decision required
- **P0** Critical workflow
- **P1** Production readiness
- **P2** Later enhancement

## Current progress snapshot

| Area | Status | Priority | Current state |
|---|---|---:|---|
| Shared tree API contract | `[-]` | P0 | Inventory integration exists; fallback data can conceal failures. |
| Flutter GPS tree finding | `[x]` | P0 | Live map guidance, distance/accuracy display, and the 10 m client gate are implemented and tested. |
| Compass direction | `[x]` | P0 | Map-based guidance selected; no compass/orientation dependency is required. |
| Manual camera evidence | `[-]` | P0 | Manual camera capture, preview, retake, remove, draft retention, and 3–5 photo limits are implemented; metadata and upload remain. |
| Backend mobile submission | `[ ]` | P0 | Admin review exists; authenticated mobile creation remains. |
| Admin verification review | `[-]` | P0 | Review actions exist; real mobile submissions are needed. |
| Event integration | `[-]` | P1 | Event APIs exist; submissions need consistent event IDs. |
| Overview and analytics | `[-]` | P1 | Live aggregate integration is incomplete. |
| Offline/retry support | `[ ]` | P1 | Field submission queue is not implemented. |
| Automated tests | `[-]` | P1 | Admin tests pass; mobile/E2E coverage remains. |

---

## 1. Scope and product decisions

### Confirmed scope

- [x] Exclude automated camera verification, image recognition, and AI approval.
- [x] Use Flutter GPS/geolocation to guide users to selected trees.
- [x] Show distance and directional guidance from tree coordinates.
- [x] Provide an explicit button to open the device camera.
- [x] Allow manual evidence capture and manual field-data entry.
- [ ] Submit evidence and field data for administrator review.
- [x] Support administrator approval, decline, and resubmission requests.
- [ ] Reflect reviewed status back in Flutter.

### Confirmed implementation decisions

- [x] Use map-based guidance; do not add a compass/orientation dependency.
- [x] Use a maximum verification radius of 10 meters (practical field range: approximately 1–10 meters).
- [x] Require GPS accuracy of 10 meters or better (`accuracy <= 10m`).
- [x] Require an eligible active event for every verification; the current event schema uses `active` rather than `live`.
- [x] Use `POST /api/submissions` as the canonical authenticated mobile creation endpoint.
- [x] Require exactly 3 photos and allow a maximum of 5 photos per verification submission.
- [x] Disable the Verify Tree Status action outside the radius or when GPS accuracy is insufficient; do not use warnings as a substitute for the proximity gate.
- [x] Repeat event, distance, GPS accuracy, and evidence validation authoritatively on the server.

## 2. Shared API and data contract

- [x] Confirm tree inventory endpoint: `GET /api/plants?pageSize=5000`.
- [x] Confirm shared tree fields: ID, code, species, status, latitude, longitude, zone, planter, and planted date.
- [ ] Add or confirm campus/site identifier.
- [ ] Validate missing and non-numeric coordinates.
- [ ] Add Flutter loading, empty, offline, error, and refresh states.
- [ ] Ensure fallback trees cannot mask production API failures.
- [x] Confirm event list/lifecycle endpoints and timestamp compatibility.
- [ ] Store and submit numeric `event_id`, not only an event title.
- [ ] Validate only eligible active/live events accept submissions.
- [ ] Confirm event boundary/geofence behavior.

Recommended submission fields:

```text
tree_id, event_id, submission_type, plant_status, dbh_cm,
crown_dimension_cm, notes, latitude, longitude,
distance_from_tree_meters, gps_accuracy_meters, captured_at, photos[]
```

- `[-]` Align field names/types between Flutter, Express, migrations, and admin types; numeric tree IDs and GPS telemetry are now defined, while multipart/evidence storage remains.
- `[x]` Define allowed `plant_status` values (`alive`, `damaged`, `dead`, `missing`) and the server health-status mapping.
- `[x]` Define timestamp format (`captured_at` as ISO-8601 normalized to `DATETIME`) and authoritative submission tables.
- `[ ]` Define duplicate pending-submission rules and event-participation authorization in the write transaction.

## 3. Flutter GPS tree-finding — P0

**Related files:** `C:\flutter_workspace\ecotrace\lib\core\config\api_config.dart`, `C:\flutter_workspace\ecotrace\lib\features\home\presentation\screens\map\map_screen.dart`, and `C:\flutter_workspace\ecotrace\lib\features\home\presentation\models\map_tree.dart`.

- [x] Create a tree-finding screen receiving a `MapTree` target.
- [x] Display tree code, species, zone, target coordinates, distance, accuracy, and location state.
- [x] Add start/stop tracking, recenter, and map guidance controls.
- [x] Handle disabled services, denied/permanently denied permissions, unavailable position, and poor accuracy.
- [x] Dispose location streams when leaving the screen.
- [x] Use a location stream and `Geolocator.distanceBetween`.
- [x] Make thresholds configurable: verification radius 10m and maximum GPS accuracy 10m; retain explicit far, approaching, within-range, and poor-accuracy states.
- [x] Keep Verify Tree Status disabled until the user is within 10m and GPS accuracy is 10m or better.
- [ ] Calculate target bearing from current position to the tree.
- [x] Do not add a compass/orientation dependency.
- [x] Use map/line guidance instead of device-heading rotation.
- [x] Show user marker, target marker, accuracy circle, guide line, and recenter control.
- [ ] Enforce final distance rules on the backend.

### Acceptance criteria

- [x] User selects an API-loaded tree and receives understandable live map guidance.
- [x] Camera action is reachable without automated image analysis.
- [x] Permission failures, poor accuracy, and stream disposal work correctly.

## 4. Manual camera evidence — P0

**Related screen:** `C:\flutter_workspace\ecotrace\lib\features\home\presentation\screens\verification\verification_wizard_screen.dart`

- [x] Retain manual status, measurements, notes, and review steps.
- [x] Connect **Open Camera** to the existing camera/image dependency.
- [x] Capture manually and show a preview.
- [x] Support retake, remove, and reselect.
- [x] Preserve evidence in the draft until submission succeeds.
- [x] Enforce exactly 3 required photos and no more than 5 photos per verification submission.
- [ ] Capture photo timestamp and active GPS position.
- [ ] Validate file type and size.
- [ ] Never infer species, plant status, or approval from an image.

### Acceptance criteria

- [x] User can open, capture, and review camera evidence.
- [x] Evidence remains in the local verification draft until submission succeeds.
- [x] No automated recognition or camera-based approval code is introduced.

## 5. Backend mobile submission and evidence upload — P0

**Related admin files:** `C:\xampp\htdocs\projects\ecotrace_admin\server\src\index.js`, `server\src\submissions-routes.js`, `server\src\submission-workflow.js`, `server\src\middleware.js`, and `server\migrations\`.

Recommended endpoint:

```http
POST /api/submissions
Authorization: Bearer <JWT>
Content-Type: multipart/form-data
```

- [x] Document `POST /api/submissions` as the only canonical mobile creation endpoint.
- [ ] Implement authenticated mobile creation and keep admin review routes separate.
- [ ] Return stable submission ID, status, timestamps, and normalized tree/event data.
- [ ] Validate authentication, tree, event, user authorization, status, measurements, coordinates, timestamp, GPS accuracy, distance, photo count, MIME type, and file size.
- [ ] Prevent duplicate pending submissions and apply server-side distance/geofence validation.
- [ ] Return structured 4xx errors suitable for Flutter.
- [ ] Confirm final tables, foreign keys, evidence storage, and transaction behavior.
- [ ] Persist pending submissions, verification data, notes, and evidence metadata.
- [ ] Protect evidence URLs from unauthorized access.
- [ ] Replace the simulated Flutter `_upload()` delay with authenticated multipart upload.
- [ ] Parse the response and return submission ID/pending status.
- [ ] Preserve drafts on failure and retry without duplicates.

### Acceptance criteria

- [ ] One Flutter submission creates exactly one pending backend record.
- [ ] Authorized admin users can view submitted evidence.
- [ ] Invalid location, event, status, or evidence is rejected.
- [ ] Flutter displays useful success/failure results.

## 6. Admin verification review — P0

**Related files:** `C:\xampp\htdocs\projects\ecotrace_admin\src\components\modules\SubmissionsView.jsx`, `src\lib\useSubmissions.js`, `src\lib\api.js`, `server\src\submissions-routes.js`, and `server\src\submission-workflow.js`.

- [x] Display submissions in the review queue.
- [x] Filter by status, type, event, and search terms.
- [x] Support approve, decline, and resubmit actions.
- [x] Require decline reasons and store reviewer notes/identity.
- [x] Write audit information for review actions.
- [ ] Display submitted GPS coordinates, accuracy, distance, event metrics, and secure evidence previews.
- [ ] Verify approval changes the authoritative tree status.
- [ ] Verify decline/resubmit prevents an incorrect verified status.
- [ ] Verify review actions create `verification_update` alerts.
- [ ] Verify Flutter retrieves the resulting review status.

### Acceptance criteria

- [ ] Flutter-created pending records appear in the admin queue.
- [ ] Admin can inspect evidence and field data.
- [ ] Review actions have correct database side effects.
- [ ] Status changes are visible to the submitting user.

## 7. Event progress, overview, and analytics — P1

### Overview

**Related file:** `C:\xampp\htdocs\projects\ecotrace_admin\src\components\modules\Overview.jsx`

- [ ] Implement a live `GET /api/overview` aggregate endpoint.
- [ ] Return total trees, verified trees, pending/approved/declined submissions, active events, and incidents.
- [ ] Replace seeded/local values with live API values.
- [ ] Add loading, empty, error, retry, and last-updated states.
- [ ] Confirm KPI cards use consistent approval/status rules.

### Analytics

**Related file:** `C:\xampp\htdocs\projects\ecotrace_admin\src\components\modules\Analytics.jsx`

- [ ] Remove or isolate hardcoded chart arrays.
- [ ] Implement live summary, submissions, incidents, events, species, and staff endpoints.
- [ ] Support event, zone, status, and date-range filters.
- [ ] Base event progress on approved verification records.
- [ ] Add loading, no-data, error, retry, and filtered CSV export states.
- [ ] Ensure production charts do not rely on sample data.


## 8. Flutter submission history and status synchronization — P1

- [ ] Connect Flutter to `GET /api/submissions/mine` or the finalized equivalent.
- [ ] Display pending, approved, declined, and resubmit statuses.
- [ ] Display reviewer notes, reasons, dates, tree, event, and evidence summary.
- [ ] Add pull-to-refresh and refresh after submission or alerts.
- [ ] Refresh tree status after admin review.
- [ ] Prevent local UI from showing permanently verified before approval.
- [ ] Support resubmission according to backend transition rules.

## 9. Offline, retry, and field reliability — P1

Recommended states: `draft`, `ready_to_submit`, `uploading`, `pending_review`, `approved`, `declined`, `resubmit`, and `failed`.

- [ ] Preserve drafts and photos when connectivity fails.
- [ ] Add retry for failed uploads.
- [ ] Prevent duplicates with an idempotency key or client submission UUID.
- [ ] Show pending upload state.
- [ ] Test app restart with an existing draft.
- [ ] Test connectivity loss during upload.
- [ ] Test token expiration, timeout, and validation errors.

## 10. Alerts and notifications — P2

- [x] Backend alert persistence and lifecycle generation exist.
- [x] Verification update alert code exists.
- [ ] Complete mobile tap routing for announcement and event-extension alerts.
- [ ] Refresh alert feed after verification review.
- [ ] Decide whether OS-level push notifications are required.
- [ ] If required later, integrate FCM or the selected provider.
- [ ] Do not treat feed polling as background push delivery.

## 11. Production field validation — P1

- [ ] Re-enable proximity enforcement after physical-device testing.
- [ ] Test Android permissions/settings flows.
- [ ] Test weak signal, GPS drift, inaccurate readings, and multiple nearby trees.
- [ ] Test inside/outside campus boundaries and known coordinate error.
- [ ] Record latitude, longitude, accuracy, distance, and capture time.
- [ ] Keep server-side location validation authoritative.
- [ ] Document field-user operating guidance.

## 12. Testing and validation matrix

### Flutter

- [ ] Unit-test distance formatting, bearing calculation, and arrival states.
- [ ] Test `MapTree.fromApi` with valid, missing, and malformed fields.
- [ ] Test permission denied/permanently denied states and location stream disposal.
- [ ] Test manual capture, retake, removal, multipart construction, success, validation failure, timeout, and retry.
- [ ] Run `flutter analyze` and the full Flutter test suite.

### Admin/API

- [x] Existing admin test suite reported 122/122 passing before this plan.
- [ ] Add mobile submission, multipart/evidence, geofence/distance, review-side-effect, overview, and analytics tests.
- [ ] Run the admin test suite, production build, API health checks, and route checks with the configured database.

### Manual end-to-end test

- [ ] Admin creates an active event.
- [ ] Flutter loads the event and target tree from the API.
- [ ] User selects the tree and grants location permission.

## 13. Recommended implementation sequence

1. `[x]` Confirm map guidance, proximity/accuracy rules, event eligibility, endpoint, and photo evidence policy.
2. `[ ]` Stabilize tree, event, and submission contracts.
3. `[x]` Implement Flutter GPS tree finding with distance, map, and client-side proximity/accuracy gating.
4. `[-]` Connect manual camera capture and evidence drafts; capture/upload metadata remains.
5. `[ ]` Implement the canonical authenticated backend submission endpoint.
6. `[ ]` Replace the simulated Flutter upload with multipart submission.
7. `[ ]` Test admin review using real mobile submissions.
8. `[ ]` Connect review status and alerts back to Flutter.
9. `[ ]` Make Overview and Analytics use live aggregates.
10. `[ ]` Add offline/retry behavior.
11. `[ ]` Complete physical-device testing and re-enable proximity enforcement.
12. `[ ]` Add optional OS-level push notifications after the core workflow is stable.

## 14. Definition of done

- [ ] Admin creates an event with schedule, target trees, monitoring requirements, and boundary.
- [ ] Flutter loads event/tree, obtains permission, and shows location, target, distance, accuracy, and direction.
- [ ] User manually opens the camera and captures evidence.
- [ ] Flutter submits field data and evidence; backend validates it.
- [ ] Admin reviews and approves, declines, or requests resubmission.
- [ ] Tree status changes only according to the review result.
- [ ] Event progress, Overview, and Analytics use live data.
- [ ] Flutter retrieves and displays the final status.
- [ ] Failed submissions are recoverable without duplicates.
- [ ] Flutter analysis/tests and admin tests/build pass.

## Progress log

### 2026-11-15

- **Completed:** Added this tracker from the remaining integration audit and confirmed manual-camera/GPS scope.
- **Completed:** Recorded automated camera verification as explicitly out of scope.
- **Completed:** Recorded that `geolocator` supplies location, while a rotating arrow also requires device heading.
- **Completed:** Implemented Flutter live map-based tree finding with distance, GPS accuracy, location-state handling, stream cleanup, and the hard 10 m/10 m client gate.
- **Completed:** Implemented manual camera evidence capture with preview, retake/reselect, removal, draft retention, and 3–5 photo limits.
- **Recorded gap:** Flutter verification upload is still simulated rather than creating a backend submission.
- **Recorded gap:** Evidence timestamp/GPS metadata, file validation, protected storage, and server-side validation remain open.
- **Recorded gap:** Admin review needs real mobile-created submissions for end-to-end validation.
- **Recorded gap:** Overview and Analytics need complete live aggregate integration.
- **Validation:** Flutter formatting, analysis, focused verification tests, and tracker whitespace checks passed.
- **Completed:** Added the server submission contract validator, hard distance/accuracy rules, health-status mapping, and GPS telemetry migration.
- **Validation:** Added focused Node tests for payload validation, missing-tree rules, distance calculation, and the combined proximity gate.
- **Recorded gap:** The authenticated POST route, multipart parser, evidence storage, event authorization, and duplicate transaction remain for the next slice.
- **Next:** Implement the authenticated JSON/metadata transaction boundary, then add the selected multipart parser/storage adapter.

### Update template

Add a new entry above this template whenever progress changes:

```md
### YYYY-MM-DD

- **Completed:** ...
- **In progress:** ...
- **Blocked/decision needed:** ...
- **Validation:** commands/tests/manual checks performed
- **Next:** ...
```

- [ ] Distance and direction update while moving.
- [ ] User reaches the target radius and manually captures evidence.
- [ ] Flutter creates one pending verification.
- [ ] Admin reviews and approves it.
- [ ] Tree status, event progress, dashboard, and analytics update.
- [ ] Flutter refreshes and shows the approved result.
- [ ] Repeat with decline and resubmit.

