"""Inventory lab tests. The student's functions run in the student's own container."""
from stepladder import submission


def call(name, *args):
    return submission.call("inventory.py", name, *args)


def test_add_new_item():
    assert call("add_item", {}, "apple", 3, 0.5) == {"apple": {"qty": 3, "price": 0.5}}


def test_add_existing_item_keeps_price():
    inv = call("add_item", {"apple": {"qty": 3, "price": 0.5}}, "apple", 2, 9.99)
    assert inv == {"apple": {"qty": 5, "price": 0.5}}


def test_add_rejects_non_positive_qty():
    assert submission.thrown(call("add_item", {}, "apple", 0, 0.5)) == "ValueError"


def test_remove_some():
    inv = call("remove_item", {"pear": {"qty": 4, "price": 1.0}}, "pear", 1)
    assert inv == {"pear": {"qty": 3, "price": 1.0}}


def test_remove_last_drops_item():
    assert call("remove_item", {"pear": {"qty": 1, "price": 1.0}}, "pear", 1) == {}


def test_remove_errors():
    assert submission.thrown(call("remove_item", {}, "pear", 1)) == "KeyError"
    too_many = call("remove_item", {"pear": {"qty": 1, "price": 1.0}}, "pear", 2)
    assert submission.thrown(too_many) == "ValueError"


def test_total_value():
    inv = {"a": {"qty": 3, "price": 0.1}, "b": {"qty": 2, "price": 2.25}}
    assert call("total_value", inv) == 4.8
    assert call("total_value", {}) == 0


def test_low_stock_sorted():
    inv = {
        "zucchini": {"qty": 1, "price": 1},
        "apple": {"qty": 2, "price": 1},
        "bread": {"qty": 10, "price": 1},
    }
    assert call("low_stock", inv, 3) == ["apple", "zucchini"]
