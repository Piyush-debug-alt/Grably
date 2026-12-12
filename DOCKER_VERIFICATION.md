# Grably Docker and infrastructure verification

The dependency findings below describe the original Docker checkpoint. See [GRABLY_FINAL_COMPLIANCE.md](GRABLY_FINAL_COMPLIANCE.md) for the patched dependency versions and final regression results.

## Scope and checkpoint

Verification used the current working tree at local checkpoint base `5c807fb`, plus the pending work. The pre-task tracked patch and untracked source snapshot are in `%TEMP%\grably-before-docker-2cdc2717`. The audit used Compose project `grablyverifyayg4nn`, database `grably_compose_test` and loopback port `15173`. The ordinary application and its existing database volumes were kept separate.

After verification, the isolated project containers, four disposable volumes, locally tagged test images and temporary env file were removed. The ordinary local application still reported Redis connected.

## Architecture and startup

| Service | Internal port | Storage and startup |
|---|---:|---|
| Frontend | 5173 | Builds React with Vite, then serves the built files through Vite preview for local Compose. Proxies `/api`, `/media` and Socket.io to `backend:3000`. Binds to loopback on the Windows host. |
| Backend | 3000 | Express and Socket.io. Starts after MySQL, MongoDB and Redis report healthy. Initialises SQL tables and migrations, connects Mongoose, builds indexes, backfills classifications and starts expiry reconciliation. |
| MySQL 8.4 | 3306 | Named `mysql_data` volume. Stores accounts, requests, orders, moderation, and fixture ownership. SQL schema is mounted for initialisation and applied idempotently at backend startup. |
| MongoDB 7 | 27017 | Named `mongo_data` volume. Stores listings, approximate locations, events and chat messages. |
| Redis 7 Alpine | 6379 | Named `redis_data` volume with append-only persistence. Cache, expiry keys and auth rate limiting. |
| Local media | Through backend | Named `media` volume at `/app/backend/media`. The backend user wrote camera JPEGs there; the frontend proxy served them. |

The separate production stage in `backend/Dockerfile` embeds the Vite build in the Express image. Express serves direct SPA routes there. Compose is a local topology; MongoDB and Redis ports are internal to the project network.

### Start and stop

From the repository root, use a private Compose env file with the Grably variables below. For normal local Compose, the existing `backend/.env` may be used if it contains the required values. For verification, use a separate file with disposable credentials and an unused port.

```powershell
$env:GRABLY_WEB_PORT = '15173'
$env:PUBLIC_ORIGIN = 'http://127.0.0.1:15173,http://localhost:15173'
docker compose -p grably-local --env-file backend/.env config --quiet
docker compose -p grably-local --env-file backend/.env up -d --build --wait
Invoke-RestMethod http://127.0.0.1:15173/api/health
docker compose -p grably-local --env-file backend/.env down
```

The final command retains named volumes. In the development Compose configuration, demo commands use the same project and env file. See [DEMO.md](backend/DEMO.md) for exact local and Compose commands.

## Verification

| Check | Actual result |
|---|---|
| Clean Compose build and startup | PASS. Docker Desktop engine 29.10.1 and Compose 5.8.1 built the backend and Vite frontend and started all five services on new isolated volumes. MySQL, MongoDB, Redis and backend health checks became healthy. Frontend HTTP was verified separately. |
| Connected endpoints and SPA | PASS. Frontend proxy returned Redis connected and served direct `/`, `/browse`, `/events` and `/register` routes. Registration and login succeeded against Compose MySQL. Listings and events used Compose MongoDB. |
| Marketplace and media | PASS. Published a test camera JPEG through the backend and fetched it through the frontend proxy. Donation and sale discovery, independent shelter discovery, and shelter request permissions passed. |
| Request, pickup, chat and collection | PASS. Pending request could not retrieve exact pickup. Approval disclosed pickup only to the authorised receiver, and collection removed access. Socket.io delivered the message through the frontend WebSocket proxy and stored it in MongoDB. Separate impact showed the completed non-demo collection. |
| Events | PASS. Two accounts competed for one seat and exactly one joined. Guest event details omitted the private venue. |
| Redis and expiry | PASS for live cache and expiry. An active listing populated a Redis detail key; an expired listing returned 404. |
| Local demo | PASS. Host `demo:on` and `demo:status` returned 5 accounts, 15 listings, 9 available listings and 5 events. The verified obsolete fixture administrator was retired. Attempting its previous login returned HTTP 401. |
| Compose demo lifecycle | PASS. Ran `demo:on` twice and confirmed identical counts with `demo:status`. Verified demo requests, conversations and a collection. `demo:off` refused when a non-demo account had saved a demo listing. After removing that test link, `demo:off` removed the seeded fixtures and cleared demo impact. The non-demo test listing, collection and photograph survived. The opt-in and production guards both rejected seeding as expected. |
| Restart, migration and fallback | PASS. Startup reported a connection refusal when pointed at a closed MySQL port. Redis shutdown changed health to `unavailable` and database-backed reads continued. After a full stop and restart, health recovered, startup restored the deliberately renamed SQL index, and the order, listing, event, chat and photo persisted. Log review found the expected Redis shutdown warnings and Vite stop signal. |
| Production image | PASS. Built the final Docker stage, verified production-mode demo rejection, then started the image with the isolated database services. Express served connected health, a direct Browse URL and its bundled JavaScript. |
| Backend CI equivalent | PASS. Local Node test suite against isolated Docker MySQL, MongoDB and live Redis returned 18 passed, 0 failed, 0 skipped. Compose configuration validation and the Docker frontend build also passed. GitHub Actions was inspected in source; no remote workflow was triggered. |

## Corrections

- Compose supports an alternate loopback host port via `GRABLY_WEB_PORT`; the default origin follows it unless `PUBLIC_ORIGIN` is supplied. The MySQL database name and Compose MongoDB database now match, including isolated test names.
- `demo:on` and `demo:off` delegate to the existing add and remove implementations. Compose seeding requires the per-command opt-in and checks the expected internal hosts, matching Grably database names and loopback public origins. The production image explicitly sets `NODE_ENV=production`.
- The legacy administrator retirement command is local-only and requires corroborating fixture evidence before it removes an account. SQL foreign keys and Mongo checks protect unrelated records. Normal seeding creates only the five non-admin demo accounts.
- Docker build context excludes environment-file variants. No project service, genuine volume, committed environment file or production service was changed.

## Deployment handoff

| Configuration | Required settings |
|---|---|
| Render Docker service | Repository root as build context, `backend/Dockerfile`, health path `/api/health`. Use the final production stage. The container binds to `0.0.0.0` and uses the supplied `PORT`. [Render Docker](https://render.com/docs/docker) |
| Browser and cookies | Set `PUBLIC_ORIGIN` to the actual HTTPS frontend origin, `COOKIE_SECURE=true` and `TRUST_PROXY=true`. Set separate strong `JWT_SECRET` and `LOCATION_SECRET` values. Validate sign-in, direct SPA URLs and WebSocket connectivity at the production URL. [Render web services](https://render.com/docs/web-services) |
| Hosted MySQL | Supply `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` and `MYSQL_SSL=true`. Provision the database and ensure the application account can apply the required schema and migrations. Keep MySQL for users, orders and other relational tables. |
| MongoDB Atlas | Supply `MONGO_URI` scoped to the application database. Set Atlas network access and privileges for application reads, writes and model indexes. |
| Redis | Supply `REDIS_URL` from the approved Redis service. Verify the deployment health response and expiry behaviour. |
| Cloudinary | Set `MEDIA_DRIVER=cloudinary` and provide `CLOUDINARY_URL` in the deployment environment. Verify an upload and a media removal after the service is online. |
| Admin and data isolation | Provision `ADMIN_EMAIL` and `ADMIN_PASSWORD` privately for the real administrator. Use clean production databases and keep development demo variables and fixtures out. `MYSQL_ROOT_PASSWORD` is local Compose only. |

CI currently installs dependencies, runs the live-Redis backend tests, builds the frontend and validates Compose. It contains no deployment job. The deployment owner can decide whether Render should deploy manually or after the Git provider's CI checks. [Render deploy settings](https://render.com/docs/deploys)

## Remaining limitations

- npm's production-dependency scan reported critical findings in the MongoDB driver/Mongoose chain and high findings in React Router and the Socket.io client chain. The suggested Mongoose and React Router fixes are major version changes. Opening the hosted application to public traffic should follow dependency remediation and regression testing. [MongoDB driver advisory](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) · [React Router advisory](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6) · [WebSocket client advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
- Actual Render deployment, hosted MySQL, production HTTPS, and repeat Atlas or Cloudinary testing were outside the local verification. The media test used a safe JPEG fixture rather than physical camera hardware.
- Redis recovery was verified after restarting the stack. The Redis client disables reconnect retries, so restart the backend after Redis is healthy if the backend still reports `unavailable`.
