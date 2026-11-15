"""Stack lab grader that runs pytest.

pytest isn't in the base image: the grader config's setup command installs it once, when
the setup image is built, and its build command checks the tests collect. Each run only
runs the tests.
"""
import html
import importlib.util
import json
import os
import sys

import pytest

with open(sys.argv[1]) as f:
    data = json.load(f)
paths = data["paths"]
student_file = os.path.join(paths["student"], "stack.py")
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


if not os.path.exists(student_file):
    write_result(0, 1, "<p>No <code>stack.py</code> was found in your submission.</p>")
    sys.exit(0)

# The tests import the student's file as student_stack
spec = importlib.util.spec_from_file_location("student_stack", student_file)
module = importlib.util.module_from_spec(spec)
try:
    spec.loader.exec_module(module)
except Exception as err:  # noqa: BLE001 - any import error is the student's to fix
    write_result(0, 1, "<p>stack.py could not be loaded: %s</p>" % html.escape(str(err)))
    sys.exit(0)
sys.modules["student_stack"] = module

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
