"""Uses the student's Stack class. The grader puts this file in the submission and calls run().

It only says what happened. The grader compares it with the right answers, so a submission
can't pass by changing anything here.
"""
from stack import Stack


def run(steps):
    """Do each step, e.g. ["push", 1], on one new stack, and say what each returned."""
    stack = Stack()
    returned = []
    for name, *args in steps:
        value = getattr(stack, name)(*args)
        if name != "push":
            returned.append(value)
    return returned
