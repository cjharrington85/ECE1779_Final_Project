# ECE1779_Final_Project
Cameron Harding, Wentao Yang, Orin Chowdhury, Ishmam Ahmed

## Database

PostgreSQL schema: [db/init/001_schema.sql](db/init/001_schema.sql). It is loaded automatically the first time the `db` container starts with an empty data directory.

### Tables

| Table | Purpose | Key columns |
|---|---|---|
| `users` | Accounts and credentials | `id`, `email`, `username`, `password_hash` (email and username are unique, case-insensitive) |
| `teams` | Groups of users | `id`, `name`, `created_by` |
| `team_members` | Links users to teams and defines access | `team_id`, `user_id`, `role` (`admin` or `member`); primary key is `(team_id, user_id)` |
| `projects` | Belong to one team | `id`, `team_id`, `name`, `description` |
| `tasks` | Work items within a project | `id`, `project_id`, `title`, `description`, `status`, `priority`, `assignee_id`, `created_by`, `due_date`, `created_at`, `updated_at`, `search` |

```
users --< team_members >-- teams --< projects --< tasks >-- users (assignee)
```

### Access control

Roles are per team, stored in `team_members.role`, not on the user. The same user can be an admin in one team and a member in another. The API must check membership before any read or write.

- `admin`: manage members, create and delete projects, full task write access.
- `member`: read everything in the team, create and update tasks.

### Enums

- `task_status`: `todo`, `in_progress`, `done`
- `task_priority`: `low`, `medium`, `high`, `urgent`
- `team_role`: `admin`, `member`

### Behavior to know about

- **Deletes:** deleting a team removes its members, projects, and tasks. Deleting a project removes its tasks. Deleting a user keeps their tasks and clears `assignee_id` and `created_by`.
- **Search:** `tasks.search` is a generated full-text column (title and description). Query it with `search @@ plainto_tsquery('english', 'keyword')`. Assignee and status filters are indexed.
- **`updated_at`:** set automatically by a trigger on every task update.
- **Real-time events:** every task insert, update, or delete sends a `NOTIFY` on the `task_events` channel with payload `{"op": "INSERT|UPDATE|DELETE", "task_id", "project_id", "team_id"}`. Each API replica should `LISTEN task_events` and forward events to its own WebSocket clients. The payload contains IDs only; fetch the task row if the full data is needed.

### Local development

```
echo devpassword > secrets/db_password.txt
docker compose up -d db
docker compose --profile seed run --rm seed   # optional sample data (dev only)
```

Schema changes only apply on a fresh data directory. To re-run the schema locally, run `docker compose down -v` first (this deletes local data).

### Backups

Implemented in [backup/](backup/) and run as the `backup` service in [docker-stack.yml](docker-stack.yml).

- **Schedule:** daily at 03:00 UTC (override with `BACKUP_CRON`). Each run does `pg_dump -Fc`, checks the archive with `pg_restore --list`, and uploads it to the `ece1779-task-db-backups` DigitalOcean Spaces bucket under `backups/`.
- **Retention:** backups older than 14 days are deleted (`BACKUP_RETENTION_DAYS`).
- **Credentials:** the database password and Spaces key/secret are Docker secrets. They are never committed (`secrets/` is git-ignored).
- **Restore:** `restore.sh [backup-file]` restores the latest or a named backup. It drops and recreates existing objects. To rehearse safely, restore into a scratch database (set `PGDATABASE=restore_test`) instead of the live one.
- **Status:** a backup and a restore into a scratch database have been tested on the manager. The first scheduled run and a real retention deletion have not yet been observed.

One-off backup or restore on the manager (the `backup` image is built locally there):

```
docker run --rm --network taskapp-db_backend -v /root/taskapp/secrets:/run/secrets:ro \
  -e PGHOST=db -e PGUSER=taskapp -e PGDATABASE=taskapp -e PGPASSWORD_FILE=/run/secrets/db_password.txt \
  -e SPACES_KEY_FILE=/run/secrets/spaces_key.txt -e SPACES_SECRET_FILE=/run/secrets/spaces_secret.txt \
  -e SPACES_BUCKET=ece1779-task-db-backups -e SPACES_ENDPOINT=https://tor1.digitaloceanspaces.com \
  taskapp-backup:latest now                      # add: --entrypoint restore.sh   to restore
```

## Deployment (DigitalOcean, Docker Swarm)

Two Droplets form the swarm: `ece1779-swarm-manager` (159.89.114.78) and `ece1779-swarm-worker` (138.197.156.189).

The database stack is [docker-stack.yml](docker-stack.yml), deployed as `taskapp-db`:

- **`db`:** PostgreSQL 16, one replica, pinned to the manager (`node.role == manager`) because the Block Storage Volume is attached only there. Data is bind-mounted from `/mnt/volume_tor1_1794236977286/postgres-data`. The volume is mounted through `/etc/fstab` (UUID, `nofail`) so it survives reboots. The schema is loaded from a Swarm config on first start only.
- **`backup`:** see Backups above.
- **Network:** both services use the `taskapp-db_backend` overlay network. No ports are published, so Postgres is reachable only from services on that network. API services should join it (it is `attachable`).
- **Restart policy:** `condition: any`. Postgres exits 0 on a clean shutdown, which `on-failure` would not restart.

Deploy or update from the manager, in `/root/taskapp` (contains `docker-stack.yml`, `db/init/`, `backup/` and `secrets/`):

```
docker build -t taskapp-backup:latest ./backup       # only when backup/ changes
docker stack deploy -c docker-stack.yml taskapp-db
```

Required files in `secrets/` on the manager: `db_password.txt`, `spaces_key.txt`, `spaces_secret.txt`. Docker secrets are immutable: to rotate one, remove the stack, update the file, and redeploy.

Verified: data survives removing and redeploying the service and rebooting the manager, and the database restarts on its own.

## Real-time task updates (WebSocket)

Run `npm ci` in `server`, configure `server/.env` from `.env.example` (including
`JWT_SECRET`), then run `node src/index.js` from `server`. HTTP and WebSocket
connections share `PORT` (default `3000`). Each API replica uses its own PostgreSQL
`LISTEN task_events` connection, so task changes reach clients on every replica.
The existing REST APIs and database triggers are unchanged.

Connect to `ws://localhost:3000` (use `wss://` behind HTTPS), then send these JSON
messages in order, waiting for each acknowledgement:

```json
{"type":"auth","token":"<JWT returned by login>"}
{"type":"subscribe","project_id":"1"}
```

The server replies with `{"type":"authenticated"}` and
`{"type":"subscribed","project_id":"1"}`. Only current members of the project's
team may subscribe. Each connection subscribes to one project; subscribing again
replaces the subscription. Send `{"type":"unsubscribe"}` to stop updates.
Errors use `{"type":"error","error":"..."}`.

Task changes arrive in the database event format:

```json
{"op":"UPDATE","task_id":12,"project_id":1,"team_id":1}
```

`op` is `INSERT`, `UPDATE`, or `DELETE`. Refetch the task or project task list
through the REST API to update the UI. Deleted tasks should be removed locally.
Expired tokens and removed team members no longer receive events.

Notifications are live only: after reconnecting, authenticate, subscribe, and
refetch the task list to recover changes missed during disconnection. If the
PostgreSQL listener fails, the server exits and connected sockets are closed;
the deployment's process supervisor should restart it.

## Web UI

A dependency-free web UI lives in [server/public/](server/public/) and is served by the API itself (`express.static`), so it shares the origin, TLS and WebSocket proxy with the API. There is no build step; the only external asset is Pico.css from a CDN.

- **Log in / register** through the existing `/api/auth` routes. The JWT is kept in `sessionStorage`.
- **Tasks:** pick a team and project, add tasks, change status. The page opens a WebSocket (`auth`, then `subscribe`) and shows a toast and refreshes the list on every task event. It reconnects with backoff and refetches after reconnecting, because events are not replayed.
- **Team data (admins only):** a read-only, paginated viewer for `team_members`, `users` (members of the team, no password hash), `projects` and `tasks`. It uses `GET /api/admin/teams/:teamId/tables[/:name]`, which requires the caller to be an admin of that team, uses fixed whitelisted queries, and filters everything by team. Admins never see other teams' data.
- **Assigning tasks:** every task row and the new-task form have an assignee dropdown listing the team's members (or "Unassigned"). The API already validated that assignees belong to the team.
- **Members tab:** every team member can see the member list. Team admins and site admins can change roles and add members **by email** (`POST /api/teams/:teamId/members` accepts `{"email"}` as well as `{"userId"}`). Site admins also get a picker of all users.
- **Projects and tasks:** projects show their description (and can be created with one). Task lists have a keyword search (whole words, uses the API's full-text `?keyword=`), and team admins can delete tasks.
- **Delete account:** the header has a "Delete account" button. It asks for a confirmation and the user's password (checked through the login endpoint) before calling `DELETE /api/users/me`. Team admins are told to delete their teams first (the API refuses with 409), and site admin accounts cannot be deleted this way.
- `GET /api/projects?team_id=` lists a team's projects for any team member (added for the UI).

Run `node src/index.js` from `server` and open `http://localhost:3000/`.

### Site admins

Site admins are ordinary user accounts that are **configured by the deployment, not stored in the schema** (no extra column, no migration). The admin emails come from `SITE_ADMIN_ACCOUNTS` (and optionally a single `SITE_ADMIN_EMAIL`): entries separated by commas or newlines, each `email` or `username:email`.

- **Creation:** on startup the API creates any configured account that does not exist, using `SITE_ADMIN_PASSWORD` as the initial password (at least 12 characters). Existing accounts keep their password, so an admin who changed theirs is not locked out by a restart. Set `SITE_ADMIN_RESET_PASSWORD=true` for one startup to reset everyone to the initial password (for example after a lockout).
- **Registration:** emails are unique, so once the accounts exist nobody can register an admin address. If the password is missing, accounts are not created and a warning is logged (until then anyone could register those addresses).
- **Changing the password:** every user, admins included, can change their own password in the UI ("Change password") or with `PATCH /api/users/me/password` and `{"currentPassword","newPassword"}`. It needs the current password; the minimum is 8 characters, or 12 for site admins. Existing login tokens stay valid until they expire (1 hour).
- **Powers:** list every team and user (`/api/site-admin/teams`, `/api/site-admin/users`), and view members, add members, and change roles in any team without belonging to it, using the same `/api/teams/:teamId/members` routes. The last-admin protection still applies.

Swarm setup (once, on the manager), then redeploy `taskapp-app`. Nothing below is committed. Share the initial password with the admins privately and have each of them change it at first login:

```
# initial password for newly created admin accounts
openssl rand -base64 18 | docker secret create taskapp-app_site_admin_password -

# one "username:email" per line
printf '%s\n' 'alice:alice@example.com' 'bob:bob@example.com' | docker config create taskapp-app_site_admin_accounts -
```

Docker configs and secrets are immutable. To add an admin later, create a new config under a new name (for example `..._v2`), point the stack file at it, and redeploy. Local development: `SITE_ADMIN_ACCOUNTS=you:you@dev.local SITE_ADMIN_PASSWORD=... node src/index.js`.

Caveat: admins are recognized by email, so avoid changing a site admin's email through the profile API.
