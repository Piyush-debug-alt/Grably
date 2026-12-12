<img src="frontend/public/branding/grably-mark.svg" alt="" width="64" height="64">

# Grably

Grably is a food donation and surplus marketplace built for a Back End Engineering II university project. Edible surplus can go to waste even when people and organisations nearby need it. Grably helps them discover local food, agree on collection, and share exact pickup details only after approval.

## Features and roles

- Browse donations and sales by category, location and expiry. Public maps display approximate pickup areas.
- Publish from the in-app camera, manage requests, chat in real time and record collections. Listings expire automatically.
- Organise community events with seat limits, donate event leftovers and track completed collections in the impact dashboard.
- Publish separate animal shelter donations with food-condition and ingredients information. Shelter requests are restricted to accounts registered under the animal shelter NGO subtype.

| Role | Main actions |
|---|---|
| Donor / Seller | Donate, sell, request food and manage incoming requests. |
| Receiver / Buyer | Request, save and collect food. Can also donate or sell. |
| NGO | Request and collect eligible donations as a food relief NGO or animal shelter. |
| Event Organiser | Manage events and donate leftovers. Can also publish and request food. |
| Administrator | Review reports, moderate listings and administer accounts. |

## Architecture

React, Vite, React Router and Leaflet/OpenStreetMap form the browser application. Node.js and Express serve the REST API, and Socket.io carries chat. MySQL stores accounts, requests and orders. MongoDB with Mongoose stores listings, events and messages. Redis supports caching, expiry and auth rate limiting. Photos use local storage in development or Cloudinary when configured. Docker Compose runs the local stack. The production image serves the built frontend and API from one origin.

| Path | Contents |
|---|---|
| `frontend/src`, `frontend/public` | React pages, components, styles and artwork |
| `backend` | API, models, integrations, regression tests and demo seeder |
| `database/schema.sql` | MySQL schema |
| `docs/`, `docs/archive/` | Evaluation evidence, deployment guide and historical audit |
| `docker-compose.yml`, `render.yaml`, `.github/workflows/check.yml` | Local containers, deployment configuration and CI |

## Quick start with Docker

Install Git and Docker Desktop with Compose. Open Docker Desktop before running the commands. Use PowerShell from the repository root. On a fresh checkout, copy the template if you have no existing configuration.

```powershell
Copy-Item backend/.env.example backend/.env
```

Set a MySQL application password and root password in `backend/.env`. Set separate random values of at least 32 characters for `JWT_SECRET` and `LOCATION_SECRET`. Keep the database name `grably` for ordinary development. Leave cloud media disabled for local development and leave admin settings blank unless you need administration.

```powershell
docker compose -p grably-local --env-file backend/.env config --quiet
docker compose -p grably-local --env-file backend/.env up -d --build --wait
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

Open http://127.0.0.1:5173. Compose provisions MySQL, MongoDB and Redis. The backend starts after their health checks and applies the schema and migrations. Stop the stack with `docker compose -p grably-local --env-file backend/.env down`. This retains named database and media volumes.

## Run directly on your computer

Use Node.js 22.12 or later on the Node 22 line, npm, Git, MySQL 8.4, MongoDB 7 and Redis 7. Use the approved local Redis Docker setup if needed. Start the database services and create the application database and user in MySQL using an administrator session.

```sql
CREATE DATABASE IF NOT EXISTS grably;
CREATE USER 'grably'@'localhost' IDENTIFIED BY '<your local password>';
GRANT ALL PRIVILEGES ON grably.* TO 'grably'@'localhost';
```

Set the database settings in `backend/.env` to match your services and credentials. Keep the template’s loopback hosts and origins when using the default ports. The backend runs `database/schema.sql` and applies its migrations on startup. MongoDB collections and indexes initialise automatically. Redis is used for caching and expiry tracking.

```powershell
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run dev
```

In a second terminal, run `npm --prefix frontend run dev`, then open http://127.0.0.1:5173. Stop both terminals with Ctrl+C. To provision an authorised administrator, set private `ADMIN_EMAIL` and `ADMIN_PASSWORD` values before backend startup and sign in using the regular form. Use a dedicated admin email. Public registration cannot create administrators.

## Demonstration data

Read [backend/DEMO.md](backend/DEMO.md) for fixture accounts, ownership rules and cleanup. From the `backend` directory, use the explicit opt-in.

```powershell
$env:GRABLY_LOCAL_DEMO = 'true'
npm run demo:on
npm run demo:status
npm run demo:off
Remove-Item Env:GRABLY_LOCAL_DEMO
```

For Compose, run from the repository root with the same project and env file used to start it.

```powershell
docker compose -p grably-local --env-file backend/.env exec -T -e GRABLY_LOCAL_DEMO=true backend npm run demo:on
docker compose -p grably-local --env-file backend/.env exec -T -e GRABLY_LOCAL_DEMO=true backend npm run demo:status
docker compose -p grably-local --env-file backend/.env exec -T -e GRABLY_LOCAL_DEMO=true backend npm run demo:off
```

## Test and troubleshoot

```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
```

For the backend suite, provision separate MySQL and MongoDB databases named `grably_test` and an isolated Redis instance. The suite writes temporary accounts, listings and orders. Set these values in the current PowerShell process, replacing the example MySQL password and using the actual isolated test ports.

```powershell
$env:MYSQL_HOST = '127.0.0.1'
$env:MYSQL_PORT = '3306'
$env:MYSQL_DATABASE = 'grably_test'
$env:MYSQL_USER = 'grably_test'
$env:MYSQL_PASSWORD = '<isolated test database password>'
$env:MYSQL_SSL = 'false'
$env:MONGO_URI = 'mongodb://127.0.0.1:27177/grably_test'
$env:REDIS_URL = 'redis://127.0.0.1:16393/3'
$env:TEST_REDIS = 'true'
npm --prefix backend test
```

Create the test MySQL user with privileges scoped to `grably_test`. The MongoDB and Redis port examples assume dedicated services bound to those ports. See [.github/workflows/check.yml](.github/workflows/check.yml) for the service topology. Close the test terminal afterwards to clear its overrides.

| Symptom | Check |
|---|---|
| Vite reports port 5173 in use | Use the existing Grably server or stop the process you started. For Compose use a free `GRABLY_WEB_PORT` and make `PUBLIC_ORIGIN` match if you explicitly configure it. |
| MySQL access denied or unknown database | Check host, port, database, credentials and schema privileges. With a persistent Docker volume, MySQL initialises users only on its first boot. |
| Redis unavailable | Check the process or container and `REDIS_URL`. Restart the backend once Redis is healthy. Database fallback was verified locally. |
| Compose service fails to start | Run `docker compose -p grably-local --env-file backend/.env logs --tail 60` and check Docker Desktop. |
| Camera or location is unavailable | Use localhost or HTTPS and grant both permissions. Close other applications that hold the camera. |
| Demo command refuses the target | Check the local opt-in, loopback origin, matching Grably databases and that the process is outside production. |

## Team

| Member | Project responsibility |
|---|---|
| Manav Jain | Backend security, JWT and role checks, SQL workflows, request approval, pickup permissions and CI/container setup |
| Jasanpreet Kaur | Listings and data layer, camera uploads, MongoDB models, approximate location, expiry and impact aggregation |
| Piyush Mehta | React application, protected routes, marketplace and maps, chat, events and impact UI |

## Evaluation and verification

Local evaluation is the current goal. Cloud deployment is deferred. A project maintainer manually verified physical camera capture and publishing. Automated desktop camera checks used emulated media.

Local acceptance covered the production build, ESLint, Docker Compose and 18 backend regression checks. Targeted Atlas and Cloudinary checks also passed.

- [Synopsis, course compliance and acceptance evidence](docs/compliance.md)
- [Docker verification](docs/docker.md)
- [Deployment guide](docs/deployment.md)
- [Historical development audit](docs/archive/development-audit.md)
