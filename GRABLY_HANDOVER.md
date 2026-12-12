# Grably final acceptance and handover

The application is ready for teammate handover. Public release acceptance remains open until physical camera and production-host checks pass. No application source or dependencies changed in this pass, and no deployment, commit or push was performed.

## Verification

| Check | Result |
|---|---|
| Recovery checkpoint | **PASS.** Restored base `5c807fb`, applied the tracked patch and copied the untracked snapshot to a scratch directory. Original checkout preserved. Checkpoint: `%TEMP%\grably-pre-compliance-20261212-162337`. |
| Atlas | **PASS.** Connected to `grably_atlas_test` with the updated Mongoose version. Initialised Listing, Event and Message models and compared their declared indexes against Atlas. Created, read, updated and deleted a uniquely identified listing. Its nearby query used the 2dsphere index. |
| Cloudinary | **PASS.** Existing media functions rejected an invalid JPEG, stripped synthetic EXIF, uploaded the resulting photo and retrieved it over HTTPS. Edge rendered the retrieved image. Cloudinary confirmed deletion of the test assets by returning not found for their resource lookups. This test exercised the media functions and the browser image element. |
| Local workflows and release checks | **Previous final-build PASS.** 18 backend tests passed with MySQL, MongoDB and Redis. Covers five roles and NGO subtypes, donation and sale, search and geospatial queries, requests/approval/collection, pickup privacy, chat, venues/capacity/leftovers, impact, admin and safe demo cleanup. Connected Edge verified light/dark, auth, publishing with emulated media, editing, search, events and admin. Build, lint, Compose and isolated production image passed. Full suites were not repeated for documentation-only edits. |
| Security and tooling | Previous final audits found zero known advisories in full and production npm trees. The production image rejects demo seeding. Two upstream React Router bundling notices and the lint tool version maintenance item are documented in the compliance report. |
| Physical webcam and public deployment | **NOT TESTED** in this pass. |

## Synopsis and CHO decisions

The [compliance report](GRABLY_FINAL_COMPLIANCE.md) maps the synopsis and all eight CHO units. The synopsis lists `populate()` in its technical-node table. The working-prototype checkpoint requires related data to be available, with no specific join implementation. Grably uses explicit lookups across MySQL and MongoDB and uses Mongoose references where appropriate. There is no useful standalone population step to add to that flow. The literal method remains an evaluation discussion point. The CHO covers “Winston/Morgan” and structured logging. Existing Morgan JSON logs demonstrate that capability. The synopsis lists both tool names, with no separate Winston-specific deliverable. Retain Morgan and avoid a duplicate logger. If the evaluator grades every named tool or method individually, confirm those two rubric interpretations before the viva.

Animal shelter donations are an authorised extension. The deployment and HTTPS checkpoints remain deferred.

## Files and operation

- `backend/` contains Express routes, authentication, SQL/Mongoose/Redis access, Socket.io chat, the regression suite and the real demo seeder.
- `frontend/src/` contains the React routes, account and workflow views, shared UI, styles and API client. `frontend/public/` contains the approved artwork.
- `database/schema.sql`, Dockerfiles, `docker-compose.yml`, `render.yaml` and `.github/workflows/check.yml` cover schema, local containers, production image and CI.
- [README.md](README.md) contains local and Compose startup, lint, tests and troubleshooting. [backend/DEMO.md](backend/DEMO.md) covers fixture commands and safe cleanup. Retain the historical audit and Docker verification alongside the final compliance report and [deployment handover](DEPLOYMENT_HANDOVER.md).

## Manual physical camera acceptance

1. Open the local app on a machine with a webcam. Sign in with a disposable local account and open Donate Food.
2. Allow camera access and confirm the view changes when you move an object. Capture a photo, select Retake Photo, and capture a different view. Confirm the second frame replaces the first.
3. Grant location and wait for capture location confirmation. Select a private pickup point and enter a synthetic address. Publish and open the listing as a second user. Confirm the photo renders and the private address stays hidden before approval.
4. Confirm the camera indicator turns off after capture and when closing the camera or leaving the form. Repeat with camera permission denied and confirm the form shows the permission error. Withdraw the disposable listing when finished.

## Repository hygiene and eventual checkpoint

The tracked and eligible untracked filename scan found the safe env template and no actual env files, ZIPs, JPEGs, generated build folders or dependency folders. A filename-only credential-pattern scan found no matching private keys, credential-bearing Atlas/Cloudinary URLs or GitHub tokens in tracked files. The source review retained the referenced artwork and useful historical documentation. Keep runtime photos, private data, local backups and generated files outside the commit. Review the staged patch for private material before sharing it.

The eventual checkpoint can be made from the repository root after approval. Stage the reviewed source, assets, configs and named documentation. Explicitly include the removed browser demo files in the checkpoint through Git’s tracked updates.

```powershell
git status --short
git diff --check
git add -u
git add -- README.md DEPLOYMENT_HANDOVER.md GRABLY_HANDOVER.md DOCKER_VERIFICATION.md GRABLY_FINAL_AUDIT.md GRABLY_FINAL_COMPLIANCE.md backend/DEMO.md frontend/eslint.config.js frontend/public/illustrations/community-event.svg frontend/public/illustrations/market-pickup.svg frontend/src/components/UpcomingEventCards.jsx frontend/src/components/WorkspaceTabs.jsx
git diff --cached --check
git diff --cached --name-status
git diff --cached
git commit -m "Finalise Grably acceptance and team handover"
git fetch origin
git log --oneline --left-right HEAD...origin/main
git push origin HEAD:main
```

Run the push only if the remote branch has no commits absent from the approved local branch. Stop and review any divergence. Keep the deployment owner’s public release checklist separate from this local checkpoint.
