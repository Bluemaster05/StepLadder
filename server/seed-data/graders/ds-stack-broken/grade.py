# SEED FIXTURE: the first upload of the stack grader, with a typo ("studnet") that
# crashes every run. ds-stack/ is the fixed version the teacher re-uploads.
"""Stack lab grader: tests the Stack class in submission/stack.py."""
import html
import importlib.util
import json
import os
import sys

with open(sys.argv[1]) as f:
    data = json.load(f)
paths = data["paths"]
student_file = os.path.join(paths["studnet"], "stack.py")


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


def check_push_pop(Stack):
    s = Stack()
    s.push(1)
    s.push(2)
    return s.pop() == 2 and s.pop() == 1


def check_peek(Stack):
    s = Stack()
    s.push("a")
    return s.peek() == "a" and s.size() == 1


def check_empty(Stack):
    s = Stack()
    return s.is_empty() and s.size() == 0


def check_pop_empty_raises(Stack):
    try:
        Stack().pop()
    except IndexError:
        return True
    return False


TESTS = [
    ("push then pop returns items last-in, first-out", check_push_pop),
    ("peek returns the top item without removing it", check_peek),
    ("a new stack is empty", check_empty),
    ("pop on an empty stack raises IndexError", check_pop_empty_raises),
]

try:
    spec = importlib.util.spec_from_file_location("stack", student_file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    Stack = module.Stack
except Exception as err:
    print("Could not load stack.py: %s" % err)
    write_result(
        0,
        len(TESTS),
        "<p><strong>stack.py could not be loaded.</strong></p><pre>%s</pre>"
        % html.escape("%s: %s" % (type(err).__name__, err)),
    )
    sys.exit(0)

passed = 0
rows = []
for name, check in TESTS:
    try:
        ok = bool(check(Stack))
    except Exception as err:
        ok = False
        name += " (raised %s)" % type(err).__name__
    passed += ok
    print("%s %s" % ("PASS" if ok else "FAIL", name))
    rows.append("<li>%s %s</li>" % ("✅" if ok else "❌", html.escape(name)))

write_result(passed, len(TESTS), "<p>Passed %d of %d tests.</p><ul>%s</ul>" % (passed, len(TESTS), "".join(rows)))
