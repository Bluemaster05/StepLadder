"""What charts.py and compare.py share: reading a saved test, and describing a chart."""
import csv
import glob
import json
import os
import re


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

    def grading(self):
        """What the server recorded from the first submission to the last grade."""
        start = min(float(r["queued"]) for r in self.done)
        return [h for h in self.host if start <= h["t"] <= start + self.minutes() * 60]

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


def load(root):
    """Every finished test in a folder, by the end of its folder's name (sweep-gc4-cpu1.5)."""
    runs = {}
    for folder in sorted(glob.glob(os.path.join(root, "*"))):
        if os.path.exists(os.path.join(folder, "args")):
            run = Run(folder)
            runs[run.name] = run
    return runs


GRADERS = {"js": "Node tests", "python": "Python tests", "compile": "C compile", "docker": "Docker + Postgres", "cryoerp": "CryoERP"}


def lines(title, series, x, y, note="", refs=(), wide=False, points=False, log=False):
    series = [s for s in series if s["data"]]
    if series:
        return {"kind": "lines", "title": title, "note": note, "series": series, "x": x, "y": y, "refs": list(refs), "wide": wide, "points": points, "log": log}


def bars(title, groups, series, unit, note="", wide=False, refs=()):
    """groups: [label, [value per series]]"""
    groups = [g for g in groups if any(v is not None for v in g[1])]
    if groups:
        return {"kind": "bars", "title": title, "note": note, "groups": groups, "series": series, "unit": unit, "wide": wide, "refs": list(refs)}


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
