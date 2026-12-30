#!/usr/bin/env python3
"""Sums up saved load tests: python report.py results/*heavy results/*realistic ..."""
import csv
import json
import os
import sys
from collections import Counter, defaultdict


def rows(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf8", newline="") as f:
        return [json.loads(line) for line in f if line.strip()] if path.endswith("jsonl") else list(csv.DictReader(f))


def pct(values, p):
    values = sorted(values)
    return values[min(len(values) - 1, int(len(values) * p))] if values else 0


def mean(values):
    values = list(values)
    return sum(values) / len(values) if values else 0


def report(folder):
    at = lambda name: os.path.join(folder, name)
    print("\n=== %s   (%s)" % (os.path.basename(folder.rstrip("/\\")), open(at("args")).read().strip()))
    s = json.load(open(at("settings.json")))
    print("limits: grading %s, playground %s, %s CPU, %s shells" % (s["grading_concurrency"], s["sandbox_concurrency"], s["grader_cpu_limit"], s["max_sandbox_sessions"]))

    summary = json.load(open(at("summary.json")))["metrics"]
    timeline = rows(at("timeline.jsonl"))
    val = lambda metric, stat: summary.get(metric, {}).get("values", {}).get(stat, 0) or 0
    print("requests: %d, peak %.0f/s, failed %d" % (val("http_reqs", "count"), max(t["rps"] for t in timeline), val("failures", "count")))
    for kind in ("page", "api", "login", "upload"):
        m = "http_req_duration{kind:%s}" % kind
        if val(m, "count"):
            print("  %-7s p50 %5.0f  p95 %6.0f  p99 %6.0f  max %6.0f ms" % (kind, val(m, "med"), val(m, "p(95)"), val(m, "p(99)"), val(m, "max")))

    for m in ("playground_wait", "playground_run", "shell_start", "shell_typing_lag"):
        if val(m, "count"):
            print("  %-17s n %4d  p50 %6.0f  p95 %6.0f  max %6.0f ms" % (m, val(m, "count"), val(m, "med"), val(m, "p(95)"), val(m, "max")))
    counts = {m: val(m, "count") for m in ("playground_refused", "playground_failed", "shells_opened", "shells_refused", "shells_lost", "terminals_refused")}
    if any(counts.values()):
        print("  " + ", ".join("%s %d" % c for c in counts.items()))
    runs = rows(at("grading-runs.csv"))
    if runs:
        done = [r for r in runs if r["run"]]
        first = min(float(r["queued"]) for r in runs)
        last = max(float(r["queued"]) + float(r["wait"]) + float(r["run"]) for r in done)
        print("graded: %d of %d in %.1f min = %.1f/min; %s" % (
            len(done), len(runs), (last - first) / 60, len(done) / (last - first) * 60, dict(Counter(r["status"] for r in runs))))
        by = defaultdict(list)
        for r in done:
            by[r["grader"]].append(r)
            by["(all)"].append(r)
        for g, items in sorted(by.items()):
            wait, run = [float(r["wait"]) for r in items], [float(r["run"]) for r in items]
            print("  %-8s n %4d  wait p50 %6.1f p95 %6.1f max %6.1f   run p50 %5.1f p95 %5.1f max %5.1f s" % (
                g, len(items), pct(wait, .5), pct(wait, .95), max(wait), pct(run, .5), pct(run, .95), max(run)))
        for (g, why), n in Counter((r["grader"], r["error_reason"]) for r in runs if r["error_reason"]).most_common(8):
            print("  ERROR %d x %s: %s" % (n, g, why[:120]))
    lab = [r for r in rows(at("lab-runs.csv")) if r["run"]]
    if lab:
        print("playground: %d runs, wait p95 %.1f max %.1f, run p50 %.1f s" % (
            len(lab), pct([float(r["wait"]) for r in lab], .95), max(float(r["wait"]) for r in lab), pct([float(r["run"]) for r in lab], .5)))

    host = rows(at("host.jsonl"))
    if host:
        # While there was load, without the quiet start and end
        first, last = timeline[0]["t"], timeline[-1]["t"]
        host = [h for h in host if first <= h["t"] <= last] or host
        busy = [100 - h["cpu"]["idle"] - h["cpu"]["iowait"] for h in host]
        print("host: CPU avg %.0f%% p95 %.0f%%, iowait p95 %.0f%%, steal max %.1f%%, load max %.0f, least free RAM %d MB, swap used max %d MB, OOM kills %d" % (
            mean(busy), pct(busy, .95), pct([h["cpu"]["iowait"] for h in host], .95), max(h["cpu"]["steal"] for h in host),
            max(h["load1"] for h in host), min(h["mem_avail_mb"] for h in host), max(h["swap_used_mb"] for h in host),
            host[-1]["oom_kills"] - host[0]["oom_kills"]))
        print("  disk: busy avg %.0f%% p95 %.0f%%, write avg %.1f MB/s; pressure p95 cpu %.0f mem %.0f io %.0f" % (
            mean(h["disk"]["busy_ms"] for h in host) / 10, pct([h["disk"]["busy_ms"] for h in host], .95) / 10,
            mean(h["disk"]["write_kb"] for h in host) / 1024, *(pct([h["psi"][k] for h in host], .95) for k in ("cpu", "memory", "io"))))
        names = sorted({n for h in host for n in h["containers"]})
        for n in names:
            c = [h["containers"][n] for h in host if n in h["containers"]]
            print("  %-9s cores avg %.2f p95 %.2f   RAM max %d MB" % (n, mean(x["cpu"] for x in c), pct([x["cpu"] for x in c], .95), max(x["mem_mb"] for x in c)))
        g = [h["graders"] for h in host]
        print("  graders   cores avg %.2f p95 %.2f   RAM max %d MB, most at once %d, throttled %.2f cores" % (
            mean(x["cpu"] for x in g), pct([x["cpu"] for x in g], .95), max(x["mem_mb"] for x in g), max(x["n"] for x in g), mean(x["throttled"] for x in g)))
        pg = [h["pg"] for h in host if h.get("pg")]
        q = [h["queues"] for h in host if "queues" in h]
        if pg:
            print("  postgres sessions: active max %d, total max %d, lock waits max %d" % (
                max(p["active"] for p in pg), max(p["active"] + p["idle"] + p["idle_tx"] for p in pg), max(p["lock_wait"] for p in pg)))
        if q:
            print("  queue: grading waiting max %d, playground waiting max %d, similarity waiting max %d" % tuple(
                max(x[k + ":wait"] for x in q) for k in ("grading", "lab-runs", "similarity")))
    print("slowest endpoints by total time:")
    for e in rows(at("endpoints.csv"))[:6]:
        print("  %-52s n %6s p50 %5s p95 %5s db p95 %5s q %s 5xx %s" % (e["endpoint"][:52], e["count"], e["p50"], e["p95"], e["db_p95"], e["queries"], e["errors"]))
    for e in rows(at("app-errors.csv"))[:6]:
        print("  LOG %s %s %s x%s: %s" % (e["source"], e["level"], e["context"], e["count"], e["message"][:140]))
    for name in ("service-errors.txt", "kernel.txt"):
        text = open(at(name), encoding="utf8", errors="replace").read().splitlines() if os.path.exists(at(name)) else []
        if text:
            print("  %s: %d lines, e.g. %s" % (name, len(text), text[-1][:180]))
    before, after = (open(at("containers-%s.txt" % w)).read() for w in ("before", "after"))
    if before != after:
        print("  CONTAINERS CHANGED:\n" + after)


for folder in sys.argv[1:]:
    report(folder)
