# Deployment

StepLadder runs on one Linux server with Docker. The server needs Docker and Git; Node, the
database and the web server all come in containers. Everything is in [`deploy/`](../deploy).

- [First install](#first-install)
- [Choosing the limits](#choosing-the-limits)
- [Before you open it to the internet](#before-you-open-it-to-the-internet)
- [Updating](#updating)
- [Changing the address](#changing-the-address)
- [Backups](#backups)
- [Going back to an older version](#going-back-to-an-older-version)
- [Moving from an install without Docker](#moving-from-an-install-without-docker)
- [Day to day](#day-to-day)
- [How it's kept separate from grading](#how-its-kept-separate-from-grading)

## First install

Plan for 4 GB of memory or more and 40 GB of free disk. The grader images alone take about 10 GB.

1. **Install Docker Engine** from [Docker's own packages](https://docs.docker.com/engine/install/).
   The Snap version doesn't work. Then keep graders with network access from reaching each other:
   put this in `/etc/docker/daemon.json` and run `sudo systemctl restart docker`.

   ```json
   { "icc": false }
   ```

2. **Install Sysbox**, if grader configs will use "Allow Docker". Follow
   [its package instructions](https://github.com/nestybox/sysbox/blob/master/docs/user-guide/install-package.md).
   Use Ubuntu 24.04 if you can: on 26.04 Sysbox 0.7.2 can't start containers
   ([issue 1005](https://github.com/nestybox/sysbox/issues/1005)).
   Do it now: its installer needs every container removed first. It must be **0.7.2 or newer**,
   which their instructions may not link to: take the package from
   [their releases](https://github.com/nestybox/sysbox/releases). In older ones a student's program
   can take over the server ([CVE-2026-138002](https://security-tracker.debian.org/tracker/CVE-2026-138002)),
   so `install.sh` and `update.sh` refuse to use them. Check the version, and that Docker knows it:

   ```bash
   sysbox-runc --version
   sudo docker info | grep -o sysbox-runc | head -1
   ```

3. **Get the code.**

   ```bash
   sudo git clone --branch main https://github.com/Bluemaster05/StepLadder.git /srv/stepladder/app
   cd /srv/stepladder/app/deploy
   ```

   `main` holds releases. Without `--branch main` you get `develop`, which is unreleased work.

4. **Run the setup** with the address people will open. It makes the folders, passwords and
   firewall rules, and writes the settings to `deploy/.env`.

   ```bash
   sudo ./install.sh https://10.0.0.5
   ```

5. **Check HTTPS.** Sign-in only works over HTTPS. `TLS_MODE` in `deploy/.env` picks where the
   certificate comes from:

   | `TLS_MODE` | Use it when |
   | --- | --- |
   | `internal` | The address is an IP. Browsers show a warning, and coding agents refuse to connect to the MCP server. Set automatically for an IP |
   | `auto` | It's a domain name and the internet can reach ports 80 and 443. The certificate is free and renews itself. Set automatically for a name |
   | `files` | It's a name only your network can reach. Ask IT for a certificate and save it as `deploy/certs/cert.pem` and `deploy/certs/key.pem` |

6. **Start it**, then create your account. The `-` makes it ask for the password, so it doesn't end
   up in the shell's history:

   ```bash
   sudo docker compose up -d --build
   sudo docker compose exec api node dist/src/scripts/create-admin.js you@example.edu - First Last
   ```

   The worker then downloads and builds the grader images, which can take a while. Submissions
   wait until theirs is ready.

7. Set the mail server on **Manage > Email**, then add your school's email domains on **Manage >
   Sign-up domains**. Until both are done, nobody can sign up: only those domains can, and people
   have to open the link in their verification email before they can log in. Add subdomains
   (`students.example.edu`) separately. Accounts an admin makes can have any email. With
   `NODE_ENV` other than `production`, none of this applies.

8. Check the **Platform limits** on the grader configs page. A new install starts with the ones
   recommended for its CPU and memory. An install from before December 2026 starts at one grading
   slot: use **Apply recommended**. See [Choosing the limits](#choosing-the-limits).

## Choosing the limits

The recommendation is a safe start. On an 8 CPU, 16 GB server these did as well or better in
the December 2026 load tests, on [a hard drive](../loadtest/reports/2026-12-27-hdd/README.md) and on
[an SSD](../loadtest/reports/2026-12-28-ssd/README.md):

| Limit | Recommended | Tested best |
| --- | --- | --- |
| Grading slots | 6 | 6 |
| Playground slots | 2 | 3 |
| CPU per grader | 1.5 | 2 |
| Open shells | 6 | 6 |

- **Use an SSD.** It graded a rush about 5 times faster. Graders with "Allow Docker" write a whole image
  per run, so on a hard drive more slots don't help.
- With an SSD, the CPU is the limit. More than 6 slots on 8 CPUs grade little faster, and uploads get
  slower while everybody hands in.
- Lower the slots if graders use much more than the default 512 MB each.

## Before you open it to the internet

- **Use a domain name** with `TLS_MODE=auto` or `files`. With `internal`, people learn to click
  through certificate warnings, and wouldn't notice a real one.
- **Look at who is an admin** on the Users page. If any data came from another install, delete the
  demo accounts (`@example.com`): their password is in this repo.
- **Protect `main` and the release tags** on GitHub, and update to releases. `update.sh` runs what it
  downloads as root, so whoever can push there controls the server.
- **Copy backups to another machine.** One on the same server is lost along with it.
- **Keep the server itself updated**: `sudo apt install unattended-upgrades`, and update Docker and
  Sysbox when they fix a security problem.

What the app limits by itself:

| What | Limit |
| --- | --- |
| Wrong passwords | Every 15 minutes: 10 for one account from one address, 300 from one address, 50 for one account |
| New accounts | 60 every 15 minutes from one address |
| Password reset emails | 30 every 15 minutes from one address |
| Submissions | 120 an hour for one person |

A whole class can share one address, so these are well above what a class needs. A browser that has
signed in to an account before has a limit of its own, so nobody can lock its owner out.

They count visitors by the address Caddy sees. Don't give the domain an AAAA (IPv6) record: Docker
would pass all IPv6 visitors on from one address. If you put another proxy in front of Caddy, everyone would
count as one visitor: see [`trusted_proxies`](https://caddyserver.com/docs/caddyfile/options#trusted-proxies)
in Caddy's docs.

## Updating

```bash
cd /srv/stepladder/app/deploy
sudo ./update.sh 0.1.5
```

It takes a backup, builds the new version, updates the database and restarts everything. A branch
name or commit works in place of a release. If the build or the database update fails, the old
version keeps running.

**When grading isolation arrives**: submissions only grade on steps whose grader has
passed the grader check. Steps from before wait, without using an attempt, and show **Needs
conversion** to their teachers. A grader that can't be
converted can keep grading if its teacher turns on **Run student code in the grader's container** for
the step, which lets students change their own scores. Try it on a staging server first, and have teachers convert the
graders in use (see [WritingGraders.md](WritingGraders.md#converting-a-grader)). Going back means
installing the version before it.

The site is down for a few seconds while it restarts. The worker first finishes the submission
it's grading, for up to 10 minutes. One that's cut off is graded again from the start.

## Changing the address

```bash
sudo ./install.sh https://stepladder.example.edu
sudo docker compose up -d --build
```

This picks `TLS_MODE=auto`. If the internet can't reach the server, change it to `files` in
`deploy/.env` before the second command.

## Backups

`sudo ./backup.sh` saves the database, uploads and settings to `/srv/stepladder/backups`, and keeps
the newest 7. Every update makes one. For a nightly backup, run `sudo crontab -e` and add:

```
0 3 * * * /srv/stepladder/app/deploy/backup.sh
```

A backup holds student work and passwords. Copy them to another machine, and keep them private.

To restore one:

```bash
sudo ./restore.sh /srv/stepladder/backups/2027-01-15-030000
```

## Going back to an older version

`sudo ./update.sh 0.1.4` works, but it doesn't undo database changes. That's fine if the newer
version only added to the database. If the old version doesn't work with it, restore the backup the
update made, which loses anything submitted since, then run the `update.sh` command that
`restore.sh` prints. Versions from before `deploy/` existed can't be run this way.

## Moving from an install without Docker

This moves everything: accounts, courses, submissions and files. It replaces what's on the new
server. If teachers only need their own courses and labs there, they can
[export and import them](CourseTransfer.md) instead.

Try this on a spare machine first.

1. Do the first install on the new server (or the same one: only ports 80 and 443 have to be
   free), but skip creating an account.
2. On the old install, stop the API, worker, sandbox and client. Then, in its `server/` folder:

   ```bash
   mkdir ~/move
   docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > ~/move/database.dump
   tar -C storage --exclude=./docker-images -czf ~/move/storage.tar.gz .
   grep '^JWT_SECRET=' .env > ~/move/env
   ```

   Use the folder in `STORAGE_DIR` instead of `storage` if the old `.env` sets it. If the old secret
   is the one that used to be in `.env.example`, `restore.sh` leaves it out: anyone could sign in as an
   admin with it. You'll then need to enter the mail password again on the Email page.
3. Copy `~/move` to the new server and run `sudo ./restore.sh ~/move` there.
4. Keep the old install, stopped, until you're sure.

## Day to day

Run these in `/srv/stepladder/app/deploy`:

| To | Run |
| --- | --- |
| See what's running | `sudo docker compose ps` |
| Follow the logs | `sudo docker compose logs -f api worker` |
| Restart one part | `sudo docker compose restart worker` |
| Apply a change to `.env` | `sudo docker compose up -d` |
| Stop everything | `sudo docker compose down` (never add `-v`: it deletes the database) |

Everything starts again by itself after a reboot.

## Deleting old submission files

The **Delete archived submission files** job runs daily and covers courses archived more than 365
days ago. Until you turn off its dry run it deletes nothing: its result on the Jobs page is how many
files it would delete, and their size. To change either, edit `deploy/.env` and apply it:

```sh
ARCHIVED_SUBMISSION_RETENTION_DAYS=365
ARCHIVED_SUBMISSION_DRY_RUN=false
```

Grades, feedback and written answers are kept, but a deleted file can't be downloaded or graded
again, even if the course is unarchived. Only a backup has it.

## How it's kept separate from grading

- Graders run in their own containers, next to the app rather than inside it. They share no network
  with the app.
- Only the worker and sandbox can use Docker, and neither can be reached from outside. **Access to
  Docker is as good as root on the server**, so never mount `docker.sock` into another service or
  publish a port for these two.
- Only Caddy is reachable from outside, on ports 80 and 443.
- The app's own containers run without root privileges, and the API and client can't change their
  own files.
- `firewall.sh` limits graders with network access, and image builds, to the public internet and
  DNS. They can't reach the server itself or your private network. If they need a package mirror on
  your network, add a rule where the script says.
- Graders still share the server's kernel and disk with the app. For stronger separation, move the
  worker and sandbox to their own machine.
