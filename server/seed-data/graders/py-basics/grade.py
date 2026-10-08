"""Python basics grader: weighted tests on submission/solution.py, plus one extra-credit
test, so a perfect submission scores above the step's points (the app caps it).
Writes a plain-text report next to the score for staff."""
import html
import importlib.util
import json
import os
import sys
import traceback

with open(sys.argv[1]) as f:
    data = json.load(f)
paths = data["paths"]
student_file = os.path.join(paths["student"], "solution.py")
report_lines = []


def log(line):
    print(line)
    report_lines.append(line)


def write_result(earned, possible, feedback_html):
    os.makedirs(os.path.dirname(paths["output"]), exist_ok=True)
    with open(paths["output"], "w") as f:
        json.dump(
            {
                "score": round(data["points"] * earned / possible),
                "feedbackHtml": feedback_html,
                "breakdown": {"earned": earned, "possible": possible},
            },
            f,
            indent=2,
        )
    if paths.get("report"):
        with open(paths["report"], "w") as f:
            f.write("\n".join(report_lines) + "\n")


TESTS = [
    ("celsius_to_fahrenheit(100) == 212", 3, lambda m: m.celsius_to_fahrenheit(100) == 212),
    (
        "word_count('the cat the hat') counts each word",
        3,
        lambda m: m.word_count("the cat the hat") == {"the": 2, "cat": 1, "hat": 1},
    ),
    ("second_largest([4, 9, 2, 9, 7]) == 7", 4, lambda m: m.second_largest([4, 9, 2, 9, 7]) == 7),
]
EXTRA = ("Extra credit: is_anagram('listen', 'silent') is True", 1, lambda m: m.is_anagram("listen", "silent") is True)
POSSIBLE = sum(weight for _, weight, _ in TESTS)

if not os.path.exists(student_file):
    log("solution.py is missing")
    write_result(0, POSSIBLE, "<p><strong>solution.py was not found</strong> in your zip.</p>")
    sys.exit(0)

try:
    spec = importlib.util.spec_from_file_location("solution", student_file)
    student = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(student)
except Exception as err:
    log("Could not import solution.py:")
    log(traceback.format_exc())
    write_result(
        0,
        POSSIBLE,
        "<p><strong>solution.py could not be imported.</strong></p><pre>%s</pre>"
        % html.escape("%s: %s" % (type(err).__name__, err)),
    )
    sys.exit(0)

earned = 0
rows = []
for name, weight, check in TESTS + [EXTRA]:
    detail = ""
    try:
        ok = bool(check(student))
    except Exception as err:
        ok = False
        detail = "%s: %s" % (type(err).__name__, err)
        log("Traceback for %s:\n%s" % (name, traceback.format_exc()))
    if ok:
        earned += weight
    log("%s [%d] %s %s" % ("PASS" if ok else "FAIL", weight, name, detail))
    rows.append(
        "<li>%s %s <small>(%d pt%s)</small>%s</li>"
        % (
            "✅" if ok else "❌",
            html.escape(name),
            weight,
            "" if weight == 1 else "s",
            " <em>%s</em>" % html.escape(detail) if detail else "",
        )
    )

summary = "Earned %d of %d test points" % (earned, POSSIBLE)
if earned > POSSIBLE:
    summary += " (including extra credit)"
write_result(earned, POSSIBLE, "<p>%s.</p><ul>%s</ul>" % (summary, "".join(rows)))
log("Done: %d/%d" % (earned, POSSIBLE))
