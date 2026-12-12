# Grably final code and compliance review

## Executive summary

The application now uses the Express API in development and production. The real database seeder remains the development demonstration tool. The updated frontend and backend dependency trees report zero known npm advisories. The live backend suite passed 18 checks. The repository contains CI checks and a Render configuration. Cloud deployment and public HTTPS are deferred to the deployment owner.

Reviewed the approved *BEE Synopsis* (cover and pp. 1–4), *Back End Engineering-II CHO 24CSE0315* (pp. 1–11), [historical development audit](archive/development-audit.md), [Docker verification](docker.md) and [demo guide](../backend/DEMO.md). The recovery checkpoint at base `5c807fb` was successfully restored in a scratch directory during acceptance.

## Synopsis requirement matrix

Status meanings: **Verified** means exercised in this pass unless the evidence names an earlier check. **Implemented** means inspected in source. **Partial**, **Missing**, **Extension** and **Deferred** describe the remaining distinctions.

| Original requirement | Actual implementation and source | Verification and status |
|---|---|---|
| Statement and checkpoint 5a — multi-user browser product accessible without installation | React SPA, Express API, database-backed accounts. Compose and production Docker image serve the UI. | **Verified** locally in Edge and Docker. Public availability is **Deferred**. This pass covered desktop. |
| Checkpoint 5b — working prototype with roles, listings, map, expiry, requests, chat, approval, collection, events and impact | Browser routes in `frontend/src/App.jsx`, workflows in `Listings.jsx`, `Requests.jsx` and `Community.jsx`. Admin is provisioned privately and logs in through ordinary authentication. | **Verified** through the connected browser smoke and database regression. A project maintainer later verified physical camera capture and publishing manually. |
| Households, restaurants and event organisers donate or sell surplus cooked food and groceries | Donor subtype, donation/sale forms, pricing and listing ownership in `backend/auth.js`, `backend/listings.js` and `frontend/src/Listings.jsx`. | **Verified** in sale and donation regressions. Donor and receiver can both publish and request under the authorised two-sided workflow. |
| Camera-only listing UI with timestamp and hashed location | `Camera` uses getUserMedia and canvas. `capture` validates a JPEG and coordinates, strips metadata, records server time and computes a secret-keyed location hash. | **Verified** with an emulated camera in Edge and multipart tests. A browser stream and submitted coordinates cannot establish physical provenance on their own. |
| Live expiry countdown, hiding expired food and rejecting late requests | `components/ExpiryTimer.jsx`, timed UI filtering, listing and request checks, Redis TTL and scheduled reconciliation in `requests.js`. | **Verified** with live Redis, including invalidation and expiry. |
| Nearby discovery and approximate public location | `Listings.jsx` and Leaflet use approximate pickup points. `models.js` defines a 2dsphere index and `listings.js` uses a `$near` query for nearby results. | **Verified** through the geospatial API suite and public/private field tests. Live tile-provider availability was outside the desktop smoke. |
| Request, seller approval, exact pickup only after approval, collection | `backend/requests.js`, `database/schema.sql` and `frontend/src/Requests.jsx`. Active approval governs pickup access. Completed orders retain the agreed terms. | **Verified** via approval races, rejection, collection, stale/changed terms and desktop pending/approved conversations. |
| Events with limited seats and leftover donations | `backend/events.js` uses an atomic seat update. `models.js` and `Listings.jsx` link leftover donations to organiser-owned events. | **Verified** via capacity race, event venue privacy and leftover donation tests. |
| Impact dashboard showing food saved | `backend/impact.js` combines durable completed-order classifications with MongoDB aggregates. `Community.jsx` presents quantities by unit. | **Verified** for persistence, human/shelter totals, unresolved legacy classification and separate demo impact. |
| Checkpoints 5c and 5d — combine technical concepts and split substantive work among three members | Browser, API, SQL, document store, cache, media, security and operations are present. Evaluation ownership follows the approved split below. | **Implemented**. The synopsis estimates 90 hours. Repository evidence does not establish each member’s hours. |
| Frontend nodes — HTML/CSS/ES6, React and JSX, state, props, hooks, Router, Context, API client, utility CSS and validation | `index.html`, `src/`, `vite.config.js`, `auth.jsx` and `api.js` use Fetch, React Context, React Router and the Tailwind integration. | **Verified** by build, lint and connected routes. Axios and Bootstrap are alternatives in the syllabus. |
| Backend REST nodes — routing, query and path params, middleware, JSON parsing, CRUD, status and errors | `server.js`, router modules and `validation.js`. | **Verified** via isolated regression suite. |
| JWT, bcrypt, validation, sanitisation, CORS, protected routes, five roles and approval-gated privacy | `auth.js`, `server.js`, `validation.js`, `requests.js` and React route guards. SQL sessions back revocation and account disabling. | **Verified** via roles, hashing, cookies, session revocation, pickup privacy and request tests. |
| SQL — approved database, tables, keys, relationships, transactions | MySQL users, sessions, profiles, requests, orders, saves, reports, notifications and fixture ownership. See `schema.sql` and `database.js`. | **Verified** in MySQL 8.4 and concurrent workflow tests. Hosted MySQL is **Deferred**. |
| NoSQL — Atlas, Mongoose, CRUD, relationships, populate, indexes, geospatial query, aggregation and atomic updates | Listings, events and chat in `models.js`, `listings.js`, `events.js`, `chat.js` and `impact.js`. IDs are joined explicitly across the SQL/Mongo boundary. Event participants use an embedded array. | **Verified** locally for models, queries, index-backed discovery, aggregates and seat updates. Application-level Mongoose `populate()` is **Missing** as a literal demonstration. Atlas was separately verified before this upgrade. The upgraded connection should be smoke-tested by the deployment owner. |
| Redis cache strategies, expiry and authentication rate limiting | `database.js`, `listings.js`, `requests.js` and `auth.js`. Data eligibility remains checked in the database. | **Verified** via live cache tests and auth regression. Redis outage/restart and SQL fallback were exercised in the earlier Docker verification. |
| Socket.io, WebSockets, event-driven chat rooms and Node EventEmitter | `chat.js` and `Requests.jsx`. Rooms are keyed by request, keeping competing requests separate. Socket.io and Node HTTP use event handlers. | **Verified** through isolation, live/persisted messages and closed-room tests. No standalone application `EventEmitter` example is present. |
| File and browser APIs — camera/canvas, Multer, cloud storage, geolocation and Leaflet/OpenStreetMap | `listings.js` implements local and Cloudinary drivers. `Listings.jsx` and `api.js` use browser camera/location APIs with Leaflet. | **Verified** locally with emulated camera/location. Cloudinary was verified in the earlier service pass. Physical capture and publishing were later manually verified. Cloud-media release smoke is **Deferred**. |
| Scheduled expiry and automatic state updates | `requests.js` uses node-cron and runs expiry/reconciliation on startup. | **Verified** via expiry and startup repair tests. |
| Testing and debugging — Postman/Insomnia, integration tests, ESLint, debugging tools | `integration.test.js`, `frontend/eslint.config.js`, GitHub Actions and a temporary Edge harness. | **Verified** for lint, automated API and desktop checks. Postman was manually configured previously. An independent Postman/Insomnia run is **Missing** from this pass. |
| Logging and monitoring — Winston, Morgan and structured logging | `server.js` emits JSON request and failure records with configured route templates where available, status and timing. Morgan is used for request logging. Runtime warnings use fixed messages. | **Verified** JSON request output and omission of a synthetic query. **Partial** if Winston or external monitoring is assessed separately. Neither was added. |
| Git/GitHub, Docker, Docker Compose, GitHub Actions CI/CD, Render, HTTPS | `.github/workflows/check.yml`, Dockerfiles, `docker-compose.yml`, `render.yaml`. Actions runs checks. Render configuration expects the release owner to supply provider settings. | **Verified** for local Docker builds, Compose config/runtime and test equivalents. Current remote Actions results, automatic deployment, actual Render URL and public HTTPS are **Deferred**. |
| Optional microservice split, API gateway and service separation | Express routers separate responsibilities within a single API. Vite proxies local requests to the API. | **Implemented** for module separation. A separate gateway, discovery service or chat microservice is optional and absent. |
| Prerequisites, resources and cost estimate (sections 7–10) | The repository uses the named open-source stack and prepared cloud integrations. [Docker verification](docker.md) records setup. | Software and local topology verified. Actual hosting costs and provider limits depend on deployment. The domain is optional. |
| Animal shelter donations, NGO subtypes, eight units and extra account/workspace capabilities | `listings.js`, `auth.js`, `requests.js`, `impact.js` and connected React views. | **Extension**. Shelter access, separate totals, integer count units and legacy decimal compatibility were verified. Animal shelter donations were separately authorised and are outside the original synopsis. |

## CHO units and learning outcomes

Section 2 defines CLO01–CLO04. The detailed lab/assessment pages contain inconsistent higher-numbered references. This matrix follows the four defined outcomes and the eight syllabus units in section 12.

| CHO unit | Evidence in Grably | Outcome |
|---|---|---|
| 1. Web and JavaScript fundamentals | HTML entry, CSS, DOM events, browser APIs, npm scripts, Git workflow, Fetch and async/await in `api.js`. | CLO01, CLO02 |
| 2. Node fundamentals and core modules | CommonJS backend and ESM frontend, HTTP server and events in `server.js`, filesystem and paths in `database.js`/`listings.js`, JPEG buffers and Cloudinary upload stream. Errors and asynchronous work are visible throughout. | CLO02 |
| 3. Frontend basics, reusable UI and debugging | Search/filter components, JSON calls, Tailwind/CSS, build and Edge debugging. ESLint covers both trees and checks undefined and unused names and JSX identifiers. Structured request logging supports backend debugging. | CLO01, CLO04 |
| 4. Express and REST | Routes, middleware, validation, errors, auth, cookies, bcrypt, Multer and Cloudinary in the backend. Automated HTTP tests cover the API. | CLO02, CLO04 |
| 5. MongoDB and Mongoose | Atlas configuration, schemas, models, validation, filters, indexes, aggregation and document relationships. Complementary SQL schema demonstrates keys, joins and transactions. Literal populate, virtuals and custom Mongoose middleware are incidental syllabus topics without application examples. | CLO03 |
| 6. React | JSX, functional components, state, effects, props, forms, lists, Context, nested routes and route params. Existing resource hook uses Fetch with cancellation. | CLO01 |
| 7. Full-stack integration | Same-origin API proxy, CORS, environment variables, protected pages, cookie auth, validation, search, pagination, loading/error states and live API regression. | CLO01, CLO02, CLO04 |
| 8. Advanced backend and DevOps | Redis, Morgan JSON, Docker and GitHub Actions. Render and HTTPS configuration are prepared, with live verification deferred. Gateway and service discovery remain coursework topics. | CLO04 |

Essential safeguards extend beyond introductory examples. SQL row locks let only one conflicting operation decide a listing’s state at a time. Order snapshots preserve the accepted terms after listing changes. Reconciliation repairs MongoDB state after a committed SQL transition. Conditional MongoDB updates protect event capacity. Socket rooms enforce membership on the server. Cookie/session checks and request cancellation help prevent stale private data from crossing accounts. Redis is an optimisation, while database checks enforce expiry. These remain in the project because they protect the approved workflows.

## Architecture, changes and inventory

React 18 and React Router sit behind Vite in local Compose and Express in the production image. Express and Socket.io run on Node 22. MySQL owns transactional records, MongoDB owns listings, events and messages, Redis owns short-lived cache and rate-limit data, and the configured media driver owns photographs.

- Removed `frontend/src/demo.js`, `demoData.js`, the demo API/auth/chat branches, fictional pickup input and simulation-only CSS and copy. Simulated browser records have no migration path. The real fixture seeder, accounts, aliases, ownership checks and documentation remain.
- Simplified marketplace query construction and avoided requesting private editing details for a listing the editor cannot open. Removed an unused icon import. Existing category artwork and all referenced SVGs remain. Backend and frontend category/unit definitions are kept aligned without coupling the two container build contexts.
- Kept independent marketplace shelf queries, route-aware resource loading, chat lifecycle handlers, capture validation and privacy checks. These support different query scopes, async media and permission-sensitive workflows. `Listings.jsx` is still the largest UI module, followed by `Account.jsx` and `Requests.jsx`.
- Added development-only ESLint, its browser/Node globals and two JSX checks. CI runs the lint command. Used existing Morgan for minimal JSON logs. Normal request records omit raw URLs, payloads, cookies and headers.
- Applied security updates and switched two event writes to Mongoose’s explicit return-document option. Vite extracts Leaflet into a separate bundle. The measured combined JavaScript still includes both chunks on initial load.

| Nonblank tracked or eligible untracked source lines | Before | After |
|---|---:|---:|
| Frontend pages, auth, API and former simulation | 4,021 | 3,362 |
| Shared components and constants | 207 | 207 |
| Frontend CSS | 1,233 | 1,218 |
| Backend runtime | 1,577 | 1,584 |
| Real-backend seeder | 347 | 347 |
| Backend tests | 894 | 894 |
| SQL | 91 | 91 |
| App/build/CI config, ignore rules, env template and HTML entry | 352 | 388 |
| **Total** | **8,722** | **8,091** |

The count excludes documentation, lockfiles, assets, blank lines, ignored records, node_modules and generated builds. The net reduction is **631 nonblank lines**. Notable files are Listings 1,064 → 1,056, Account 549 → 507, Requests 438 → 420, Community 342 → 341, App 362 → 361, auth 324 → 296, API 110 → 95 and App.css 847 → 832. The two deleted simulation files accounted for 544 lines. The package upgrades removed their old versions and related transitive entries. No runtime feature dependency or artwork was removed.

## Dependency security

The initial complete npm audit listed four affected nodes in each project. Backend reported two critical and two high nodes. Frontend reported three high and one moderate node. npm groups transitive findings under dependants. GitHub’s severity for an individual advisory can differ from npm’s aggregate. Final audits of both complete trees and both production trees reported **zero** known findings. Installed versions were cross-checked with `npm ls`. No forced fix was used.

| Advisory and initial package | Scope and use | Patched version and actual choice |
|---|---|---|
| [GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c), MongoDB driver 6.20.0, transitive through direct Mongoose 8.24.11 | Backend production. SRV mode is relevant to Atlas. Local Mongo uses a normal loopback URI. | Driver 7.8.0 fixes this advisory. Mongoose 9.13.4 resolves to MongoDB 7.9.1 and also addresses the other driver advisories. |
| [GHSA-77w5-j825-v4qm](https://github.com/advisories/GHSA-77w5-j825-v4qm), same driver | Backend production. The application sets server-selection timeout and has no configured operation `timeoutMS`. | Patched branches include 6.22.0 and 7.8.0. Installed 7.9.1. |
| [GHSA-c5cf-gf4q-92vj](https://github.com/advisories/GHSA-c5cf-gf4q-92vj), same driver | Backend production. The application has no OIDC token callbacks and receives its URI from private configuration. | Patched in 7.9.0. Installed 7.9.1. |
| [GHSA-wrjc-x8rr-h8h6](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6), React Router 6.30.6 through direct react-router-dom 6.30.6 | Frontend production. Link and navigation are used. Authentication return paths already have an allowlist and normalisation. | Patched in 7.18.0. Both packages resolve to 7.18.7. |
| [GHSA-337j-9hxr-rhxg](https://github.com/advisories/GHSA-337j-9hxr-rhxg), same router | Frontend production dependency. App renders in the browser and has no SSR hydration. | Patched in 7.18.0. Installed 7.18.7. |
| [GHSA-7m2v-44vx-v55w](https://github.com/advisories/GHSA-7m2v-44vx-v55w), same router | Frontend production dependency. App uses declarative routing, with no loader or action redirect flows. | Patched in 7.18.3. Installed 7.18.7. |
| [GHSA-x8j4-g9rr-8j87](https://github.com/advisories/GHSA-x8j4-g9rr-8j87), same router | Frontend production. Browser route matching is used, including dynamic paths. | Patched in 7.18.3. Installed 7.18.7. |
| [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), ws 8.21.3 through engine.io-client 6.6.8 | Transitive in frontend’s npm runtime tree and backend’s test client. The browser uses native WebSocket. The backend production server used patched ws 8.23.1 before the refresh. | Patched on the v8 line in 8.23.0. Final client is engine.io-client 6.6.9 with ws 8.23.2. Backend WebSocket server also resolves to 8.23.2. |

Mongoose 9 changes callback middleware and update-pipeline defaults. The current models have no callback middleware or update pipelines. The app’s Node 22 meets the minimum. The local tests exercised MongoDB 7, models, indexes, listing changes, atomic event updates and stored chat. React Router 7 supports the existing React 18 and Node 22, with transition timing and relative matching changes relevant to browser testing. The app uses declarative routes. [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html) · [React Router 7 migration guide](https://reactrouter.com/7.18.7/upgrading/v6)

ESLint 9 remains a tooling maintenance item. The installed JSX plugin declares support through ESLint 9 and the registry marks that line unsupported. Moving to another supported JSX plugin and ESLint 10 can be a dedicated tooling update. The dependency scan found no advisory for the selected lint tree.

## Previous audit findings

| Finding | Current disposition |
|---|---|
| A01 terms; A04 count units | Pending material edits blocked and terms checked again on approval. Whole-count rules and legacy values covered by tests. |
| A02 deployment/HTTPS | Docker locally verified. Render, HTTPS and CI-to-deploy remain deferred. |
| A03 venue; A05 NGO identity | Venue restricted to organiser and attendees. Organisation type is stored and enforced, with explicit self-declaration. Independent NGO vetting is outside the agreed functionality. |
| A06 expiry scale | Batch repair of flagged orders is in place and startup repair is tested. Peak-scale performance remains unmeasured. |
| A07 closed chat | Socket permission checks prevent new messages and retain read-only history. Regression passed. |
| A08 historical impact | Order snapshots retain classification. Unresolved legacy records remain visible as unclassified in impact. Regression passed. |
| A09 simultaneous moderation | Server serialises report transitions and checks results. Regression passed. |
| A10 provenance/privacy | Timestamp, metadata stripping and coarse pickup fields tested. Camera and coordinate input remain client supplied. Guidance warns about personal information in photographs and text. |
| A11 navbar/hero; A12 category shortcuts | Current public header and hero palette are retained. Shared illustrated category strip is used in public and signed-in views. Selected category worked in Edge. |
| A13 editor; A14 shelter details | Donation form fixes type, pairs quantity/unit and includes required labels. Condition and ingredients appear beside the shelter request action. Both publishing variants worked in Edge. |
| A15 lint/logging; A16 aliases/CSS/CI | Lint and structured Morgan output added. Obsolete simulation CSS and unused icon import removed. Existing CI actions retained. Current remote checks and action-runtime annotations were not independently verified. |

## Test evidence

| Test | Result |
|---|---|
| Frontend production build | **PASS.** Vite transformed 93 modules. Entry chunk 388.57 kB, Leaflet 149.70 kB and CSS 97.46 kB. No chunk-size warning. Two upstream React Router directive warnings remain. |
| ESLint | **PASS.** Both backend and frontend checked without errors or warnings. |
| npm audit | **PASS.** Both apps, full and production-only dependency trees, zero reported findings. |
| Isolated live backend | **PASS.** 18 passed, 0 failed, 0 skipped with MySQL 8.4, MongoDB 7 and Redis 7. Covers registration, session revocation, CRUD, search, role restrictions, privacy, Redis, chat, event seats, impact, moderation and demo safety. |
| Connected Edge at 1440 × 960 | **PASS.** Light/dark and persistence, real registration/login, search and category, human and shelter publishing, editing, pending/approved chat (including pickup), events, impact and admin. Used a deterministic emulated camera stream and location. No uncaught browser errors in the passing run. Approval and collection writes were covered by the API suite. |
| Compose and production image | **PASS.** Base Compose config validated, isolated five-service application rebuilt and healthy. Combined production image served deep-linked Browse and both chunks, with Redis connected. Production seed opt-in rejected. |
| Logging | **PASS.** Health request produced JSON with route template, status and timing, with a synthetic query marker excluded. |
| Demo lifecycle | **PASS.** Compose activation twice returned 5 accounts, 15 listings and 5 events. Removal returned zero owned records, restored impact to the regression-only baseline and preserved the independently published browser listing. The regression separately exercised refusal on a mixed-record link. The retired administrator’s local login returned HTTP 401. |

The first Edge harness needed to wait for asynchronous router navigation before checking the selected category. Its built-in fake camera stalled on a second capture. A canvas-based media stream enabled a repeatable browser run through both donation forms. External tiles were blocked in this harness. The maintainer later verified physical camera capture and publishing. Public-host verification and broad accessibility/performance checks remain open.

## Final acceptance follow-up

| Check | Result |
|---|---|
| Atlas | **PASS.** Connected to `grably_atlas_test` with the updated Mongoose version. Initialised Listing, Event and Message models and compared their declared indexes against Atlas. Created, read, updated and deleted a uniquely identified listing. Its nearby query used the 2dsphere index. |
| Cloudinary | **PASS.** Existing media functions rejected an invalid JPEG, stripped synthetic EXIF, uploaded the resulting photo and retrieved it over HTTPS. Edge rendered the retrieved image. Cloudinary confirmed deletion of the test assets by returning not found for their resource lookups. This test exercised the media functions and the browser image element. |

The synopsis names `populate()` and Winston in its technical-node table. Grably uses explicit lookups across MySQL and MongoDB and uses Morgan for structured request logs. These satisfy the stated workflow and logging needs. If the evaluator grades either named tool individually, confirm the rubric before the viva.

## Deployment handoff and viva ownership

Keep MySQL, the restricted Atlas database, approved Redis and Cloudinary. Set private production values, the exact HTTPS origin, trusted proxy and secure cookies. Use clean production databases without fixtures. The deployment owner should verify public HTTPS, hardened cookies, direct links, Atlas and Cloudinary with the updated image, cloud Redis health, and chat/pickup on the public host. Connect Render to the intended CI policy and record the live workflow result. See [Docker verification](docker.md) for variables and startup commands and [demo guide](../backend/DEMO.md) for the development seeder.

| Team member | Modules to explain in evaluation |
|---|---|
| Manav Jain | `auth.js`, `requests.js`, `database.js`, SQL, approval locks, pickup ACL, Docker and CI. |
| Jasanpreet Kaur | `listings.js`, `models.js`, `impact.js`, camera/media handling, approximate location, indexes, expiry and Redis invalidation. |
| Piyush Mehta | React routes and Auth Context, `Listings.jsx`, `Requests.jsx`, `chat.js`, `Community.jsx`, Leaflet, expiry UI and event/impact workflows. |

Each member should be able to trace a connected donation from camera capture to authorised collection and explain why public pickup is approximate.
