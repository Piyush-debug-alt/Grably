# Grably deployment handover

Local evaluation is the current objective. Cloud deployment is deferred. Use the [local setup guide](../README.md) for evaluation.

## Service and data stores

Use the existing [Render Blueprint](../render.yaml). Set the Docker context to the repository root and the Dockerfile to `backend/Dockerfile`. The final stage runs Node 22 and serves the Vite build, SPA fallback routes, Express APIs and Socket.io from the same HTTPS origin. Render supplies `PORT`. The image listens on `0.0.0.0`. Keep MySQL for transactional records, Atlas for listings/events/chat, official Redis Cloud for cache and expiry, and Cloudinary for photos. Use separate production resources and credentials.

| Variables | Purpose |
|---|---|
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` | Hosted MySQL connection. Provision the empty database first. Give the application account privileges on that database to read/write records and create or alter its tables and indexes. |
| `MYSQL_SSL=true` | Require TLS with certificate verification. Confirm the hosted MySQL certificate is trusted by the image. |
| `MONGO_URI` | Atlas application database URI. Give the application user access to that database and model indexes. Restrict Atlas network access to the deployment’s approved outbound addresses. Keep test URIs out of the service configuration. |
| `REDIS_URL` | Official Redis Cloud endpoint and credentials. Use its TLS URL when supplied by the service. |
| `MEDIA_DRIVER=cloudinary`, `CLOUDINARY_URL` | Send production photos to Cloudinary. Store the credential URL only on Render. |
| `JWT_SECRET`, `LOCATION_SECRET` | Separate randomly generated secrets of at least 32 characters. Keep both stable across ordinary deploys and rollbacks. |
| `PUBLIC_ORIGIN`, `COOKIE_SECURE=true`, `TRUST_PROXY=true` | Use the exact public HTTPS origin with no path. These settings enable origin checks and secure cookies behind Render’s proxy. The same origin carries WebSocket requests. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Privately provision the authorised administrator on first startup. Use a dedicated email and high-entropy password. Changing the variable does not reset an existing administrator’s password. |
| `NODE_ENV=production` | Set by the final image stage. Keep local demo opt-ins and seeded data out of production. |

On startup, the backend applies `database/schema.sql` and additive MySQL migrations, initialises MongoDB indexes, runs reconciliation and provisions the configured administrator if needed. Preserve the manually configured credentials and confirm migrations have completed before sharing the URL. Keep production media in Cloudinary so it survives release replacement. [Render Docker](https://render.com/docs/docker) · [Atlas network access](https://www.mongodb.com/docs/atlas/security/ip-access-list/) · [Redis Cloud](https://redis.io/docs/latest/operate/rc/)

## Release verification

1. Confirm the approved Git revision and its Actions checks before starting a Render release. The workflow currently runs CI. The deployment owner configures the release trigger.
2. Confirm HTTPS and check `/api/health` for `ok: true` and `redis: connected`. Health is not a continuous check of all cloud providers. Check backend logs for schema/index and startup errors.
3. Test direct navigation to Browse and an authenticated route. Confirm cookies are Secure and HttpOnly. Verify sign-in, sign-out, and a second user’s restricted routes.
4. Publish a disposable real camera listing and check photo retrieval, nearby discovery, expiry, removal, and Cloudinary cleanup. Use test accounts and preserve genuine records.
5. Exercise request approval, private pickup, chat over WebSockets, collection, and administration. Check an event venue with guest and attendee accounts.
6. Confirm demo fixtures are absent and the retired demo administrator cannot sign in. Monitor startup and health logs after release.

Local Compose and production-image smoke tests previously passed. This acceptance pass reverified Atlas indexes, geospatial listing CRUD and Cloudinary asset delivery/deletion with updated dependencies. A project maintainer manually verified physical camera capture and publishing locally. Public Render, hosted MySQL, production Redis and HTTPS remain release-owner checks.

## Rollback

Record the last good revision and preserve a backup before schema changes. Roll back to the previous healthy Render revision or image if needed. Check that it can read the current schema and data first. A code rollback does not undo migrations or restore deleted records or media. Keep database connection settings and secrets stable and run the health, sign-in and private-pickup checks again.

## Camera checklist for deployment

1. Open the local app on a machine with a webcam. Sign in with a disposable local account and open Donate Food.
2. Allow camera access and confirm the view changes when you move an object. Capture a photo, select Retake Photo, and capture a different view. Confirm the second frame replaces the first.
3. Grant location and wait for capture location confirmation. Select a private pickup point and enter a synthetic address. Publish and open the listing as a second user. Confirm the photo renders and the private address stays hidden before approval.
4. Confirm the camera indicator turns off after capture and when closing the camera or leaving the form. Repeat with camera permission denied and confirm the form shows the permission error. Withdraw the disposable listing when finished.
