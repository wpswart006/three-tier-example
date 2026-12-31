# Lunch Club

A team lunch poll in three containers. All you need is Docker with Docker Compose.

```sh
docker compose up --build -d --wait
```

Open [localhost:8080](http://localhost:8080). The first run downloads the images and installs the API dependencies inside Docker.

## Two-minute demo

1. Open the poll in two tabs. Vote a few times in one tab. The other updates every two seconds. Each click counts, so one person can demonstrate the whole poll.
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

5. Reload the page. The votes survived because Docker kept the named volume. Click **Reset poll** and confirm to clear the counts for the next audience.

## How a vote travels

| Service | Role |
| --- | --- |
| web | Nginx serves the page on localhost:8080 and forwards requests under `/api/` to `api:3000`. |
| api | Node.js increments the chosen count in a single SQL statement and returns the latest totals. |
| db | PostgreSQL stores the counts in the `votes` volume. |

Compose provides the internal service names and waits for the database and API health checks during startup.

## Cleanup

Run `docker compose down` to stop and remove the containers while keeping the data. Use `docker compose down -v` only if you also want to delete the database volume.

This is a local demo with a fixed database password. Anyone who can access the poll can vote and reset it.
