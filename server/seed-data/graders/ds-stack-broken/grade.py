# SEED FIXTURE: the first upload of the stack grader, with a typo ("studnet") that
# crashes every run. ds-stack/ is the fixed version the teacher re-uploads.
"""Stack lab grader: tests the Stack class in the student's stack.py."""
import html
import json
import os
import sys

from stepladder import submission

with open(sys.argv[1]) as f:
    data = json.load(f)
paths = data["paths"]
print("Grading %s" % paths["studnet"])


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


# Each test: the steps to do on a new Stack, and what they must return
TESTS = [
    ("push then pop returns items last-in, first-out", [["push", 1], ["push", 2], ["pop"], ["pop"]], [2, 1]),
    ("peek returns the top item without removing it", [["push", "a"], ["peek"], ["size"]], ["a", 1]),
    ("a new stack is empty", [["is_empty"], ["size"]], [True, 0]),
    ("pop on an empty stack raises IndexError", [["pop"]], IndexError),
]

# The student's class runs in a container of its own, through this file
submission.put(os.path.join(paths["grader"], "stack_steps.py"), "stack_steps.py")

passed = 0
rows = []
for name, steps, expected in TESTS:
    value = submission.call("stack_steps.py", "run", steps)
    if isinstance(value, submission.Failed) and value.status == "loadError":
        print("Could not load stack.py: %s" % value)
        write_result(
            0,
            len(TESTS),
            "<p><strong>stack.py could not be loaded.</strong></p><pre>%s</pre>"
            % html.escape("%s: %s" % (value.error, value.message)),
        )
        sys.exit(0)
    thrown = submission.thrown(value)
    if expected is IndexError:
        ok = thrown == "IndexError"
    else:
        ok = value == expected
        if thrown:
            name += " (raised %s)" % thrown
    passed += ok
    print("%s %s" % ("PASS" if ok else "FAIL", name))
    rows.append("<li>%s %s</li>" % ("✅" if ok else "❌", html.escape(name)))

write_result(passed, len(TESTS), "<p>Passed %d of %d tests.</p><ul>%s</ul>" % (passed, len(TESTS), "".join(rows)))
