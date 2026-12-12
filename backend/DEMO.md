# Local demonstration data

The real-backend seeder is a permanent development utility. `demo:on` and `demo:off` call the existing add and remove implementations.

After activation, use Grably’s regular sign-in form. Demonstration sessions and workflows use the same backend APIs as other accounts.

## Local application

Run from `backend` in PowerShell. The opt-in lasts for the current terminal session.

```powershell
$env:GRABLY_LOCAL_DEMO = 'true'
npm run demo:on
npm run demo:status
npm run demo:off
```

The commands use the existing local database configuration. MySQL and MongoDB must use the same recognised Grably database name on loopback, such as `grably` or `grably_redis_test`. Production and non-local targets are rejected.

## Docker Compose

Run from the repository root. Choose an unused loopback port, and set the origin to match. Before running these commands, provide the required MySQL passwords and application secrets in a private Compose env file. `backend/.env` can be used for normal local Compose. Use a separate file with disposable credentials for verification.

```powershell
$env:GRABLY_WEB_PORT = '15173'
$env:PUBLIC_ORIGIN = 'http://127.0.0.1:15173,http://localhost:15173'
docker compose -p grably-demo --env-file backend/.env up -d --build --wait
docker compose -p grably-demo --env-file backend/.env exec -T -e GRABLY_LOCAL_DEMO=true backend npm run demo:on
docker compose -p grably-demo --env-file backend/.env exec -T -e GRABLY_LOCAL_DEMO=true backend npm run demo:status
docker compose -p grably-demo --env-file backend/.env exec -T -e GRABLY_LOCAL_DEMO=true backend npm run demo:off
docker compose -p grably-demo --env-file backend/.env down
```

The opt-in is passed to each command. Compose mode also checks the expected MySQL, MongoDB and Redis service hosts and loopback public origins. Browse the isolated app at `http://127.0.0.1:15173`. The final `down` retains named volumes.

| Synthetic account | Email |
|---|---|
| Donor/Seller | fakeuser1@example.com |
| Receiver/Buyer | fakeuser2@example.com |
| Food Relief NGO | fakeuser3@example.com |
| Event Organiser | fakeuser4@example.com |
| Animal Shelter NGO | fakeuser6@example.com |

All five use the synthetic local password defined in [seed-demo.js](seed-demo.js). Sign in with your separately provisioned local admin account for moderation. Browse fixtures on localhost and use **View synthetic demonstration totals** on the impact page.

Repeat **demo:on** to fill missing fixtures. Existing records keep their dates and changes. To refresh expired examples, stop other writers and run **demo:off** followed by **demo:on**. Cleanup checks ownership and refuses when demo users or records are linked to genuine activity. Older fixtures are registered only when the original synthetic identities and their seeded listing, event and request links can be confirmed.

The one-off local command `node --env-file-if-exists=.env seed-demo.js --retire-legacy-admin` removes the obsolete administrator only after checking its original fixture identity, password hash, notification and dependencies. Regular demo activation provisions only the five non-admin roles listed above.

Camera publishing still requires a capture. Seeded listings use labelled neutral placeholders.
