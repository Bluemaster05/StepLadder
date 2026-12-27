#!/usr/bin/env python3
"""Charts of every saved load test, as one HTML page: python charts.py results report.html

Tests are found by the end of their folder's name (…-sweep-gc4-cpu1.5). Charts whose tests
haven't run are left out. "No load" always comes from the baseline tests.
"""
import csv
import glob
import json
import os
import re
import sys

ROOT, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))


def pct(values, p):
    values = sorted(values)
    return values[min(len(values) - 1, int(len(values) * p))] if values else None


def mean(values):
    values = list(values)
    return sum(values) / len(values) if values else None


def rnd(value, digits=1):
    return None if value is None else round(value, digits)


class Run:
    def __init__(self, folder):
        self.folder = folder
        self.name = re.sub(r"^\d{4}-\d{6}-", "", os.path.basename(folder))
        self.settings = json.load(open(self.path("settings.json")))
        self.summary = json.load(open(self.path("summary.json")))["metrics"]
        self.timeline = self.lines("timeline.jsonl")
        self.host = self.lines("host.jsonl")
        self.runs = [r for r in self.table("grading-runs.csv")]
        self.done = [r for r in self.runs if r["run"] and r["status"] == "GRADED"]
        self.labs = [r for r in self.table("lab-runs.csv") if r["run"] and r["status"] == "GRADED"]
        self.dropped = sum(r["error_reason"] == "Load test ended" for r in self.runs)
        self.failed = sum(r["status"] == "ERROR" for r in self.runs) - self.dropped
        self.t0 = self.timeline[0]["t"]
        self.t1 = self.timeline[-1]["t"]
        self.loaded = [h for h in self.host if self.t0 <= h["t"] <= self.t1 + 5] or self.host

    def path(self, name):
        return os.path.join(self.folder, name)

    def lines(self, name):
        with open(self.path(name), encoding="utf8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def table(self, name):
        if not os.path.exists(self.path(name)):
            return []
        with open(self.path(name), encoding="utf8", newline="") as f:
            return list(csv.DictReader(f))

    def value(self, metric, stat):
        return self.summary.get(metric, {}).get("values", {}).get(stat)

    def minutes(self):
        """From the first submission to the last grade."""
        if not self.done:
            return None
        ends = [float(r["queued"]) + float(r["wait"]) + float(r["run"]) for r in self.done]
        return (max(ends) - min(float(r["queued"]) for r in self.done)) / 60

    def run_times(self, grader=None):
        return [float(r["run"]) for r in self.done if grader in (None, r["grader"])]

    def waits(self):
        return [float(r["wait"]) for r in self.done]

    def cpu(self, p=None):
        values = [100 - h["cpu"]["idle"] - h["cpu"]["iowait"] for h in self.loaded]
        return mean(values) if p is None else pct(values, p)

    def disk(self):
        return mean(min(100, h["disk"]["busy_ms"] / 10) for h in self.loaded)

    def least_free(self):
        return min(h["mem_avail_mb"] for h in self.loaded) / 1024

    def grader_memory(self):
        return max(h["graders"]["mem_mb"] for h in self.loaded) / 1024

    def over_time(self, source, get, buckets=70):
        """[minute, value] pairs, averaged so that a chart has at most `buckets` points."""
        rows = [(r["t"], get(r)) for r in source]
        rows = [(t, v) for t, v in rows if v is not None]
        if not rows:
            return []
        step = max(5, (rows[-1][0] - self.t0) / buckets)
        groups = {}
        for t, v in rows:
            if t >= self.t0:
                groups.setdefault(int((t - self.t0) // step), []).append(v)
        return [[round((k + 0.5) * step / 60, 2), round(mean(v), 1)] for k, v in sorted(groups.items())]


runs = {}
for folder in sorted(glob.glob(os.path.join(ROOT, "*"))):
    if os.path.exists(os.path.join(folder, "args")):
        run = Run(folder)
        runs[run.name] = run

GRADERS = {"js": "Node tests", "python": "Python tests", "compile": "C compile", "docker": "Docker + Postgres", "cryoerp": "CryoERP"}
noload = {}
for name in ("baseline", "baseline-cryoerp"):
    if name in runs:
        for g in GRADERS:
            times = runs[name].run_times(g)
            if times:
                noload[g] = pct(times, 0.5)
base = runs.get("baseline")
sections = []


def section(title, text, *charts):
    charts = [c for c in charts if c]
    if charts:
        sections.append({"title": title, "text": text, "charts": charts})


def lines(title, series, x, y, note="", refs=(), wide=False, points=False, log=False):
    series = [s for s in series if s["data"]]
    if series:
        return {"kind": "lines", "title": title, "note": note, "series": series, "x": x, "y": y, "refs": list(refs), "wide": wide, "points": points, "log": log}


def bars(title, groups, series, unit, note="", wide=False, refs=()):
    """groups: [label, [value per series]]"""
    groups = [g for g in groups if any(v is not None for v in g[1])]
    if groups:
        return {"kind": "bars", "title": title, "note": note, "groups": groups, "series": series, "unit": unit, "wide": wide, "refs": list(refs)}


# --- Slots -----------------------------------------------------------------------------------
def matching(pattern):
    found = [(re.fullmatch(pattern, n), r) for n, r in runs.items()]
    return [(m, r) for m, r in found if m]


sweep = {}
for m, r in matching(r"(sweep|repeat\d)-gc(\d+)-cpu1\.5"):
    sweep.setdefault(int(m[2]), []).append(r)
slots = sorted(sweep)
dots = [[s, rnd(r.minutes(), 2)] for s in slots for r in sweep[s]]
middle = [[s, rnd(pct([r.minutes() for r in sweep[s]], 0.5), 2)] for s in slots]
cryo = {int(m[1]): r for m, r in matching(r"cryoerp-gc(\d+)-cpu1\.5")}
section(
    "How many submissions to grade at once",
    "Everybody hands in at the same moment. Normal labs are held back by the hard drive, so slots past 4 change little. CryoERP is held back by the CPU, so it gains up to 6.",
    lines("Normal labs: minutes to grade 60 submissions", [{"name": "Typical", "color": 1, "data": middle}, {"name": "Each test", "color": 2, "data": dots, "dots": True}],
          "Grading slots", " min", "The two high dots at 6 and 8 didn't happen again in two repeats."),
    lines("CryoERP: minutes to grade a class of 20", [{"name": "CryoERP", "color": 1, "data": [[s, rnd(r.minutes(), 2)] for s, r in sorted(cryo.items())]}], "Grading slots", " min", "One test for each.", points=True),
    bars("Normal labs: what was busy", [["%d slots" % s, [rnd(mean(r.cpu() for r in sweep[s]), 0), rnd(mean(r.disk() for r in sweep[s]), 0)]] for s in slots], ["CPU", "Hard drive"], "%", "Average while the test ran."),
    bars("CryoERP: what was busy", [["%d slots" % s, [rnd(r.cpu(), 0), rnd(r.disk(), 0)]] for s, r in sorted(cryo.items())], ["CPU", "Hard drive"], "%", "Average while the test ran."),
)

charts = []
for g, label in GRADERS.items():
    source = {s: [r] for s, r in cryo.items()} if g == "cryoerp" else sweep
    data = [[s, rnd(pct([t for r in rs for t in r.run_times(g)], 0.5))] for s, rs in sorted(source.items())]
    worst = [[s, rnd(pct([t for r in rs for t in r.run_times(g)], 0.95))] for s, rs in sorted(source.items())]
    refs = [{"value": rnd(noload[g])}] if g in noload else []
    charts.append(lines(label, [{"name": "Typical", "color": 1, "data": data}, {"name": "Slowest 5%", "color": 2, "data": worst}], "Grading slots", " s", "No load: %s s." % rnd(noload[g]) if g in noload else "", refs=refs, points=True))
section("How long one submission takes to grade", "Time in the grader, not counting the wait in line. The gray line is the same grader on an idle server.", *charts)

cpu4 = {float(m[1]): r for m, r in matching(r"sweep-gc4-cpu([\d.]+)")}
cryocpu = {float(m[1]): r for m, r in matching(r"cryoerp-gc4-cpu([\d.]+)")}
section(
    "CPU limit for each grader",
    "With 4 grading slots. A limit under 1.5 slows CryoERP. The 2 and 3 CPU results for normal labs came while the drive was slow, so read them with care.",
    bars("Normal labs: minutes to grade 60", [["%g CPU" % c, [rnd(r.minutes(), 1)]] for c, r in sorted(cpu4.items())], ["Minutes"], " min"),
    bars("CryoERP: minutes to grade 20", [["%g CPU" % c, [rnd(r.minutes(), 1)]] for c, r in sorted(cryocpu.items())], ["Minutes"], " min"),
)

# --- Everybody at once -----------------------------------------------------------------------
SETS = [("defaults", "Fresh install (1 slot)"), ("recommended", "Recommended (4 slots)"), ("more", "Higher (6 slots)")]
SIZES = [("realistic", "40 students"), ("heavy", "120 students"), ("verylarge", "600 students")]
mix = {(size, s): runs.get("%s-%s" % (size, s)) for size, _ in SIZES for s, _ in SETS}
has = [(size, label) for size, label in SIZES if any(mix[size, s] for s, _ in SETS)]


def mixed(get):
    return [[label, [rnd(get(mix[size, s]), 2) if mix[size, s] else None for s, _ in SETS]] for size, label in has]


names = [label for _, label in SETS]
section(
    "Everybody at once",
    "Students reading, uploading and waiting for grades while professors grade, run playground tests and use shells. One class of 20 hands in only CryoERP. 40 students is your expected peak.",
    bars("Typical wait before grading starts", mixed(lambda r: pct(r.waits(), 0.5) / 60), names, " min", "No load: none. Submissions still waiting when the test ended aren't counted."),
    bars("Longest wait before grading starts", mixed(lambda r: max(r.waits()) / 60), names, " min", "No load: none."),
    bars("Submissions graded by the end", mixed(lambda r: 100 * len(r.done) / len(r.runs)), names, "%", "The queue got 15 minutes to empty after 10 minutes of class. At 40 students it got 25."),
    bars("Page data, slowest 5%", mixed(lambda r: r.value("http_req_duration{kind:api}", "p(95)")), names, " ms",
         "No load: %d ms." % base.value("http_req_duration{kind:api}", "p(95)") if base else ""),
    bars("Uploads, slowest 5%", mixed(lambda r: r.value("http_req_duration{kind:upload}", "p(95)")), names, " ms",
         "No load: %d ms." % base.value("http_req_duration{kind:upload}", "p(95)") if base else ""),
    *[lines("%s: submissions waiting in line" % label,
            [{"name": n, "color": i + 1, "data": mix[size, s].over_time(mix[size, s].host, lambda h: h.get("queues", {}).get("grading:wait"))} for i, (s, n) in enumerate(SETS) if mix[size, s]],
            "Minutes into the test", "", wide=True) for size, label in has],
)
section(
    "What the server was doing",
    "The same tests from the server's side.",
    bars("CPU, average", mixed(lambda r: r.cpu()), names, "%"),
    bars("Hard drive busy, average", mixed(lambda r: r.disk()), names, "%"),
    bars("Least free memory (of 16 GB)", mixed(lambda r: r.least_free()), names, " GB"),
    bars("Most memory used by graders and shells", mixed(lambda r: r.grader_memory()), names, " GB"),
)

# --- Playground and shells ---------------------------------------------------------------------
play = {int(m[1]): r for m, r in matching(r"playground-sc(\d+)")}
SHELLS = [("shells6-idle", "6 idle"), ("shells6-cpu", "6 at full CPU"), ("shells14-cpu", "14 at full CPU"), ("shells6-docker-memory", "6 filling memory"), ("shells14-docker-memory", "14 filling memory")]
shells = [(label, runs[n]) for n, label in SHELLS if n in runs]
first = [["No load", base]] if base else []
limit = runs.get("playground-limit")
section(
    "Playground and shells",
    "The shell tests ran while 40 students worked. Every shell was open for about 3 minutes. The ones filling memory also had Docker on.",
    bars("60 playground runs at once: typical wait", [["%d slot%s" % (s, "" if s == 1 else "s"), [rnd(r.value("playground_wait", "med") / 1000, 0)]] for s, r in sorted(play.items())], ["Wait"], " s", "No load: none. Six professors clicked Run 10 times each."),
    bars("One professor clicks Run 60 times", [["Accepted", [limit.value("playground_wait", "count")]], ["Refused", [limit.value("playground_refused", "count")]]] if limit else [], ["Runs"], "", "A lab can have 25 runs waiting. More are refused until some finish."),
    bars("Time to open a shell", [[label, [rnd(r.value("shell_start", "med") / 1000)]] for label, r in [*first, *shells]], ["Time"], " s"),
    bars("Typing lag in a shell, slowest 5%", [[label, [rnd(r.value("shell_typing_lag", "p(95)"), 0)]] for label, r in [*first, *shells]], ["Lag"], " ms"),
    bars("Professors who asked for a shell (14)", [[label, [r.value("shells_opened", "count"), 14 - r.value("shells_opened", "count")]] for label, r in shells], ["Got one", "Never got one"], "", "Refused with: Too many playground shells are open right now."),
    bars("Students meanwhile: longest wait for grading", [[label, [rnd(max(r.waits()), 0)]] for label, r in shells], ["Wait"], " s"),
)


# --- The website alone -------------------------------------------------------------------------
def by_users(run, get, source="timeline"):
    """Values while the number of people was steady, by that number."""
    steady = {}
    for i, row in enumerate(run.timeline[1:], 1):
        if row["vus"] == run.timeline[i - 1]["vus"] and row["vus"] >= 50:
            steady.setdefault(int(row["vus"]), []).append(row)
    out = []
    for users, rows in sorted(steady.items()):
        if len(rows) < 6:
            continue
        times = {r["t"] for r in rows}
        chosen = rows if source == "timeline" else [h for h in run.host if int(h["t"]) // 5 * 5 in times]
        out.append([users * 4, rnd(mean(v for v in map(get, chosen) if v is not None))])
    return out


browse, logins = runs.get("browse"), runs.get("logins")
if browse:
    section(
        "The website alone",
        "More and more people reading pages, with nobody handing in work. The simulated readers were four times faster than real people, so 200 of them stand for about 800.",
        lines("Page data response time", [{"name": "Typical", "color": 1, "data": by_users(browse, lambda r: r["api_p50"])}, {"name": "Slowest 5%", "color": 2, "data": by_users(browse, lambda r: r["api_p95"])}],
              "People reading at once", " ms", "No load: %d ms typical." % base.value("http_req_duration{kind:api}", "med") if base else "", points=True),
        lines("Requests answered a second", [{"name": "Requests", "color": 1, "data": by_users(browse, lambda r: r["rps"])}], "People reading at once", "", "It levels off near 380: more people only means more waiting.", points=True),
        lines("CPU cores used, of 8", [{"name": n, "color": i + 1, "data": by_users(browse, lambda h, c=c: h["containers"].get(c, {}).get("cpu"), "host")} for i, (c, n) in enumerate((("api", "API"), ("postgres", "Database"), ("client", "Web client")))],
              "People reading at once", "", "The API stops near 1.2 cores while the rest of the server is idle.", points=True),
        lines("Sign-in time as sign-ins speed up", [{"name": "Typical", "color": 1, "data": logins.over_time(logins.timeline, lambda r: r["login_p50"], 40)}], "Minutes into the test (5, 10, 20, 40, then 80 sign-ins a second)", " ms", "Fine at 20 a second. It can do about 45.") if logins else None,
    )
fixes = [("As it is now", "extra-api1"), ("30 connections", "extra-pool30"), ("No wait for drive", "extra-nosync"), ("Two API processes", "extra-api2")]
fixes = [(label, runs[n]) for label, n in fixes if n in runs]


def at_most(run, get):
    """The value with the most readers."""
    return by_users(run, get)[-1][1]


if len(fixes) > 1:
    section(
        "What limits the website",
        "The same 2,400 people reading, with one thing changed at a time: 30 database connections instead of 10, saves that don't wait for the hard drive, or a second copy of the API. Only the second copy helps: one can use little more than one CPU core.",
        bars("Page data, slowest 5%", [[label, [at_most(r, lambda t: t["api_p95"])]] for label, r in fixes], ["Time"], " ms"),
        bars("Requests answered a second", [[label, [at_most(r, lambda t: t["rps"])]] for label, r in fixes], ["Requests"], ""),
    )

# --- Breaking it -------------------------------------------------------------------------------
end = runs.get("break-everything")
if end:
    minute = "Minutes into the test"
    section(
        "Until it breaks",
        "Up to 1,500 students at twice normal speed, 14 professors, 14 shells filling memory and constant playground runs, with 8 grading slots.",
        lines("Students signed in", [{"name": "Students", "color": 1, "data": end.over_time(end.timeline, lambda r: r["vus"])}], minute, ""),
        lines("Page data response time", [{"name": "Typical", "color": 1, "data": end.over_time(end.timeline, lambda r: r["api_p50"])}, {"name": "Slowest 5%", "color": 2, "data": end.over_time(end.timeline, lambda r: r["api_p95"])}], minute, " ms"),
        lines("Submissions waiting in line", [{"name": "Waiting", "color": 1, "data": end.over_time(end.host, lambda h: h.get("queues", {}).get("grading:wait"))}], minute, ""),
        lines("Failed requests in 5 seconds", [{"name": "Failed", "color": 1, "data": end.over_time(end.timeline, lambda r: r["failed"])}], minute, ""),
        lines("CPU and hard drive", [{"name": "CPU", "color": 1, "data": end.over_time(end.host, lambda h: 100 - h["cpu"]["idle"] - h["cpu"]["iowait"])}, {"name": "Hard drive", "color": 2, "data": end.over_time(end.host, lambda h: min(100, h["disk"]["busy_ms"] / 10))}], minute, "%"),
        lines("Free memory", [{"name": "Free", "color": 1, "data": end.over_time(end.host, lambda h: h["mem_avail_mb"] / 1024)}], minute, " GB"),
    )

# --- Every test --------------------------------------------------------------------------------
table = []
for r in runs.values():
    if r.name.startswith("warmup") or r.name == "smoke":
        continue
    s, waits = r.settings, r.waits()
    ms = lambda kind: rnd(r.value("http_req_duration{kind:%s}" % kind, "p(95)"), 0) or None
    table.append([
        r.name, "%s / %s / %s / %s" % (s["grading_concurrency"], s["sandbox_concurrency"], s["grader_cpu_limit"], s["max_sandbox_sessions"]),
        len(r.done), r.failed, r.dropped, rnd(r.minutes()), rnd(pct(waits, 0.5), 0), rnd(max(waits), 0) if waits else None,
        ms("api"), ms("upload"), rnd(r.cpu(), 0), rnd(r.disk(), 0), rnd(r.least_free())])

page = open(os.path.join(HERE, "charts.html"), encoding="utf8").read()
data = json.dumps({"sections": sections, "table": table}, separators=(",", ":")).replace("</", "<\\/")
with open(OUT, "w", encoding="utf8") as f:
    f.write(page.replace("/*DATA*/null", data))
print("%d tests, %d charts, %d KB -> %s" % (len(table), sum(len(s["charts"]) for s in sections), os.path.getsize(OUT) // 1024, OUT))
