"""Python grader: runs the pytest tests in tests/ against the student's inventory.py.

pytest and the tests run here, with the grader. Only the student's functions run in the
student's container: the tests call them with `submission.call` and compare the answers.

pytest isn't in the base image. The grader config's setup command installs it once into the
setup image, so runs need no internet. Usage: python3 grader/grade.py grader/input.json
"""
import html
import io
import json
import os
import sys
from contextlib import redirect_stdout

import pytest
from stepladder import submission

with open(sys.argv[1]) as f:
    data = json.load(f)
paths = data["paths"]
tests_dir = os.path.join(paths["grader"], "tests")


def write_result(earned, possible, feedback_html):
    os.makedirs(os.path.dirname(paths["output"]), exist_ok=True)
    with open(paths["output"], "w") as f:
        json.dump(
            {
                "score": round(data["points"] * earned / possible),
                "feedbackHtml": feedback_html,
            },
            f,
            indent=2,
        )


class Results:
    """Collects each test's outcome as pytest reports it."""

    def __init__(self):
        self.outcomes = []

    def pytest_runtest_logreport(self, report):
        if report.when == "call" or (report.when == "setup" and report.failed):
            name = report.nodeid.split("::")[-1].replace("test_", "").replace("_", " ")
            self.outcomes.append((name, report.passed))


if submission.run(["test", "-f", "inventory.py"]).exit_code != 0:
    write_result(0, 1, "<p>No <code>inventory.py</code> was found in your submission.</p>")
    sys.exit(0)

results = Results()
log = io.StringIO()
with redirect_stdout(log):
    pytest.main(["-q", "-p", "no:cacheprovider", tests_dir], plugins=[results])
print(log.getvalue())  # Kept in the run's stdout for staff

if not results.outcomes:
    write_result(0, 1, "<p>No tests ran.</p>")
    sys.exit(0)

earned = sum(1 for _, passed in results.outcomes if passed)
items = "".join(
    "<li>%s %s</li>" % ("Passed:" if passed else "Failed:", html.escape(name))
    for name, passed in results.outcomes
)
write_result(
    earned,
    len(results.outcomes),
    "<p>%d of %d tests passed.</p><ul>%s</ul>" % (earned, len(results.outcomes), items),
)
