#!/usr/bin/env python3
"""k6's CSV samples -> one JSON line per 5 seconds: people, requests, response times, failures."""
import csv
import json
import sys
from collections import defaultdict

STEP = 5
KINDS = ("api", "page", "login", "upload")
buckets = defaultdict(lambda: {"ms": defaultdict(list), "requests": 0, "failed": 0, "vus": 0, "sent": 0, "graded": 0})


def percentile(values, p):
    values.sort()
    return round(values[min(len(values) - 1, int(len(values) * p))], 1) if values else None


with open(sys.argv[1], newline="") as f:
    for row in csv.DictReader(f):
        b = buckets[int(row["timestamp"]) // STEP * STEP]
        metric, value = row["metric_name"], float(row["metric_value"])
        if metric == "http_req_duration":
            tags = dict(t.split("=", 1) for t in (row.get("extra_tags") or "").split("&") if "=" in t)
            b["requests"] += 1
            b["ms"][tags.get("kind", "other")].append(value)
        elif metric == "failures":
            b["failed"] += value
        elif metric == "vus":
            b["vus"] = max(b["vus"], value)
        elif metric == "submissions_sent":
            b["sent"] += value
        elif metric == "submissions_graded":
            b["graded"] += value

with open(sys.argv[2], "w") as out:
    for t in sorted(buckets):
        b = buckets[t]
        row = {"t": t, "vus": b["vus"], "rps": b["requests"] / STEP, "failed": b["failed"], "sent": b["sent"], "graded": b["graded"]}
        for kind in KINDS:
            row[kind + "_p50"] = percentile(b["ms"][kind], 0.5)
            row[kind + "_p95"] = percentile(b["ms"][kind], 0.95)
        out.write(json.dumps(row) + "\n")
