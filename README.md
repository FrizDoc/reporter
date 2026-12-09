# Reporter

A small Node.js + PostgreSQL app that shows details of the Linux server it is hosted on
(hostname, OS, kernel, CPU, memory, disk, network, uptime). Each time a user requests the
details, their name and email plus the request metadata (IP, user agent, a JSON snapshot of
the server details) are saved in PostgreSQL.

## Setup (AWS RDS with IAM authentication)

The app connects to RDS PostgreSQL using IAM database authentication. Instead of a stored
password, `@aws-sdk/rds-signer` generates a short-lived auth token (valid 15 minutes) for
each new connection, signed with the AWS credentials of wherever the app runs.

1. **Enable IAM auth on the RDS instance** (Modify → Database authentication →
   "Password and IAM database authentication").

2. **Create the database user and grant it IAM login** (connect as the master user):

   ```sql
   CREATE USER reporter;
   GRANT rds_iam TO reporter;
   CREATE DATABASE reporter OWNER reporter;
   ```

3. **Allow the app's IAM role/user to connect** with a policy like:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": "rds-db:connect",
       "Resource": "arn:aws:rds-db:<region>:<account-id>:dbuser:<DbiResourceId>/reporter"
     }]
   }
   ```

   `DbiResourceId` is on the RDS instance's Configuration tab (starts with `db-`).
   Attach it to the EC2 instance role / ECS task role / EKS service account the app runs as.

4. **Download the RDS CA bundle** (IAM auth requires SSL):

   ```bash
   mkdir -p certs
   curl -o certs/global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
   ```

5. **Configure and run:**

   ```bash
   cp .env.example .env   # set PGHOST, AWS_REGION, etc.
   npm install
   npm start
   ```

AWS credentials are picked up from the default chain: env vars, `~/.aws` profile, or the
instance/task/pod role. Tables are created automatically on startup from `db/schema.sql`.

### Local development without AWS

Set `DB_AUTH=password` and `PGPASSWORD` in `.env` to use a normal local Postgres:

```bash
sudo -u postgres psql -c "CREATE USER reporter WITH PASSWORD 'reporter';"
sudo -u postgres psql -c "CREATE DATABASE reporter OWNER reporter;"
```

## API

| Method | Path                  | Description                                                     |
|--------|-----------------------|-----------------------------------------------------------------|
| POST   | `/api/server-details` | Body `{ "name": "...", "email": "..." }`. Saves user + request, returns server details |
| GET    | `/api/requests`       | Latest requests (`?limit=20`, max 100)                          |
| GET    | `/health`             | App and DB health                                               |

```bash
curl -X POST http://localhost:3000/api/server-details \
  -H 'Content-Type: application/json' \
  -d '{"name":"Bhaskar","email":"bhaskar@example.com"}'
```

## Database

- `users` — one row per email (name is updated on repeat requests)
- `server_requests` — one row per request: `user_id`, `ip_address`, `user_agent`, `server_snapshot` (JSONB), `requested_at`
