# Load tests, December 2026 (hard drive)

Server: 8 CPUs, 16 GB of memory, a **hard drive**, Sysbox, Docker install. k6 ran on a second machine.
The numbers only hold for this size and this kind of drive.

- [report.html](report.html): 41 charts of all 61 tests. Download it and open it in a browser.
- `data.tar.gz`: everything recorded, a folder per test. Three of the folders (`073757`, `074414` and
  `074535`) are runs cut short by a lost connection. The server's address is replaced by `app-server`.
- `after-fixes.tar.gz`: one test repeated three times with the fixes below. `after0` is from before the
  disk check fix, `after1` and `after2` have everything.

```bash
mkdir -p loadtest/results && tar xzf data.tar.gz -C loadtest/results
python loadtest/scripts/report.py loadtest/results/*realistic*
python loadtest/scripts/charts.py loadtest/results report.html
```

## Results

With nobody else on the server: Node 1.8 s, Python 2.0 s, C 5.8 s, Docker with Postgres 24 s, a real
project grader (`cryoerp`) 24 s, page data 8 ms.

How long submissions waited to start grading, typical and longest:

| Students | 1 slot (old install default) | 4 / 2 / 1.5 CPU (recommended then) | 6 / 3 / 2 CPU |
| --- | --- | --- | --- |
| 40, the expected peak | 8.4 min, 11 min | 0 s, 16 s | 0 s, 15 s |
| 120 | 11.8 min, 21.6 min, not all graded | 4.7 min, 6.9 min | 4.2 min, 6.3 min |
| 600 | Not all graded | Not all graded | Not all graded |

- **The drive is the limit** for normal and Docker labs: about 90% busy with the CPU at 15%. From 4 to
  12 slots made little difference.
- **The CPU is the limit** for the project grader: 20 at once took 2.5 minutes with 4 slots and 1.9
  with 6.
- **The API process is the limit** for reading pages: about 1,200 people at once. A second process
  took it from about 380 to 700 requests a second.

## Errors, and what was done

| Seen | Cause | Result |
| --- | --- | --- |
| 53 failed requests (503), "too many clients already" | The load test's own recorder left database sessions open | Fixed in the recorder. Not an app problem |
| 34 "sandbox isn't running" while closing shells | It was running, but closing waited over a minute for Docker to remove the container | Fixed: closing no longer waits, and a slow answer says it's busy |
| Shells their teacher closed recorded as "container stopped" | The cleanup check ran while they were still closing | Fixed |
| 21 "Failed to remove grading container", 6.9 GB left on disk | Docker gave up on killing a container, and nothing tried again | Fixed: checked every 10 minutes |
| Docker runs failing on a very busy drive | The disk use check took over a minute, and that killed the run. Seen in a repeat test | Fixed: a slow check is skipped |
| "The Docker daemon did not start", with no reason | It had 60 seconds, and its log wasn't saved | Now 120 seconds, and the log is kept |
| "Could not publish runner concurrency update" | The first change after a restart was sent before Redis was connected, so it took up to a minute to apply | Fixed |
| Failed requests while the API restarts | Caddy gave up at once | Fixed: it waits up to 15 seconds |
| Duplicate `notification_sent` keys in the Postgres log | The app relied on that error to send an email only once | Fixed: it looks first |
| New installs start with one grading slot | A migration adds fixed settings | Fixed: they get the recommended limits |
| Requests timing out with 1,500 students at double speed | More than the drive can do | Not a bug. An SSD should help most |
| "Too many shells", "not graded yet" (409) | The limits working | Nothing to do |
| Redis's memory overcommit warning | A Linux default | Harmless at this size |

The test that showed most of these is 40 students with 14 Docker shells filling their memory:

| | Before | After (2 runs) |
| --- | --- | --- |
| Closing a shell | Over 60 s, all 14 timed out | Under 1 s typical, 3 s at most |
| Shells recorded with the right reason | 0 of 14 | 28 of 28 |
| Submissions graded | 43 of 43 | 93 of 93 |

Opening 14 of these shells at once still takes about 2 minutes. That's the drive.
