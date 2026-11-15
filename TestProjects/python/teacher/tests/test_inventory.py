"""Inventory lab tests. grade.py loads the student's inventory.py as `inventory`."""
import pytest
from inventory import add_item, low_stock, remove_item, total_value


def test_add_new_item():
    inv = add_item({}, "apple", 3, 0.5)
    assert inv == {"apple": {"qty": 3, "price": 0.5}}


def test_add_existing_item_keeps_price():
    inv = add_item({"apple": {"qty": 3, "price": 0.5}}, "apple", 2, 9.99)
    assert inv["apple"] == {"qty": 5, "price": 0.5}


def test_add_rejects_non_positive_qty():
    with pytest.raises(ValueError):
        add_item({}, "apple", 0, 0.5)


def test_remove_some():
    inv = remove_item({"pear": {"qty": 4, "price": 1.0}}, "pear", 1)
    assert inv["pear"]["qty"] == 3


def test_remove_last_drops_item():
    inv = remove_item({"pear": {"qty": 1, "price": 1.0}}, "pear", 1)
    assert "pear" not in inv


def test_remove_errors():
    with pytest.raises(KeyError):
        remove_item({}, "pear", 1)
    with pytest.raises(ValueError):
        remove_item({"pear": {"qty": 1, "price": 1.0}}, "pear", 2)


def test_total_value():
    inv = {"a": {"qty": 3, "price": 0.1}, "b": {"qty": 2, "price": 2.25}}
    assert total_value(inv) == 4.8
    assert total_value({}) == 0


def test_low_stock_sorted():
    inv = {
        "zucchini": {"qty": 1, "price": 1},
        "apple": {"qty": 2, "price": 1},
        "bread": {"qty": 10, "price": 1},
    }
    assert low_stock(inv, 3) == ["apple", "zucchini"]
