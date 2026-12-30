# Load tests

k6 tests that act like classes using StepLadder: signing in, reading pages, handing in work,
watching it get graded, and professors grading and running playground samples. They are for a
**spare server set up like production**, never production itself: they add thousands of accounts
with the password `password`.

Two machines are needed. The app server gets a normal install ([Deployment.md](../docs/Deployment.md)),
with Sysbox. The other one runs k6, so that k6's own work doesn't slow the app down.

Results worth keeping are in [reports/](reports): [December 2026, on a hard drive](reports/2026-12-27-hdd/README.md)
and [the same on an SSD](reports/2026-12-28-ssd/README.md).

## Setting up

On the app server, in `/srv/stepladder/app/deploy`:

```bash
sudo cp ../loadtest/compose.override.yaml .     # query statistics in Postgres
echo RATE_LIMITS=off | sudo tee -a .env          # k6 sends everything from one address; never on a public server
sudo docker compose up -d --build
M="-v /srv/stepladder/storage:/srv/stepladder/storage -v $PWD/../server/seed-data:/app/seed-data:ro -v $PWD/../loadtest:/app/loadtest:ro"
sudo docker compose run --rm -e SEED_PROFILE=large $M migrate node_modules/.bin/mikro-orm seeder:run
sudo docker compose run --rm -e LOADTEST_DIR=/app/loadtest $M migrate node_modules/.bin/mikro-orm seeder:run --class=LoadTestSeeder
sudo docker compose exec postgres psql -U stepladder -c 'create extension if not exists pg_stat_statements'
```

The k6 machine needs `k6`, `jq`, `python3` and `zip`, this repo's `loadtest/` in `~/lt`, and the
zips students upload in `~/lt/loadtest/build`: `js`, `python`, `compile`, `docker` (from
`server/seed-data/submissions` and `submissions/`) and `js-big`, the first with a 5 MB file added.

## Running

From your own machine, with an ssh config that names the hosts `app` and `k6`:

```bash
export SSH_CONFIG=~/.ssh/loadtest RESULTS=loadtest/results BASE_URL=https://10.0.0.5
GC=4 SC=2 CPU=1.5 bash loadtest/scripts/run.sh realistic TEST=class STUDENTS=40 PROFESSORS=2
python loadtest/scripts/report.py loadtest/results/*realistic
python loadtest/scripts/charts.py loadtest/results loadtest/results/report.html
```

`charts.py` takes a third folder with an earlier round of the same tests, and then starts with what changed.

`GC`, `SC` and `CPU` are the grading concurrency, playground concurrency and CPU limit on the
Platform limits page. Each run waits for the grading queue to empty before and after.

| `TEST` | What it does | Settings |
| --- | --- | --- |
| `baseline` | One person at a time on an idle server. Run it first: the other results are compared with it | `REPEATS`, `THINK` |
| `class` | Students work on a lab at a human pace, professors watch and grade | `STUDENTS`, `PROFESSORS`, `RAMP`, `HOLD`, `SUBMIT` (chance to hand in, per round of about 1.5 minutes) |
| `batch` | Everybody hands in at once, then waits: how fast grading goes | `STUDENTS`, `GRADER` (one kind only) |
| `browse` | More and more people reading pages | `STAGES=100,200,400`, `STAGE_HOLD` |
| `playground` | Professors only, with `RUNNERS` and `SHELL_USERS` below | |
| `logins` | More and more sign-ins a second | `STAGES=5,10,20` |

`RUNNERS` (professors who click Run `CLICKS` times) and `SHELL_USERS` (professors who open a shell and
run `SHELL_WORK`: `idle`, `cpu` or `memory`) can be added to any test, so everything happens at once.
`SHELLS` before the command sets how many shells may be open.

`THINK=0.25` makes everyone four times faster than real people. `VERBOSE=1` prints failures.

## What is measured

- `timeline.jsonl`, `summary.json`: response times and failures as users see them
- `host.jsonl`: CPU, memory, disk, each container, Postgres sessions and queues, every 2 seconds
- `grading-runs.csv`, `lab-runs.csv`: how long each run waited and took, and why any failed
- `endpoints.csv`, `queries.csv`: the slowest endpoints and database queries
- `app-errors.csv`, `service-errors.txt`, `kernel.txt`: errors, and anything killed for memory

## The graders

Handed in as 35% `js`, 35% `python`, 15% `compile` and 15% `docker`:

| Grader | Work |
| --- | --- |
| `js`, `python` | Short unit tests |
| `compile` | Several seconds of gcc on two processes |
| `docker` | Starts Postgres in the run's own Docker (Sysbox), loads a schema, checks a query |

`js` and `python` run the submission in a container of its own, so each run is two containers. The
other two haven't passed the grader check and use one (see
[docs/GradingIsolation.md](../docs/GradingIsolation.md)). The December 2026 reports used
one container for all four, so don't compare their grading times with newer runs.

A real grader can be tested too: put its `config.json`, `grader.zip` and the submissions
`correct.zip`, `partial.zip` and `hang.zip` in `build/<name>`, run `scripts/add-grader.sh` on the
k6 machine (with `BASE_URL` set), and use `GRADER=<name>`, or `HEAVY=20` for a class that only hands in that one.
