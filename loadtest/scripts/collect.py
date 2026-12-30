#!/usr/bin/env python3
"""Samples the app server during a load test, as root: the host's CPU, memory and disk, each
container, Postgres sessions and the grading queues. It reads /proc and cgroup files directly,
because `docker stats` is itself heavy on a busy host.

    sudo python3 collect.py <output.jsonl>     (stop it with SIGTERM or Ctrl-C)
"""
import glob
import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time

DEPLOY = "/srv/stepladder/app/deploy"
EVERY = 2.0
running = True


def stop(*_):
    global running
    running = False


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)


def read(path):
    try:
        with open(path) as f:
            return f.read()
    except OSError:
        return ""


def sh(*args):
    return subprocess.run(args, capture_output=True, text=True).stdout.strip()


def services():
    """cgroup folder name -> service, and the address of Redis. Containers can restart."""
    found, redis = {}, None
    ids = sh("docker", "ps", "-q", "--no-trunc", "--filter", "label=com.docker.compose.project=stepladder").split()
    if ids:
        for c in json.loads(sh("docker", "inspect", *ids) or "[]"):
            name = c["Config"]["Labels"]["com.docker.compose.service"]
            found["docker-%s.scope" % c["Id"]] = name
            if name == "redis":
                redis = [n["IPAddress"] for n in c["NetworkSettings"]["Networks"].values()][0]
    return found, redis


env = dict(line.split("=", 1) for line in read(DEPLOY + "/.env").splitlines() if "=" in line and line[0] != "#")


class Redis:
    sock = None
    file = None

    def call(self, host, commands):
        if not host:
            return None
        try:
            if not self.sock:
                self.sock = socket.create_connection((host, 6379), 2)
                self.file = self.sock.makefile("rb")
                self.one("AUTH", env["REDIS_PASSWORD"])
            return [self.one(*c) for c in commands]
        except (OSError, ValueError):
            self.sock = None
            return None

    def one(self, *args):
        parts = [b"*%d\r\n" % len(args)] + [b"$%d\r\n%s\r\n" % (len(a), a.encode()) for a in args]
        self.sock.sendall(b"".join(parts))
        line = self.file.readline().decode().strip()
        return int(line[1:]) if line[:1] == ":" else line


# One long-lived psql, so a sample doesn't start a process
PG_SQL = r"""select json_build_object(
 'active', count(*) filter (where state='active'),
 'idle', count(*) filter (where state='idle'),
 'idle_tx', count(*) filter (where state like 'idle in%'),
 'lock_wait', count(*) filter (where wait_event_type='Lock'),
 'io_wait', count(*) filter (where wait_event_type='IO' and state='active'),
 'lwlock_wait', count(*) filter (where wait_event_type='LWLock' and state='active'),
 'commits', (select xact_commit from pg_stat_database where datname='stepladder'),
 'blks_read', (select blks_read from pg_stat_database where datname='stepladder'),
 'blks_hit', (select blks_hit from pg_stat_database where datname='stepladder'))
 from pg_stat_activity where datname='stepladder' and application_name<>'collector' \watch 2
"""
latest_pg = {}


def postgres():
    global latest_pg
    while running:
        p = subprocess.Popen(
            ["docker", "compose", "exec", "-T", "-e", "PGAPPNAME=collector", "postgres",
             "psql", "-U", "stepladder", "-qAt"],
            cwd=DEPLOY, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        p.stdin.write(PG_SQL)
        p.stdin.flush()
        for line in p.stdout:
            if line.startswith("{"):
                latest_pg = json.loads(line)
            if not running:
                break
        p.kill()
        time.sleep(1)


def cpu_times():
    values = [int(x) for x in read("/proc/stat").splitlines()[0].split()[1:9]]
    return dict(zip(("user", "nice", "sys", "idle", "iowait", "irq", "softirq", "steal"), values))


def pairs(text):
    rows = (line.split() for line in text.splitlines())
    return {p[0].rstrip(":"): int(p[1]) for p in rows if len(p) > 1 and p[1].isdigit()}


def disk():
    for line in read("/proc/diskstats").splitlines():
        p = line.split()
        if p[2] == "sda":
            return {"reads": int(p[3]), "read_kb": int(p[5]) / 2, "writes": int(p[7]), "write_kb": int(p[9]) / 2,
                    "busy_ms": int(p[12]), "wait_ms": int(p[6]) + int(p[10])}


def cgroups(names):
    out, graders = {}, {"cpu": {}, "mem": 0, "n": 0}
    for folder in glob.glob("/sys/fs/cgroup/system.slice/docker-*.scope"):
        key = os.path.basename(folder)
        stat = pairs(read(folder + "/cpu.stat"))
        if "usage_usec" not in stat:
            continue
        mem = pairs(read(folder + "/memory.stat"))
        # Without the page cache, which the kernel takes back when it needs memory
        used = mem.get("anon", 0) + mem.get("shmem", 0) + mem.get("kernel", 0)
        if key in names:
            out[names[key]] = {"cpu": stat["usage_usec"], "mem": used, "pids": int(read(folder + "/pids.current") or 0)}
        else:
            graders["cpu"][key] = (stat["usage_usec"], stat.get("throttled_usec", 0))
            graders["mem"] += used
            graders["n"] += 1
    return out, graders


def grader_rate(now, before, i, dt):
    gone = (0, 0)
    return round(sum(max(0, v[i] - before.get(k, gone)[i]) for k, v in now.items()) / 1e6 / dt, 3)


def pressure(kind):
    return float(read("/proc/pressure/" + kind).split("avg10=")[1].split()[0])


def main():
    threading.Thread(target=postgres, daemon=True).start()
    redis, names, host, looked = Redis(), {}, None, 0
    b = None
    queues = [("LLEN", "bull:%s:%s" % (q, s)) for q in ("grading", "lab-runs", "similarity") for s in ("wait", "active")]
    with open(sys.argv[1], "w", buffering=1) as f:
        while running:
            now = time.time()
            if now - looked > 20:
                names, host = services()
                looked = now
            cpu, dsk, vm = cpu_times(), disk(), pairs(read("/proc/vmstat"))
            containers, graders = cgroups(names)
            if b:
                dt = now - b["t"]
                total = sum(cpu.values()) - sum(b["cpu"].values()) or 1
                mem = pairs(read("/proc/meminfo"))
                row = {
                    "t": round(now, 2),
                    "cpu": {k: round(100 * (cpu[k] - b["cpu"][k]) / total, 1) for k in cpu},
                    "load1": float(read("/proc/loadavg").split()[0]),
                    "mem_avail_mb": mem["MemAvailable"] // 1024,
                    "swap_used_mb": (mem["SwapTotal"] - mem["SwapFree"]) // 1024,
                    "swap_in": round((vm["pswpin"] - b["vm"]["pswpin"]) / dt),
                    "swap_out": round((vm["pswpout"] - b["vm"]["pswpout"]) / dt),
                    "oom_kills": vm.get("oom_kill", 0),
                    "disk": {k: round((dsk[k] - b["dsk"][k]) / dt, 1) for k in dsk},
                    "psi": {r: pressure(r) for r in ("cpu", "memory", "io")},
                    # CPU in cores: 1.0 is one whole core
                    "containers": {
                        n: {"cpu": round((c["cpu"] - b["c"][n]["cpu"]) / 1e6 / dt, 3),
                            "mem_mb": round(c["mem"] / 2**20), "pids": c["pids"]}
                        for n, c in containers.items() if n in b["c"]},
                    "graders": {
                        "n": graders["n"], "mem_mb": round(graders["mem"] / 2**20),
                        "cpu": grader_rate(graders["cpu"], b["g"], 0, dt),
                        "throttled": grader_rate(graders["cpu"], b["g"], 1, dt)},
                    "pg": latest_pg,
                    "conntrack": int(read("/proc/sys/net/netfilter/nf_conntrack_count") or 0),
                }
                got = redis.call(host, queues)
                if got:
                    row["queues"] = {c[1][5:]: v for c, v in zip(queues, got)}
                f.write(json.dumps(row) + "\n")
            b = {"t": now, "cpu": cpu, "dsk": dsk, "vm": vm, "c": containers, "g": graders["cpu"]}
            time.sleep(max(0.1, EVERY - (time.time() - now)))


main()
