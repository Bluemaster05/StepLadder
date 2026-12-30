"""Stack lab tests, run with pytest. Each does some steps on a new Stack of the student's."""
from stepladder import submission


def run(*steps):
    return submission.call("stack_steps.py", "run", list(steps))


def test_push_then_pop_is_last_in_first_out():
    assert run(["push", 1], ["push", 2], ["pop"], ["pop"]) == [2, 1]


def test_peek_returns_top_without_removing():
    assert run(["push", "a"], ["peek"], ["size"]) == ["a", 1]


def test_new_stack_is_empty():
    assert run(["is_empty"], ["size"]) == [True, 0]


def test_pop_on_empty_raises_index_error():
    assert submission.thrown(run(["pop"])) == "IndexError"
