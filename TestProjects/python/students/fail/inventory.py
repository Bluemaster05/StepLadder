"""Inventory lab, mostly wrong: it imports and runs, but almost nothing is right (expected 0 of 8)."""


def add_item(inventory, name, qty, price):
    # Stores a tuple instead of {"qty", "price"} and replaces existing stock
    inventory[name] = (qty, price)
    return inventory


def remove_item(inventory, name, qty):
    # Does nothing
    return inventory


def total_value(inventory):
    # Counts items instead of adding up their value
    return len(inventory)


def low_stock(inventory, threshold):
    # Every item, whatever its stock
    return list(inventory)
