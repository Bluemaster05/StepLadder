"""The charts of this report: python charts.py <this data> <data of 2026-12-28-ssd> report.html"""
import csv
import json
import os
import re
import statistics as st
import sys

SCRIPTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../scripts")
sys.path.insert(0, SCRIPTS)
from chartlib import bars, by_users, lines, load, pct, rnd

DATA, EARLIER, OUT = sys.argv[1:]
D, O, T = load(EARLIER), load(os.path.join(DATA, "one")), load(os.path.join(DATA, "two"))
RS = (O, T, D)
NAMES = ["One container", "Two containers", "December 28"]


def med(p, get, dg=1):
    out = []
    for R in RS:
        v = [x for x in (get(r) for n, r in R.items() if re.fullmatch(p, n)) if x is not None]
        out.append(rnd(st.median(v), dg) if v else None)
    return out


def val(m, s, k=1):
    return lambda r: None if r.value(m, s) is None else r.value(m, s) / k


sec = lambda r: r.minutes() * 60
wm = lambda r: pct(r.waits(), .5)
wx = lambda r: max(r.waits())
API, UP = 'http_req_duration{kind:api}', 'http_req_duration{kind:upload}'
S60 = lambda g: r'(sweep|repeat\d)-gc%d-cpu1\.5' % g
S150 = lambda g: r'big(repeat)?-gc%d-cpu1\.5' % g
IDLE = ("Idle server", "baseline")
CL = [IDLE, ("40 students", "realistic-more"), ("120 students", "heavy-more"), ("600 students", "verylarge-more")]
CL4 = [("40 students, 4 slots", "realistic-recommended"), ("40 students, 6 slots", "realistic-more"),
       ("120 students, 4 slots", "heavy-recommended"), ("120 students, 6 slots", "heavy-more"),
       ("600 students, 4 slots", "verylarge-recommended"), ("600 students, 6 slots", "verylarge-more")]
SH = [IDLE, ("6 idle", "shells6-idle"), ("6 at full CPU", "shells6-cpu"), ("14 with Docker", "shells14-docker-memory")]
g3 = lambda items, get, dg=1: [[l, med(p, get, dg)] for l, p in items]
slots = lambda f, gs: [("%d slots" % g, f(g)) for g in gs]

labs = {}
for r in csv.DictReader(open(os.path.join(DATA, 'lab-times.csv'))):
    if r['repeat'] != '0':
        labs.setdefault((r['lab'], r['mode']), []).append(int(r['run_ms']) / 1000)
D28 = {'js': .43, 'python': .44, 'compile': 4.33, 'docker': 12.14, 'cryoerp': 22.25}
LN = {'js': 'Node (small)', 'python': 'Python (small)', 'tp-python': 'TestProjects Python',
      'tp-typescript': 'TestProjects TypeScript', 'compile': 'C compile', 'docker': 'Docker + Postgres',
      'tp-go': 'TestProjects Go', 'cryoerp': 'CryoERP'}
S = []


def section(t, x, *c):
    S.append({"title": t, "text": x, "charts": [k for k in c if k]})


def series(get):
    return [{"name": n, "color": i + 1, "data": get(R)} for i, (n, R) in enumerate(zip(NAMES, RS))]


section("Everybody hands in at once", "The hardest moment for the server. Time from the first submission to the last grade. Lower is better.",
        bars("60 students, mixed labs", g3(slots(S60, (4, 6, 8)), sec, 0), NAMES, " s", "Middle of 3 tests each."),
        bars("150 students, mixed labs", g3(slots(S150, (4, 6, 8)), sec, 0), NAMES, " s", "Average of 2 tests each."),
        bars("24 Docker labs", g3(slots(lambda g: "docker-gc%d" % g, (4, 8)), sec, 0), NAMES, " s", "One test each."),
        bars("20 CryoERP projects", g3(slots(lambda g: r"cryoerp-gc%d-cpu1\.5" % g, (4, 6, 8)), sec, 0), NAMES, " s", "One test each."),
        bars("150 students: longest wait to start", g3(slots(S150, (4, 6, 8)), wx, 0), NAMES, " s", "No load: none."))
section("One submission on its own", "The no-load baseline: an idle server, one submission at a time.",
        bars("Time in the grader", [[LN[l], [rnd(st.median(labs[l, 'one']), 2), rnd(st.median(labs[l, 'two']), 2), D28.get(l)]] for l in LN],
             NAMES, " s", "Middle of 10 runs. The TestProjects labs weren't tested on December 28.", wide=True))
section("A normal class", "Students read, write code and hand in at their own pace for 10 minutes while professors grade. 40 students is the expected peak.",
        bars("Typical wait before grading starts", g3(CL4, wm, 0), NAMES, " s", "No load: none."),
        bars("Longest wait before grading starts", g3(CL4, wx, 0), NAMES, " s", "No load: none."),
        bars("Page data, slowest 5%", g3(CL, val(API, 'p(95)'), 0), NAMES, " ms", "6 slots."),
        bars("Uploads, slowest 5%", g3(CL, val(UP, 'p(95)'), 0), NAMES, " ms", "6 slots."),
        bars("CPU, average", g3(CL, lambda r: r.cpu(), 0), NAMES, "%", "6 slots."),
        bars("Most memory used by graders and shells", g3(CL, lambda r: r.grader_memory()), NAMES, " GB", "6 slots. The server has 16 GB."),
        lines("600 students, 6 slots: submissions waiting in line",
              series(lambda R: R["verylarge-more"].over_time(R["verylarge-more"].host, lambda h: h.get("queues", {}).get("grading:wait"))),
              "Minutes into the test", "", wide=True))
section("Playground and shells", "Professors testing graders and working in a shell.",
        bars("60 playground runs at once: typical wait", g3([IDLE, ("2 slots", "playground-sc2"), ("4 slots", "playground-sc4")], val('playground_wait', 'med', 1000)), NAMES, " s"),
        bars("Time to open a shell", g3(SH, val('shell_start', 'med', 1000)), NAMES, " s"),
        bars("Typing lag, slowest 5%", g3(SH, val('shell_typing_lag', 'p(95)'), 0), NAMES, " ms"))
section("The website alone", "No grading, so containers don't matter here. This shows what else changed in the app since December 28.",
        lines("Requests answered a second", series(lambda R: by_users(R["browse"], lambda r: r["rps"])), "People reading at once", "", points=True),
        lines("Page data, slowest 5%", series(lambda R: [[a, rnd(b / 1000, 2)] for a, b in by_users(R["browse"], lambda r: r["api_p95"])]),
              "People reading at once", " s", "No load: 0.04 s.", points=True))
B = "break-everything"
over = lambda t, g, s, u: lines(t, series(lambda R: R[B].over_time(getattr(R[B], s), g)), "Minutes into the test", u)
section("Until it breaks", "Up to 1,500 students at twice normal speed, 14 professors, 14 shells filling memory and constant playground runs, with 8 grading slots.",
        bars("Submissions", [["Graded", [len(R[B].done) for R in RS]], ["Still in line at the end", [R[B].dropped for R in RS]]], NAMES, ""),
        over("Submissions waiting in line", lambda h: h.get("queues", {}).get("grading:wait"), "host", ""),
        over("Page data, slowest 5%", lambda r: r["api_p95"] / 1000 if r["api_p95"] is not None else None, "timeline", " s"),
        over("Free memory", lambda h: h["mem_avail_mb"] / 1024, "host", " GB"))

table = []
for n in T:
    if n.startswith('warmup'):
        continue
    for lab, R in zip(("one", "two", "Dec 28"), RS):
        r = R.get(n)
        if not r:
            continue
        s, w = r.settings, r.waits()
        ms = lambda k: rnd(r.value("http_req_duration{kind:%s}" % k, "p(95)"), 0) or None
        table.append([n + ", " + lab, "%s / %s / %s / %s" % (s["grading_concurrency"], s["sandbox_concurrency"], s["grader_cpu_limit"], s["max_sandbox_sessions"]),
                      len(r.done), r.failed, r.dropped, rnd(r.minutes()), rnd(pct(w, .5), 0), rnd(max(w), 0) if w else None,
                      ms("api"), ms("upload"), rnd(r.cpu(), 0), rnd(r.disk(), 0), rnd(r.least_free())])

p = open(os.path.join(SCRIPTS, "charts.html"), encoding="utf8").read()
for a, b in (("--c3: #00b894", "--c3: #9a9a9a"), ("--c3: #00a888", "--c3: #7d7d7d"), ("<title>StepLadder load tests</title>", "<title>Two containers load test</title>")):
    assert a in p, a
    p = p.replace(a, b)
data = json.dumps({"sections": S, "table": table}, separators=(",", ":")).replace("</", "<\\/")
with open(OUT, 'w', encoding='utf8', newline='\n') as f:
    f.write(p.replace("/*DATA*/null", data))
