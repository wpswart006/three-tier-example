# Lunch Club

A team lunch poll in three containers. All you need is Docker with Docker Compose.

```sh
docker compose up --build -d --wait
```

Open [localhost:8169](http://localhost:8169). The first run downloads the images and installs the API dependencies inside Docker.

## Two-minute demo

1. Open the poll in two tabs. Enter a name and vote in one tab; the other updates every two seconds. Names must be non-empty, and each name can vote only once (case-insensitively).
2. Run `docker compose ps` to show the three containers. Only the web server publishes a host port.
3. Show the saved counts directly in PostgreSQL.

   ```sh
   docker compose exec db psql -U lunch -c 'SELECT * FROM choices ORDER BY name'
   ```

4. Remove the containers and bring them back.

   ```sh
   docker compose down
   docker compose up -d --wait
   ```

5. Reload the page. The votes survived because Docker kept the named volume. Click **Close poll** and confirm to end voting and reveal the final results. Click an option to show or hide its voter names. The closed state also survives reloads.
6. Click **Reset poll** and confirm to clear the counts and voter names and open a new poll for the next audience.

## How a vote travels

| Service | Role |
| --- | --- |
| web | Nginx serves the page on localhost:8169 and forwards requests under `/api/` to `api:3000`. |
| api | Node.js validates voter names and records each vote and voter in one transaction, then returns the latest totals. Closing the poll locks it against further votes; resetting opens a new poll. |
| db | PostgreSQL stores the counts, case-insensitive voter names and choices, and open/closed state in the `votes` volume. Voter names are returned with results only after the poll closes. |

Compose provides the internal service names and waits for the database and API health checks during startup.

## Integration test

With the app running, execute `npm test` from `api`. The test resets the poll, so do not run it against data you want to keep. Set `POLL_API_URL` to test a different API base URL (default: `http://127.0.0.1:8169/api`).

## Cleanup

Run `docker compose down` to stop and remove the containers while keeping the data. Use `docker compose down -v` only if you also want to delete the database volume.

This is a local demo with a fixed database password. Anyone who can access the poll can vote, close it, and reset it.
