"""Python basics grader: weighted tests on submission/solution.py, plus one extra-credit
test, so a perfect submission scores above the step's points (the app caps it).
Writes a plain-text report next to the score for staff."""
import html
import json
import os
import sys

from stepladder import submission

with open(sys.argv[1]) as f:
    data = json.load(f)
paths = data["paths"]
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


def equals(expected):
    return lambda value: value == expected


# What to call, and what it must return. The student's code runs in a container of its own;
# the answer comes back here to be compared.
TESTS = [
    ("celsius_to_fahrenheit(100) == 212", 3, ("celsius_to_fahrenheit", 100), equals(212)),
    (
        "word_count('the cat the hat') counts each word",
        3,
        ("word_count", "the cat the hat"),
        equals({"the": 2, "cat": 1, "hat": 1}),
    ),
    ("second_largest([4, 9, 2, 9, 7]) == 7", 4, ("second_largest", [4, 9, 2, 9, 7]), equals(7)),
]
EXTRA = (
    "Extra credit: is_anagram('listen', 'silent') is True",
    1,
    ("is_anagram", "listen", "silent"),
    # 1 == True in Python, so check that it's the same thing
    lambda value: value is True,
)
POSSIBLE = sum(weight for _, weight, _, _ in TESTS)

earned = 0
rows = []
for name, weight, call, check in TESTS + [EXTRA]:
    value = submission.call("solution.py", *call)
    failed = isinstance(value, submission.Failed)
    if failed and value.status == "notStarted":
        log("solution.py is missing")
        write_result(0, POSSIBLE, "<p><strong>solution.py was not found</strong> in your zip.</p>")
        sys.exit(0)
    if failed and value.status == "loadError":
        log("Could not import solution.py: %s" % value)
        write_result(
            0,
            POSSIBLE,
            "<p><strong>solution.py could not be imported.</strong></p><pre>%s</pre>"
            % html.escape("%s: %s" % (value.error, value.message)),
        )
        sys.exit(0)
    ok = check(value)
    detail = ""
    if failed:
        detail = ": ".join(part for part in (value.error, value.message) if part) or value.status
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
