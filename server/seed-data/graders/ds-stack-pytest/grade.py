"""Stack lab grader that runs pytest.

pytest isn't in the base image: the grader config's setup command installs it once, when
the setup image is built, and its build command checks the tests collect. Each run only
runs the tests. pytest runs here, with the grader; only the student's Stack runs in the
student's container.
"""
import html
import json
import os
import sys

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
            doc = report.nodeid.split("::")[-1].replace("test_", "").replace("_", " ")
            self.outcomes.append((doc, report.passed))


# The tests call the student's class through this file, in the student's own container
submission.put(os.path.join(paths["grader"], "stack_steps.py"), "stack_steps.py")

loaded = submission.call("stack_steps.py", "run", [])
if isinstance(loaded, submission.Failed):
    write_result(0, 1, "<p>stack.py could not be loaded: %s</p>" % html.escape(str(loaded.message)))
    sys.exit(0)

results = Results()
pytest.main(["-q", "-p", "no:cacheprovider", tests_dir], plugins=[results])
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
