"""The first sections of a report that has an earlier round to compare with: what a faster drive
changed, and what holds the server back since. Used by charts.py.
"""
import re

from chartlib import GRADERS, bars, by_users, lines, mean, pct, rnd

DRIVES = ["Hard drive", "SSD"]
MINUTE = "Minutes into the test"


def matching(runs, pattern):
    """{number in the name: [tests]}"""
    found = {}
    for name, run in runs.items():
        m = re.fullmatch(pattern, name)
        if m:
            found.setdefault(float(m[1]), []).append(run)
    return dict(sorted(found.items()))


def typical(tests, get):
    values = [v for v in map(get, tests) if v is not None]
    return pct(values, 0.5) if values else None


def upload(run):
    return run.value("http_req_duration{kind:upload}", "p(95)")


def cpu(run):
    return mean(100 - h["cpu"]["idle"] - h["cpu"]["iowait"] for h in run.grading())


def drive(run):
    return mean(min(100, h["disk"]["busy_ms"] / 10) for h in run.grading())


def held_up(run, by):
    """How much of the time some work stood still, waiting for this."""
    return mean(h["psi"][by] for h in run.grading())


def drive_wait(run):
    """Milliseconds for one read or write, with its time in the drive's queue."""
    disks = [h["disk"] for h in run.grading()]
    return sum(d["wait_ms"] for d in disks) / max(1, sum(d["reads"] + d["writes"] for d in disks))


def waiting(run, name, color):
    return {"name": name, "color": color, "data": run.over_time(run.host, lambda h: h.get("queues", {}).get("grading:wait"))}


def add(section, old, new):
    both = lambda name: name in old and name in new
    pair = lambda name, get, digits=1: [rnd(get(r[name]), digits) if name in r else None for r in (old, new)]
    BURST = r"(?:sweep|repeat\d)-gc(\d+)-cpu1\.5"
    old60, new60 = matching(old, BURST), matching(new, BURST)
    minutes = lambda r: r.minutes()
    seconds = lambda r: r.minutes() * 60
    at6 = lambda get, digits=1: [rnd(typical(s[6], get), digits) for s in (old60, new60)]
    shell = lambda r: r.value("shell_start", "med") / 1000
    busiest = lambda r: by_users(r, lambda t: t["rps"])[-1][1]
    idle = lambda g: lambda r: pct(r.run_times(g), 0.5)

    # --- What it changed ---------------------------------------------------------------------
    faster = [
        ("60 students at once, 6 slots", at6(minutes, 3)),
        ("24 Docker labs at once, 8 slots", pair("docker-gc8", minutes, 3)),
        ("Opening 14 Docker shells", pair("shells14-docker-memory", shell, 3)),
        ("A Docker lab, idle server", pair("baseline", idle("docker"), 3)),
        ("A Node lab, idle server", pair("baseline", idle("js"), 3)),
        ("CryoERP class of 20, 6 slots", pair("cryoerp-gc6-cpu1.5", minutes, 3)),
        ("CryoERP, idle server", pair("baseline-cryoerp", idle("cryoerp"), 3)),
    ]
    times = [[label, [rnd(a / b, 1)]] for label, (a, b) in faster if a and b]
    if both("extra-api1"):
        a, b = pair("extra-api1", busiest)
        times.append(["Page requests a second", [rnd(b / a, 1)]])
    times.sort(key=lambda t: -t[1][0])
    CLASSES = [("realistic", "40 students"), ("heavy", "120 students"), ("verylarge", "600 students")]
    SETS = [("recommended", "4 slots"), ("more", "6 slots")]
    classes = [("%s, %s" % (label, slots), "%s-%s" % (size, s)) for size, label in CLASSES for s, slots in SETS]
    section(
        "What the SSD changed",
        "The same tests on the same server, before and after its storage moved from a hard drive to SSDs. The app also got the fixes from the first round in between. None of them make grading faster.",
        bars("How many times faster", times, ["Times faster"], "x", "1x is no change.", wide=True),
        lines("Minutes to grade 60 submissions", [
            {"name": name, "color": i + 1, "data": [[s, rnd(typical(t, minutes), 2)] for s, t in tests.items()]}
            for i, (name, tests) in enumerate(zip(DRIVES, (old60, new60)))], "Grading slots", " min", "Everybody hands in at once. The middle of 3 tests from 4 slots up, one test for 1 and 2.", points=True),
        bars("One submission on an idle server", [[label, pair("baseline-cryoerp" if g == "cryoerp" else "baseline", idle(g))] for g, label in GRADERS.items()], DRIVES, " s"),
        bars("Classes: typical wait before grading", [[label, pair(n, lambda r: pct(r.waits(), 0.5) / 60)] for label, n in classes], DRIVES, " min"),
        bars("Classes: longest wait before grading", [[label, pair(n, lambda r: max(r.waits()) / 60)] for label, n in classes], DRIVES, " min"),
        bars("Classes: submissions graded", [[label, pair(n, lambda r: len(r.done), 0)] for label, n in classes], DRIVES, "", "Faster grades mean students hand in again sooner, so the SSD also had more to do."),
        bars("Classes: uploads, slowest 5%", [[label, pair(n, upload, 0)] for label, n in classes], DRIVES, " ms"),
        bars("Time to open a playground shell", [[label, pair(n, shell)] for label, n in (
            ("6 idle", "shells6-idle"), ("14 at full CPU", "shells14-cpu"), ("6 with Docker", "shells6-docker-memory"), ("14 with Docker", "shells14-docker-memory"))], DRIVES, " s"),
        bars("One read or write, with its wait in line", [["60 at once", at6(drive_wait)], *[[label, pair(n, drive_wait)] for label, n in classes[2:]]], DRIVES, " ms"),
        *[lines("%s, 6 slots: submissions waiting in line" % label, [waiting(r["%s-more" % size], name, i + 1) for i, (name, r) in enumerate(zip(DRIVES, (old, new)))], MINUTE, "", wide=True)
          for size, label in CLASSES[1:] if both("%s-more" % size)],
    )

    # --- What limits it now --------------------------------------------------------------------
    BIG = r"(?:big|bigrepeat)-gc(\d+)-cpu1\.5"
    big = matching(new, BIG)
    by_cpu = {gc: matching(new, r"(?:big|bigrepeat)-gc%d-cpu([\d.]+)" % gc) for gc in (4, 6, 8)}
    rush1 = [r for n, r in new.items() if re.fullmatch(r"(?:sweep|repeat\d)-gc6-cpu1\.5", n)]
    rush2 = [r for n, r in new.items() if n in ("rush-api2", "rushrepeat-api2")]
    login = lambda r: r.value("http_req_duration{kind:login}", "p(95)")
    page = lambda r: r.value("http_req_duration{kind:api}", "p(95)")
    copies = [(n, new["extra-api%d" % n]) for n in (1, 2, 3, 4) if "extra-api%d" % n in new]
    most = lambda r, get: by_users(r, get)[-1][1]
    held = [("60 at once", old60.get(6, []), new60.get(6, [])), *[(label, [old[n]], [new[n]]) for label, n in (("120 students", "heavy-more"), ("600 students", "verylarge-more")) if both(n)]]
    section(
        "What limits grading now",
        "The CPU. While everybody hands in it reaches 100%, and work waits for it more than for the drive.",
        bars("Time some work stood still, waiting", [[("%s, %s" % (label, d)), [rnd(mean(held_up(r, by) for r in t), 0) for by in ("io", "cpu")]] for label, *tests in held for d, t in zip(("HDD", "SSD"), tests)],
             ["For the drive", "For the CPU"], "%", "With 6 slots. Graders stopped by their own CPU limit count as waiting for the CPU."),
        bars("CPU and drive while grading 60", [["%d slots, %s" % (s, d), [rnd(mean(get(r) for r in t[s]), 0) for get in (cpu, drive)]] for s in (4, 6, 12) for d, t in (("HDD", old60), ("SSD", new60)) if s in t],
             ["CPU", "Drive busy"], "%", "An SSD does many things at once, so 50% busy leaves more than half of its speed."),
        lines("Seconds to grade 150 submissions", [{"name": "SSD", "color": 2, "data": [[s, rnd(typical(t, seconds), 0)] for s, t in big.items()]}], "Grading slots", " s", "Two tests each. Past 8 slots there's little left to win.", points=True),
        bars("Seconds to grade 150, by CPU limit", [["%g CPU" % c, [rnd(typical(by_cpu[gc].get(c, []), seconds), 0) for gc in (4, 6, 8)]] for c in (1, 1.5, 2, 3)], ["4 slots", "6 slots", "8 slots"], " s", "For normal labs the limit matters little. It does for CryoERP, below."),
        lines("CPU and drive, 600 students with 6 slots", [
            {"name": "CPU", "color": 1, "data": new["verylarge-more"].over_time(new["verylarge-more"].host, lambda h: 100 - h["cpu"]["idle"] - h["cpu"]["iowait"])},
            {"name": "Drive busy", "color": 2, "data": new["verylarge-more"].over_time(new["verylarge-more"].host, lambda h: min(100, h["disk"]["busy_ms"] / 10))},
        ], MINUTE, "%", wide=True) if "verylarge-more" in new else None,
        bars("120 students: 4, 6 and 8 slots", [[label, [rnd(pct(new[n].waits(), 0.5), 0), rnd(max(new[n].waits()), 0)]] for label, n in (("4 slots", "heavy-recommended"), ("6 slots", "heavy-more"), ("8 slots", "heavy-gc8")) if n in new],
             ["Typical wait", "Longest wait"], " s"),
    )
    section(
        "What limits the website now",
        "Not the drive. Reading pages is as fast as before, because one API process uses little more than one CPU core. During a rush, uploads and pages also compete with graders for the CPU.",
        lines("60 at once: uploads, slowest 5%", [
            {"name": name, "color": i + 1, "data": [[s, rnd(typical(t, upload), 0)] for s, t in tests.items()]}
            for i, (name, tests) in enumerate(zip(DRIVES, (old60, new60)))], "Grading slots", " ms", "The cost of more slots: the CPU is busy just when the files arrive.", points=True),
        bars("60 at once, 6 slots: slowest 5%", [[label, [rnd(mean(get(r) for r in t), 0) for t in (rush1, rush2)]] for label, get in (("Uploads", upload), ("Sign-in", login), ("Page data", page))] if rush1 and rush2 else [],
             ["1 API process", "2 API processes"], " ms", "The average of %d and %d tests. They differ a lot from test to test, so take the gain as likely, not certain." % (len(rush1), len(rush2))),
        bars("2,400 people reading: requests a second", [["%d API process%s" % (n, "" if n == 1 else "es"), [most(r, lambda t: t["rps"])]] for n, r in copies], ["Requests"], "", "2,400 people don't ask for more than about 700 a second, so 3 and 4 could do more than this shows."),
        bars("2,400 people reading: page data, slowest 5%", [["%d API process%s" % (n, "" if n == 1 else "es"), [rnd(most(r, lambda t: t["api_p95"]), 0)]] for n, r in copies], ["Time"], " ms"),
    )
    if both("break-everything"):
        a, b = old["break-everything"], new["break-everything"]
        over = lambda title, get, source, unit: lines(title, [{"name": n, "color": i + 1, "data": r.over_time(getattr(r, source), get)} for i, (n, r) in enumerate(zip(DRIVES, (a, b)))], MINUTE, unit)
        section(
            "Until it breaks, before and after",
            "Up to 1,500 students at twice normal speed, 14 professors, 14 shells filling memory and constant playground runs, with 8 grading slots.",
            bars("Submissions", [["Graded", [len(r.done) for r in (a, b)]], ["Handed in", [len(r.runs) for r in (a, b)]]], DRIVES, ""),
            over("Submissions waiting in line", lambda h: h.get("queues", {}).get("grading:wait"), "host", ""),
            over("Page data, slowest 5%", lambda r: r["api_p95"] / 1000 if r["api_p95"] is not None else None, "timeline", " s"),
            over("Failed requests in 5 seconds", lambda r: r["failed"], "timeline", ""),
            over("CPU", lambda h: 100 - h["cpu"]["idle"] - h["cpu"]["iowait"], "host", "%"),
            over("Free memory", lambda h: h["mem_avail_mb"] / 1024, "host", " GB"),
        )
