"""Stack lab tests, run with pytest against the student's submission/stack.py."""
import pytest
from student_stack import Stack


def test_push_then_pop_is_last_in_first_out():
    s = Stack()
    s.push(1)
    s.push(2)
    assert s.pop() == 2
    assert s.pop() == 1


def test_peek_returns_top_without_removing():
    s = Stack()
    s.push("a")
    assert s.peek() == "a"
    assert s.size() == 1


def test_new_stack_is_empty():
    s = Stack()
    assert s.is_empty()
    assert s.size() == 0


def test_pop_on_empty_raises_index_error():
    with pytest.raises(IndexError):
        Stack().pop()
